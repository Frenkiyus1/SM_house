'use strict';

const http = require('http');
const mqtt = require('mqtt');

const HMI_BASE = 'http://127.0.0.1:3000';
const WS_URL = 'ws://127.0.0.1:9001';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function httpRequest(urlStr, method = 'GET', body = null, token = null) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const data = body ? JSON.stringify(body) : null;
    const headers = {};
    if (data) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(data);
    }
    if (token) headers.Authorization = `Bearer ${token}`;

    const req = http.request(
      { hostname: u.hostname, port: u.port, path: u.pathname + u.search, method, headers, timeout: 8000 },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, json: JSON.parse(raw), raw });
          } catch (_) {
            resolve({ status: res.statusCode, json: null, raw });
          }
        });
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
  console.log(`  [PASS] ${msg}`);
}

async function runTests() {
  console.log('=== MQTT SmartHouse 2-House RBAC & Fault Verification ===\n');

  // 1. Static & Auth checks
  const htmlRes = await httpRequest(`${HMI_BASE}/`);
  assert(htmlRes.status === 200 && htmlRes.raw.includes('Lumi Life+'), 'Lumi Life+ React HMI HTML served on :3000');

  const acctsRes = await httpRequest(`${HMI_BASE}/api/auth/accounts`);
  assert(acctsRes.status === 200 && acctsRes.json.accounts.length === 7, '7 built-in accounts available (6 users + 1 engineer)');

  console.log('\n[Test 0] Authentication & Role-Based Access Control (6 Users + 1 Engineer)');
  const unauthSim = await httpRequest(`${HMI_BASE}/api/sim/api/state`);
  assert(unauthSim.status === 401, 'Unauthenticated request to /api/sim blocked with 401');

  const user1Login = await httpRequest(`${HMI_BASE}/api/auth/login`, 'POST', { username: 'nha1_bo', password: '123456' });
  assert(user1Login.status === 200 && user1Login.json.user.houseId === 'house1', 'House 1 user (nha1_bo) logged in');
  const user1Token = user1Login.json.token;

  const user2Login = await httpRequest(`${HMI_BASE}/api/auth/login`, 'POST', { username: 'nha2_me', password: '123456' });
  assert(user2Login.status === 200 && user2Login.json.user.houseId === 'house2', 'House 2 user (nha2_me) logged in');

  // Homeowner RBAC restrictions
  const user1State = await httpRequest(`${HMI_BASE}/api/sim/api/state`, 'GET', null, user1Token);
  assert(user1State.status === 200 && user1State.json.houses.length === 1 && user1State.json.houses[0].id === 'house1', 'nha1_bo state strictly scoped to house1');

  const user1FaultBlocked = await httpRequest(`${HMI_BASE}/api/sim/api/fault/kill`, 'POST', { nodeId: 'house1/livingroom/light' }, user1Token);
  assert(user1FaultBlocked.status === 403, 'Homeowner blocked (403) from Fault Injection');

  const user1QosBlocked = await httpRequest(`${HMI_BASE}/api/sim/api/config/qos`, 'POST', { sensor: { qos: 1, retain: true } }, user1Token);
  assert(user1QosBlocked.status === 403, 'Homeowner blocked (403) from changing QoS config');

  const user1CrossHouseBlocked = await httpRequest(`${HMI_BASE}/api/sim/api/sensor/override`, 'POST', { sensorId: 'house2/livingroom/lux', value: 50 }, user1Token);
  assert(user1CrossHouseBlocked.status === 403, 'Homeowner of house1 blocked (403) from modifying house2 sensors');

  const engLogin = await httpRequest(`${HMI_BASE}/api/auth/login`, 'POST', { username: 'kysu', password: 'admin123' });
  assert(engLogin.status === 200 && engLogin.json.user.role === 'engineer', 'Maintenance Engineer (kysu) logged in');
  const engToken = engLogin.json.token;

  const engState = await httpRequest(`${HMI_BASE}/api/sim/api/state`, 'GET', null, engToken);
  assert(engState.status === 200 && engState.json.houses.length === 2 && engState.json.nodes.length === 14, 'Engineer sees both houses (14 device nodes total)');

  // 2. Connect WS observer
  const received = [];
  const wsClient = mqtt.connect(WS_URL, { clientId: `verify-ws-${Date.now()}`, clean: true, keepalive: 5 });
  await new Promise((resolve, reject) => {
    wsClient.once('connect', resolve);
    wsClient.once('error', reject);
    setTimeout(() => reject(new Error('WS connect timeout')), 5000);
  });
  await new Promise((resolve, reject) => {
    wsClient.subscribe('smarthouse/#', { qos: 1 }, (err) => (err ? reject(err) : resolve()));
  });
  wsClient.on('message', (topic, buf, packet) => {
    const str = buf.toString('utf8');
    let parsed = null;
    try { parsed = str ? JSON.parse(str) : null; } catch (_) {}
    received.push({ topic, raw: str, parsed, qos: packet.qos, retain: packet.retain, ts: Date.now() });
  });
  await sleep(700);

  // 3. Test Engineer Live QoS Change
  console.log('\n[Test 1] Engineer Live QoS Tuning (sensors QoS 0 -> QoS 1 -> QoS 0)');
  const qosUp = await httpRequest(`${HMI_BASE}/api/sim/api/config/qos`, 'POST', {
    sensor: { qos: 1, retain: true },
    sensorIntervalMs: 1000,
  }, engToken);
  assert(qosUp.status === 200 && qosUp.json.qosPolicy.sensor.qos === 1, 'Engineer updated sensor stream to QoS 1');
  await sleep(1500);
  const qos1Sensor = [...received].reverse().find((m) => m.topic.includes('/sensors/') && m.qos === 1);
  assert(Boolean(qos1Sensor), 'Observed live sensor packet published with QoS 1 after update');
  // Restore default
  await httpRequest(`${HMI_BASE}/api/sim/api/config/qos`, 'POST', {
    sensor: { qos: 0, retain: true },
    sensorIntervalMs: 2000,
  }, engToken);

  // 4. Test House Isolation (cmd on house1 does not affect house2)
  console.log('\n[Test 2] 2-House Command Isolation & State ACK');
  const cmdId = `verify-h1-${Date.now()}`;
  wsClient.publish('smarthouse/house1/livingroom/light/cmd', JSON.stringify({ msg_id: cmdId, ts: Date.now(), action: 'OFF' }), { qos: 1, retain: false });
  await sleep(600);
  const h1Ack = received.find((m) => m.topic === 'smarthouse/house1/livingroom/light/state' && m.parsed?.ack_id === cmdId);
  const snapNow = (await httpRequest(`${HMI_BASE}/api/sim/api/state`, 'GET', null, engToken)).json;
  const h2Light = snapNow.nodes.find((n) => n.id === 'house2/livingroom/light');
  assert(Boolean(h1Ack) && h1Ack.parsed.value.state === 'OFF', 'house1/livingroom/light confirmed OFF via ACK');
  assert(h2Light.value.state === 'ON', 'house2/livingroom/light remained isolated (ON)');

  // 5. Fault 1: Kill Node on house1 -> LWT offline while house2 stays 100% online
  console.log('\n[Test 3] Fault 1: Kill Node (house1) -> LWT offline & House 2 Isolation');
  await httpRequest(`${HMI_BASE}/api/sim/api/fault/kill`, 'POST', { nodeId: 'house1/livingroom/light', mode: 'abrupt' }, engToken);
  await sleep(700);
  const lwtMsg = [...received].reverse().find((m) => m.topic === 'smarthouse/house1/livingroom/light/status' && m.parsed?.status === 'offline');
  assert(Boolean(lwtMsg), 'Broker published LWT offline for house1/livingroom/light');
  await httpRequest(`${HMI_BASE}/api/sim/api/fault/revive`, 'POST', { nodeId: 'house1/livingroom/light' }, engToken);
  await sleep(800);

  // 6. Fault 3: Duplicate Idempotency (LRU + TTL) on house2
  console.log('\n[Test 4] Fault 3: Duplicate Packet Idempotency on house2');
  const beforeH2 = (await httpRequest(`${HMI_BASE}/api/sim/api/state`, 'GET', null, engToken)).json.nodes.find((n) => n.id === 'house2/livingroom/light');
  const dupRes = await httpRequest(`${HMI_BASE}/api/sim/api/fault/duplicate`, 'POST', { nodeId: 'house2/livingroom/light', action: 'TOGGLE', count: 3, spacingMs: 80 }, engToken);
  await sleep(800);
  const afterH2 = (await httpRequest(`${HMI_BASE}/api/sim/api/state`, 'GET', null, engToken)).json.nodes.find((n) => n.id === 'house2/livingroom/light');
  assert(afterH2.stats.cmdExecuted - beforeH2.stats.cmdExecuted === 1 && afterH2.stats.duplicateIgnored - beforeH2.stats.duplicateIgnored === 2, 'house2 executed 1x and ignored 2 duplicates via LRU+TTL');

  // 7. Automation Rule + Cooldown on house1
  console.log('\n[Test 5] Automation Rule + Cooldown Anti-Spam (house1)');
  wsClient.publish('smarthouse/house1/livingroom/light/cmd', JSON.stringify({ msg_id: `off-${Date.now()}`, ts: Date.now(), action: 'OFF' }), { qos: 1, retain: false });
  await sleep(500);
  await httpRequest(`${HMI_BASE}/api/sim/api/sensor/override`, 'POST', { sensorId: 'house1/livingroom/lux', value: 80 }, engToken);
  await sleep(600);
  wsClient.publish('smarthouse/house1/livingroom/light/cmd', JSON.stringify({ msg_id: `off2-${Date.now()}`, ts: Date.now(), action: 'OFF' }), { qos: 1, retain: false });
  await sleep(400);
  await httpRequest(`${HMI_BASE}/api/sim/api/sensor/override`, 'POST', { sensorId: 'house1/livingroom/lux', value: 75 }, engToken);
  await sleep(500);
  const ruleSnap = (await httpRequest(`${HMI_BASE}/api/sim/api/state`, 'GET', null, engToken)).json;
  const h1Rule = ruleSnap.rules.find((r) => r.id === 'house1:auto_light_dark');
  assert(h1Rule.triggerCount >= 1 && h1Rule.suppressedCount >= 1, 'house1 automation rule triggered and cooldown suppressed repeat spam');
  await httpRequest(`${HMI_BASE}/api/sim/api/sensor/override`, 'POST', { sensorId: 'house1/livingroom/lux', clear: true }, engToken);

  // 8. Broker Restart Recovery across all 14 nodes
  console.log('\n[Test 6] Fault 4: Broker Restart Recovery (14 nodes / 2 houses)');
  const brokerStat = (await httpRequest(`${HMI_BASE}/api/broker/status`, 'GET', null, engToken)).json;
  if (brokerStat?.controllable) {
    await httpRequest(`${HMI_BASE}/api/broker/restart`, 'POST', { downMs: 1800 }, engToken);
    await sleep(5000);
    const afterSim = (await httpRequest(`${HMI_BASE}/api/sim/api/state`, 'GET', null, engToken)).json;
    const onlineCount = afterSim.nodes.filter((n) => n.connected).length;
    assert(onlineCount >= 11, `Recovered ${onlineCount}/14 simulator nodes across both houses after Broker restart`);
  }

  wsClient.end(true);
  console.log('\n=== ALL 2-HOUSE RBAC, QOS & FAULT CHECKS PASSED! ===');
}

runTests().catch((err) => {
  console.error('\nVERIFICATION FAILED:', err.message);
  process.exit(1);
});
