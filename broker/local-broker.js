'use strict';

const fs = require('fs');
const path = require('path');
const net = require('net');
const http = require('http');
const Aedes = require('aedes');
const { WebSocketServer, createWebSocketStream } = require('ws');

const TCP_PORT = Number(process.env.MQTT_TCP_PORT || 1883);
const WS_PORT = Number(process.env.MQTT_WS_PORT || 9001);
const CONTROL_PORT = Number(process.env.BROKER_CONTROL_PORT || 3002);
const DATA_DIR = path.resolve(process.env.BROKER_DATA_DIR || path.join(__dirname, '..', 'data'));
const RETAINED_FILE = path.join(DATA_DIR, 'retained-store.json');

fs.mkdirSync(DATA_DIR, { recursive: true });

class LocalMqttBroker {
  constructor() {
    this.aedes = null;
    this.tcpServer = null;
    this.wsHttpServer = null;
    this.wss = null;
    this.activeSockets = new Set();
    this.running = false;
    this.startedAt = null;
    this.restartTimer = null;
    this.retainedMap = this._loadRetainedFromDisk();
    this.stats = {
      restarts: 0,
      published: 0,
      lwtPublished: 0,
    };
  }

  _loadRetainedFromDisk() {
    try {
      if (fs.existsSync(RETAINED_FILE)) {
        const raw = JSON.parse(fs.readFileSync(RETAINED_FILE, 'utf8'));
        return new Map(Object.entries(raw));
      }
    } catch (err) {
      console.warn('[Broker] Could not load retained store:', err.message);
    }
    return new Map();
  }

  _saveRetainedToDisk() {
    try {
      const obj = Object.fromEntries(this.retainedMap.entries());
      fs.writeFileSync(RETAINED_FILE, JSON.stringify(obj, null, 2), 'utf8');
    } catch (err) {
      console.warn('[Broker] Could not persist retained store:', err.message);
    }
  }

  async start() {
    if (this.running) return;

    this.aedes = Aedes({
      id: `smarthouse-local-broker-${Date.now()}`,
      heartbeatInterval: 60000,
    });

    // Track published & retained messages for persistence
    this.aedes.on('publish', (packet, client) => {
      if (!packet || !packet.topic || packet.topic.startsWith('$SYS/')) return;
      this.stats.published += 1;

      if (packet.retain) {
        const buf = Buffer.isBuffer(packet.payload)
          ? packet.payload
          : Buffer.from(packet.payload || '');
        if (buf.length === 0) {
          this.retainedMap.delete(packet.topic);
        } else {
          this.retainedMap.set(packet.topic, {
            payloadBase64: buf.toString('base64'),
            qos: packet.qos || 0,
            updatedAt: Date.now(),
          });
        }
        this._saveRetainedToDisk();
      }
    });

    this.aedes.on('clientReady', (client) => {
      console.log(`[Broker] Client connected: ${client.id}`);
    });

    this.aedes.on('clientDisconnect', (client) => {
      console.log(`[Broker] Client disconnected: ${client.id}`);
    });

    // Note: Aedes emits 'publish' with client === null when firing LWT!
    this.aedes.on('connectionError', (client, err) => {
      console.warn(`[Broker] Connection error (${client?.id || 'unknown'}):`, err.message);
    });

    // Restore persisted retained messages into the fresh Aedes instance
    let restored = 0;
    for (const [topic, entry] of this.retainedMap.entries()) {
      await new Promise((resolve) => {
        this.aedes.publish(
          {
            cmd: 'publish',
            topic,
            payload: Buffer.from(entry.payloadBase64, 'base64'),
            qos: entry.qos || 0,
            retain: true,
          },
          () => resolve()
        );
      });
      restored += 1;
    }

    // 1. TCP Listener (port 1883)
    this.tcpServer = net.createServer((socket) => {
      this.activeSockets.add(socket);
      socket.on('close', () => this.activeSockets.delete(socket));
      this.aedes.handle(socket);
    });

    await new Promise((resolve, reject) => {
      this.tcpServer.once('error', reject);
      this.tcpServer.listen(TCP_PORT, '0.0.0.0', resolve);
    });

    // 2. WebSockets Listener (port 9001)
    this.wsHttpServer = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('MQTT SmartHouse Local Broker (WebSocket endpoint)\n');
    });

    this.wss = new WebSocketServer({ server: this.wsHttpServer });
    this.wss.on('connection', (ws, req) => {
      const stream = createWebSocketStream(ws);
      this.activeSockets.add(ws);
      this.activeSockets.add(stream);
      ws.on('close', () => {
        this.activeSockets.delete(ws);
        this.activeSockets.delete(stream);
      });
      stream.on('error', () => {
        // Ignore abrupt client disconnect stream errors
      });
      this.aedes.handle(stream, req);
    });

    await new Promise((resolve, reject) => {
      this.wsHttpServer.once('error', reject);
      this.wsHttpServer.listen(WS_PORT, '0.0.0.0', resolve);
    });

    this.running = true;
    this.startedAt = Date.now();
    console.log(
      `[Broker] Listening on TCP :${TCP_PORT} and WebSocket :${WS_PORT} (restored ${restored} retained msgs)`
    );
  }

  async stop(reason = 'manual_stop') {
    if (!this.running) return;
    console.log(`[Broker] Stopping broker (${reason}) — forcibly dropping ${this.activeSockets.size} sockets...`);
    this.running = false;

    // Terminate all active TCP & WS sockets abruptly to simulate real broker outage
    for (const sock of this.activeSockets) {
      try {
        if (typeof sock.terminate === 'function') sock.terminate();
        else if (typeof sock.destroy === 'function') sock.destroy();
      } catch (_) {}
    }
    this.activeSockets.clear();

    await Promise.all([
      new Promise((resolve) => (this.wss ? this.wss.close(() => resolve()) : resolve())),
      new Promise((resolve) => (this.wsHttpServer ? this.wsHttpServer.close(() => resolve()) : resolve())),
      new Promise((resolve) => (this.tcpServer ? this.tcpServer.close(() => resolve()) : resolve())),
      new Promise((resolve) => (this.aedes ? this.aedes.close(() => resolve()) : resolve())),
    ]);

    this.wss = null;
    this.wsHttpServer = null;
    this.tcpServer = null;
    this.aedes = null;
    console.log('[Broker] Broker is now DOWN.');
  }

  async restart(downMs = 5000) {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    this.stats.restarts += 1;
    await this.stop(`simulated_restart_${downMs}ms`);
    this.restartTimer = setTimeout(async () => {
      this.restartTimer = null;
      try {
        await this.start();
      } catch (err) {
        console.error('[Broker] Failed to restart:', err);
      }
    }, downMs);
  }

  async clearRetained(topicPrefix = '') {
    const cleared = [];
    for (const topic of Array.from(this.retainedMap.keys())) {
      if (!topicPrefix || topic.startsWith(topicPrefix)) {
        this.retainedMap.delete(topic);
        cleared.push(topic);
        if (this.running && this.aedes) {
          await new Promise((resolve) => {
            this.aedes.publish(
              { cmd: 'publish', topic, payload: Buffer.alloc(0), qos: 1, retain: true },
              () => resolve()
            );
          });
        }
      }
    }
    this._saveRetainedToDisk();
    return cleared;
  }

  getStatus() {
    const clients = [];
    if (this.running && this.aedes && this.aedes.clients) {
      for (const id of Object.keys(this.aedes.clients)) {
        clients.push(id);
      }
    }
    return {
      mode: 'local-aedes',
      controllable: true,
      running: this.running,
      tcpPort: TCP_PORT,
      wsPort: WS_PORT,
      startedAt: this.startedAt,
      restarting: Boolean(this.restartTimer),
      connectedClients: clients,
      clientCount: clients.length,
      retainedCount: this.retainedMap.size,
      retainedTopics: Array.from(this.retainedMap.keys()),
      stats: this.stats,
    };
  }
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1e6) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (_) {
        resolve({});
      }
    });
  });
}

async function startBrokerWithControlApi() {
  const broker = new LocalMqttBroker();
  await broker.start();

  const controlServer = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url, `http://127.0.0.1:${CONTROL_PORT}`);
    const sendJson = (code, data) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };

    try {
      if (req.method === 'GET' && url.pathname === '/status') {
        return sendJson(200, broker.getStatus());
      }
      if (req.method === 'POST' && url.pathname === '/stop') {
        await broker.stop('fault_injection_panel');
        return sendJson(200, { ok: true, status: broker.getStatus() });
      }
      if (req.method === 'POST' && url.pathname === '/start') {
        await broker.start();
        return sendJson(200, { ok: true, status: broker.getStatus() });
      }
      if (req.method === 'POST' && url.pathname === '/restart') {
        const body = await readJsonBody(req);
        const downMs = Math.max(1000, Math.min(30000, Number(body.downMs || 6000)));
        await broker.restart(downMs);
        return sendJson(200, { ok: true, downMs, status: broker.getStatus() });
      }
      if (req.method === 'POST' && url.pathname === '/clear-retained') {
        const body = await readJsonBody(req);
        const cleared = await broker.clearRetained(body.prefix || '');
        return sendJson(200, { ok: true, cleared, count: cleared.length });
      }
      return sendJson(404, { error: 'Not found' });
    } catch (err) {
      return sendJson(500, { error: err.message });
    }
  });

  await new Promise((resolve, reject) => {
    controlServer.once('error', reject);
    controlServer.listen(CONTROL_PORT, '127.0.0.1', resolve);
  });
  console.log(`[Broker] Control API listening on http://127.0.0.1:${CONTROL_PORT}`);
  return { broker, controlServer };
}

if (require.main === module) {
  startBrokerWithControlApi().catch((err) => {
    console.error('[Broker] Fatal error:', err);
    process.exit(1);
  });
}

module.exports = { LocalMqttBroker, startBrokerWithControlApi };
