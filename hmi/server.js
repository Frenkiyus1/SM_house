'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const { SessionManager } = require('../shared/auth');
const { HOUSES } = require('../shared/topics');

const HMI_PORT = Number(process.env.HMI_PORT || 3000);
const SIM_API_URL = process.env.SIMULATOR_API_URL || 'http://127.0.0.1:3001';
const BROKER_API_URL = process.env.BROKER_CONTROL_URL || 'http://127.0.0.1:3002';
const MQTT_WS_PORT = Number(process.env.HMI_MQTT_WS_PORT || 9001);
const MQTT_WS_URL = process.env.HMI_MQTT_WS_URL || '';

const PUBLIC_DIR = path.join(__dirname, 'public');
const MQTT_BROWSER_BUNDLE = path.resolve(
  __dirname,
  '..',
  'node_modules',
  'mqtt',
  'dist',
  'mqtt.min.js'
);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function readRawBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1e6) {
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

function sendJson(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

function extractBearerToken(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return null;
}

function proxyRequest(req, res, targetBase, targetPath, rawBodyBuffer, fallbackOnRefused) {
  const targetUrl = new URL(targetPath, targetBase);
  const headers = {
    ...req.headers,
    host: targetUrl.host,
  };
  if (rawBodyBuffer && rawBodyBuffer.length > 0) {
    headers['content-length'] = Buffer.byteLength(rawBodyBuffer);
  }

  const proxyReq = http.request(
    {
      hostname: targetUrl.hostname,
      port: targetUrl.port,
      path: targetUrl.pathname + targetUrl.search,
      method: req.method,
      headers,
      timeout: 5000,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on('error', (err) => {
    if (fallbackOnRefused) {
      sendJson(res, 200, fallbackOnRefused(err));
    } else {
      sendJson(res, 502, { ok: false, error: `Upstream unavailable: ${err.message}` });
    }
  });

  proxyReq.on('timeout', () => {
    proxyReq.destroy();
    sendJson(res, 504, { ok: false, error: 'Upstream request timeout' });
  });

  if (rawBodyBuffer && rawBodyBuffer.length > 0) {
    proxyReq.write(rawBodyBuffer);
  }
  proxyReq.end();
}

function startHmiServer() {
  const sessions = new SessionManager();

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${HMI_PORT}`);

    // =========================================================================
    // 1. PUBLIC AUTH & RUNTIME CONFIG ENDPOINTS
    // =========================================================================
    if (req.method === 'GET' && url.pathname === '/api/config') {
      return sendJson(res, 200, {
        wsUrl: MQTT_WS_URL || null,
        wsPort: MQTT_WS_PORT,
        defaultAckTimeoutMs: 5000,
        maxQueueSize: 10,
        maxRetries: 3,
        houses: HOUSES,
      });
    }

    if (req.method === 'GET' && url.pathname === '/api/auth/accounts') {
      return sendJson(res, 200, {
        houses: HOUSES,
        accounts: sessions.getDemoAccountsPublicList(),
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/auth/login') {
      const buf = await readRawBody(req);
      let body = {};
      try {
        body = JSON.parse(buf.toString('utf8') || '{}');
      } catch (_) {}
      const result = sessions.login(body.username, body.password);
      if (!result) {
        return sendJson(res, 401, {
          ok: false,
          error: 'Sai tên đăng nhập hoặc mật khẩu. Vui lòng kiểm tra lại.',
        });
      }
      const allowedHouseObjs = HOUSES.filter((h) => result.user.allowedHouses.includes(h.id));
      return sendJson(res, 200, {
        ok: true,
        token: result.token,
        user: result.user,
        houses: allowedHouseObjs,
      });
    }

    if (req.method === 'GET' && url.pathname === '/api/auth/me') {
      const token = extractBearerToken(req);
      const user = sessions.verify(token);
      if (!user) return sendJson(res, 401, { ok: false, error: 'Chưa đăng nhập hoặc phiên đã hết hạn.' });
      const allowedHouseObjs = HOUSES.filter((h) => user.allowedHouses.includes(h.id));
      return sendJson(res, 200, { ok: true, user, houses: allowedHouseObjs });
    }

    if (req.method === 'POST' && url.pathname === '/api/auth/logout') {
      const token = extractBearerToken(req);
      sessions.logout(token);
      return sendJson(res, 200, { ok: true });
    }

    // =========================================================================
    // 2. RBAC-PROTECTED PROXY: SIMULATOR API (/api/sim/*)
    // =========================================================================
    if (url.pathname.startsWith('/api/sim/')) {
      const token = extractBearerToken(req);
      const user = sessions.verify(token);
      if (!user) {
        return sendJson(res, 401, { ok: false, error: 'Yêu cầu đăng nhập để truy cập API.' });
      }

      const strippedPath = req.url.slice('/api/sim'.length) || '/';
      const rawBody = req.method === 'POST' ? await readRawBody(req) : null;

      // Engineer-only endpoints: Fault Injection, QoS Config write, Rules update
      const isEngineerOnly =
        strippedPath.startsWith('/api/fault/') ||
        (strippedPath.startsWith('/api/config/qos') && req.method === 'POST') ||
        strippedPath.startsWith('/api/rules/');

      if (isEngineerOnly && user.role !== 'engineer') {
        return sendJson(res, 403, {
          ok: false,
          error: 'Chỉ tài khoản Kỹ sư bảo trì (kysu) mới có quyền thực hiện thao tác này.',
        });
      }

      // Sensor override: homeowners may only preview sensors of THEIR OWN house
      if (strippedPath.startsWith('/api/sensor/override') && user.role !== 'engineer') {
        let body = {};
        try {
          body = JSON.parse((rawBody || Buffer.alloc(0)).toString('utf8') || '{}');
        } catch (_) {}
        const sensorId = String(body.sensorId || '');
        if (!sensorId.startsWith(`${user.houseId}/`)) {
          return sendJson(res, 403, {
            ok: false,
            error: `Không có quyền thao tác cảm biến ngoài ${user.houseId}.`,
          });
        }
      }

      // State snapshot: scope homeowners strictly to their own house
      let finalTargetPath = strippedPath;
      if (strippedPath.startsWith('/api/state') && user.role !== 'engineer') {
        const sep = strippedPath.includes('?') ? '&' : '?';
        finalTargetPath = `${strippedPath}${sep}houseId=${encodeURIComponent(user.houseId)}`;
      }

      proxyRequest(req, res, SIM_API_URL, finalTargetPath, rawBody, null);
      return;
    }

    // =========================================================================
    // 3. RBAC-PROTECTED PROXY: BROKER CONTROL API (/api/broker/*) — ENGINEER ONLY
    // =========================================================================
    if (url.pathname.startsWith('/api/broker/')) {
      const token = extractBearerToken(req);
      const user = sessions.verify(token);
      if (!user) {
        return sendJson(res, 401, { ok: false, error: 'Yêu cầu đăng nhập.' });
      }
      if (user.role !== 'engineer') {
        return sendJson(res, 403, {
          ok: false,
          error: 'Chỉ tài khoản Kỹ sư bảo trì mới có quyền điều khiển MQTT Broker.',
        });
      }

      const strippedPath = req.url.slice('/api/broker'.length) || '/';
      const rawBody = req.method === 'POST' ? await readRawBody(req) : null;

      proxyRequest(req, res, BROKER_API_URL, strippedPath, rawBody, () => ({
        mode: 'external-mosquitto',
        controllable: false,
        running: true,
        message:
          'Broker đang chạy ngoài (Mosquitto / Docker). Dùng lệnh `docker compose restart mosquitto` để demo Broker Down.',
      }));
      return;
    }

    // =========================================================================
    // 4. STATIC ASSETS & OFFLINE MQTT BUNDLE
    // =========================================================================
    if (req.method === 'GET' && url.pathname === '/vendor/mqtt.min.js') {
      if (!fs.existsSync(MQTT_BROWSER_BUNDLE)) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('mqtt.min.js not found. Run npm install.');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      fs.createReadStream(MQTT_BROWSER_BUNDLE).pipe(res);
      return;
    }

    const safePath = path
      .normalize(url.pathname === '/' ? '/index.html' : url.pathname)
      .replace(/^(\.\.[/\\])+/, '');
    const filePath = path.join(PUBLIC_DIR, safePath);
    if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('404 Not Found');
      return;
    }

    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  server.listen(HMI_PORT, '0.0.0.0', () => {
    console.log(`[HMI] Multi-House SmartHouse Portal available at http://localhost:${HMI_PORT}`);
  });

  return server;
}

if (require.main === module) {
  startHmiServer();
}

module.exports = { startHmiServer };
