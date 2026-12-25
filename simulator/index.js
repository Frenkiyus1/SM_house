'use strict';

const http = require('http');
const mqtt = require('mqtt');
const { HOUSES, DEVICES, SENSORS, topics, DEFAULT_QOS_POLICY } = require('../shared/topics');
const { ExponentialBackoff } = require('../shared/backoff');
const { DeviceNode } = require('./device-node');
const { AutomationRuleEngine } = require('./rule-engine');

const BROKER_URL = process.env.MQTT_BROKER_URL || 'mqtt://127.0.0.1:1883';
const API_PORT = Number(process.env.SIMULATOR_API_PORT || 3001);
const INITIAL_KEEPALIVE_SEC = Number(process.env.MQTT_KEEPALIVE || 5);
const INITIAL_SENSOR_INTERVAL_MS = Number(process.env.SENSOR_INTERVAL_MS || 2000);

class SmartHouseSimulator {
  constructor() {
    this.epoch = Math.floor(Date.now() / 1000);
    this.keepaliveSec = INITIAL_KEEPALIVE_SEC;
    this.sensorIntervalMs = INITIAL_SENSOR_INTERVAL_MS;
    this.qosPolicy = JSON.parse(JSON.stringify(DEFAULT_QOS_POLICY));

    this.nodes = new Map();
    this.sensorSeq = new Map();
    this.sensorValues = {
      // Nhà 1 — Villa Thảo Điền
      'house1/livingroom/temp': 27.2,
      'house1/livingroom/humidity': 62,
      'house1/livingroom/lux': 320,
      'house1/livingroom/power': 23,
      'house1/entrance/door': 'CLOSED',
      'house1/entrance/motion': 'CLEAR',
      'house1/bedroom/temp': 26.0,
      // Nhà 2 — Villa Phú Mỹ Hưng
      'house2/livingroom/temp': 25.5,
      'house2/livingroom/humidity': 58,
      'house2/livingroom/lux': 410,
      'house2/livingroom/power': 23,
      'house2/entrance/door': 'CLOSED',
      'house2/entrance/motion': 'CLEAR',
      'house2/bedroom/temp': 24.8,
    };
    this.sensorOverrides = {};

    this.sysClient = null;
    this.sysConnected = false;
    this.sysBackoff = new ExponentialBackoff({ baseMs: 1000, factor: 2, maxMs: 12000 });
    this.sysReconnectTimer = null;
    this.sensorTimer = null;
    this.recentEvents = [];

    this.ruleEngine = new AutomationRuleEngine({
      publishCommand: (nodeId, payload) => this.publishCmd(nodeId, payload),
      getDeviceNode: (nodeId) => this.nodes.get(nodeId),
      emitSysEvent: (evt) => this.emitSysEvent(evt),
    });

    for (const cfg of DEVICES) {
      const node = new DeviceNode(cfg, {
        brokerUrl: BROKER_URL,
        getKeepalive: () => this.keepaliveSec,
        getQosPolicy: () => this.qosPolicy,
        getEpoch: () => this.epoch,
        emitSysEvent: (evt) => this.emitSysEvent(evt),
        onStateChanged: (n) => this._recomputePower(n.houseId),
      });
      this.nodes.set(cfg.id, node);
    }
  }

  start() {
    console.log(
      `[Sim] Starting 2-House SmartHouse Simulator (epoch=${this.epoch}, nodes=${this.nodes.size}, broker=${BROKER_URL})`
    );
    this._connectSysClient();
    for (const node of this.nodes.values()) {
      node.start();
    }
    this._restartSensorLoop();
  }

  _restartSensorLoop() {
    if (this.sensorTimer) clearInterval(this.sensorTimer);
    this.sensorTimer = setInterval(() => this._tickSensors(), this.sensorIntervalMs);
  }

  _connectSysClient() {
    if (this.sysReconnectTimer) {
      clearTimeout(this.sysReconnectTimer);
      this.sysReconnectTimer = null;
    }
    const client = mqtt.connect(BROKER_URL, {
      clientId: `sim-coordinator-${Math.random().toString(16).slice(2, 6)}`,
      clean: true,
      keepalive: this.keepaliveSec,
      reconnectPeriod: 0,
    });
    this.sysClient = client;

    client.on('connect', () => {
      if (this.sysClient !== client) return;
      this.sysConnected = true;
      this.sysBackoff.reset();
      this._publishSystemMeta();
      console.log(`[Sim] Coordinator connected (epoch=${this.epoch})`);
    });

    const onClose = () => {
      if (this.sysClient !== client) return;
      this.sysConnected = false;
      try {
        client.removeAllListeners();
        client.on('error', () => {});
        if (client.keepaliveManager && typeof client.keepaliveManager.destroy === 'function') {
          client.keepaliveManager.destroy();
        }
        if (client.stream && !client.stream.destroyed) client.stream.destroy();
      } catch (_) {}
      this.sysClient = null;
      const step = this.sysBackoff.next();
      this.sysReconnectTimer = setTimeout(() => this._connectSysClient(), step.delayMs);
    };

    client.on('close', onClose);
    client.on('error', onClose);
  }

  _publishSystemMeta() {
    if (!this.sysClient || !this.sysConnected) return;
    this.sysClient.publish(
      topics.sysEpoch(),
      JSON.stringify({ epoch: this.epoch, ts: Date.now() }),
      { qos: 1, retain: true }
    );
    this.sysClient.publish(
      topics.sysQos(),
      JSON.stringify({
        qosPolicy: this.qosPolicy,
        keepaliveSec: this.keepaliveSec,
        sensorIntervalMs: this.sensorIntervalMs,
        ts: Date.now(),
      }),
      { qos: 1, retain: true }
    );
  }

  emitSysEvent(evt) {
    const record = {
      id: `evt-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      ts: Date.now(),
      epoch: this.epoch,
      ...evt,
    };
    this.recentEvents.unshift(record);
    if (this.recentEvents.length > 120) this.recentEvents.pop();

    if (this.sysClient && this.sysConnected) {
      this.sysClient.publish(topics.sysEvents(), JSON.stringify(record), { qos: 0, retain: false });
    }
  }

  publishCmd(nodeId, payload) {
    const node = this.nodes.get(nodeId);
    if (!node || !this.sysClient || !this.sysConnected) return false;
    const cmdTopic = topics.cmd(node.houseId, node.room, node.device);
    this.sysClient.publish(cmdTopic, JSON.stringify(payload), {
      qos: this.qosPolicy.cmd.qos,
      retain: this.qosPolicy.cmd.retain,
    });
    return true;
  }

  _recomputePower(houseId) {
    const houseIds = houseId ? [houseId] : HOUSES.map((h) => h.id);
    for (const hid of houseIds) {
      let total = 15; // standby gateway/router baseline
      for (const node of this.nodes.values()) {
        if (node.houseId === hid) total += node.getActivePowerWatts();
      }
      this.sensorValues[`${hid}/livingroom/power`] = total;
    }
  }

  _tickSensors() {
    const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

    for (const h of HOUSES) {
      const hid = h.id;
      const kTemp = `${hid}/livingroom/temp`;
      const kHum = `${hid}/livingroom/humidity`;
      const kLux = `${hid}/livingroom/lux`;
      const kBedTemp = `${hid}/bedroom/temp`;
      const kDoor = `${hid}/entrance/door`;
      const kMotion = `${hid}/entrance/motion`;

      if (this.sensorOverrides[kTemp] !== undefined) {
        this.sensorValues[kTemp] = Number(this.sensorOverrides[kTemp]);
      } else {
        const fanOn = this.nodes.get(`${hid}/livingroom/fan`)?.value?.state === 'ON';
        const drift = fanOn ? -0.15 : (Math.random() - 0.48) * 0.35;
        this.sensorValues[kTemp] = Number(clamp(this.sensorValues[kTemp] + drift, 20.0, 36.0).toFixed(1));
      }

      if (this.sensorOverrides[kHum] !== undefined) {
        this.sensorValues[kHum] = Number(this.sensorOverrides[kHum]);
      } else {
        const drift = (Math.random() - 0.5) * 1.2;
        this.sensorValues[kHum] = Math.round(clamp(this.sensorValues[kHum] + drift, 35, 85));
      }

      if (this.sensorOverrides[kLux] !== undefined) {
        this.sensorValues[kLux] = Number(this.sensorOverrides[kLux]);
      } else {
        const lightOn = this.nodes.get(`${hid}/livingroom/light`)?.value?.state === 'ON';
        const curtainPos = this.nodes.get(`${hid}/livingroom/curtain`)?.value?.position ?? 100;
        const baseLux = Math.round(80 + curtainPos * 2.4 + (lightOn ? 180 : 0));
        const jitter = Math.round((Math.random() - 0.5) * 16);
        this.sensorValues[kLux] = Math.max(10, baseLux + jitter);
      }

      if (this.sensorOverrides[kBedTemp] !== undefined) {
        this.sensorValues[kBedTemp] = Number(this.sensorOverrides[kBedTemp]);
      } else {
        const ac = this.nodes.get(`${hid}/bedroom/ac`)?.value;
        let next = this.sensorValues[kBedTemp];
        if (ac?.state === 'ON') next += (ac.targetTemp - next) * 0.12;
        else next += (Math.random() - 0.48) * 0.25;
        this.sensorValues[kBedTemp] = Number(clamp(next, 18.0, 34.0).toFixed(1));
      }

      if (this.sensorOverrides[kDoor] !== undefined) this.sensorValues[kDoor] = this.sensorOverrides[kDoor];
      if (this.sensorOverrides[kMotion] !== undefined) this.sensorValues[kMotion] = this.sensorOverrides[kMotion];

      this._recomputePower(hid);
    }

    for (const s of SENSORS) {
      const owner = this.nodes.get(s.ownerNode);
      if (!owner || !owner.connected || owner.killed) continue;
      const seq = (this.sensorSeq.get(s.id) || 0) + 1;
      this.sensorSeq.set(s.id, seq);
      owner.publishSensor(s.metric, this.sensorValues[s.id], s.unit, seq);
    }

    this.ruleEngine.evaluate(this.sensorValues);
  }

  /**
   * Engineer Maintenance: Live QoS, Retain, Keepalive & Sensor Interval tuning.
   */
  updateQosConfig(patch = {}) {
    const sanitizeQos = (v, fallback) => (v === 0 || v === 1 ? v : fallback);
    let needsNodeReconnect = false;

    for (const stream of ['cmd', 'state', 'sensor', 'status']) {
      if (patch[stream] && typeof patch[stream] === 'object') {
        const prev = this.qosPolicy[stream];
        const nextQos = sanitizeQos(Number(patch[stream].qos), prev.qos);
        const nextRetain =
          typeof patch[stream].retain === 'boolean' ? patch[stream].retain : prev.retain;
        if ((stream === 'status' || stream === 'cmd') && nextQos !== prev.qos) {
          needsNodeReconnect = true;
        }
        this.qosPolicy[stream] = { qos: nextQos, retain: nextRetain };
      }
    }

    if (patch.sensorIntervalMs !== undefined) {
      const ms = Math.max(1000, Math.min(10000, Number(patch.sensorIntervalMs) || 2000));
      if (ms !== this.sensorIntervalMs) {
        this.sensorIntervalMs = ms;
        this._restartSensorLoop();
      }
    }

    if (patch.keepaliveSec !== undefined) {
      const ka = Math.max(3, Math.min(60, Number(patch.keepaliveSec) || 5));
      if (ka !== this.keepaliveSec) {
        this.keepaliveSec = ka;
        needsNodeReconnect = true;
      }
    }

    if (needsNodeReconnect || patch.applyToNodes) {
      for (const node of this.nodes.values()) {
        if (!node.killed) node.applyConnectionConfig();
      }
    }

    this._publishSystemMeta();
    this.emitSysEvent({
      type: 'QOS_POLICY_UPDATED',
      detail: `Engineer updated QoS: cmd=QoS${this.qosPolicy.cmd.qos}, state=QoS${this.qosPolicy.state.qos}, sensor=QoS${this.qosPolicy.sensor.qos}, status=QoS${this.qosPolicy.status.qos}, interval=${this.sensorIntervalMs}ms, keepalive=${this.keepaliveSec}s`,
      meta: {
        qosPolicy: this.qosPolicy,
        keepaliveSec: this.keepaliveSec,
        sensorIntervalMs: this.sensorIntervalMs,
      },
    });

    return {
      qosPolicy: this.qosPolicy,
      keepaliveSec: this.keepaliveSec,
      sensorIntervalMs: this.sensorIntervalMs,
      reconnectedNodes: Boolean(needsNodeReconnect || patch.applyToNodes),
    };
  }

  injectDuplicateCommand({ nodeId, action = 'TOGGLE', value, count = 3, spacingMs = 150 }) {
    const node = this.nodes.get(nodeId);
    if (!node) throw new Error(`Unknown nodeId: ${nodeId}`);
    if (!this.sysClient || !this.sysConnected) throw new Error('Coordinator disconnected from broker');

    const msgId = `dup-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    const copies = Math.max(2, Math.min(10, Number(count) || 3));
    const cmdTopic = topics.cmd(node.houseId, node.room, node.device);
    const payload = {
      msg_id: msgId,
      ts: Date.now(),
      action,
      ...(value !== undefined ? { value } : {}),
      source: 'fault_duplicate_injector',
    };
    const serialized = JSON.stringify(payload);

    for (let i = 0; i < copies; i += 1) {
      setTimeout(() => {
        if (this.sysClient && this.sysConnected) {
          this.sysClient.publish(cmdTopic, serialized, {
            qos: this.qosPolicy.cmd.qos,
            retain: false,
          });
        }
      }, i * spacingMs);
    }

    return { msgId, topic: cmdTopic, copies, payload };
  }

  clearStaleRetained({ nodeId, houseId, bumpEpoch = false } = {}) {
    if (!this.sysClient || !this.sysConnected) throw new Error('Coordinator disconnected from broker');

    const clearedTopics = [];
    let targetNodes;
    if (nodeId) {
      targetNodes = resolveTargetNodes(this, nodeId);
    } else {
      targetNodes = Array.from(this.nodes.values()).filter(
        (n) => (!houseId || n.houseId === houseId) && (n.killed || !n.connected)
      );
    }

    for (const node of targetNodes) {
      const toClear = [
        topics.state(node.houseId, node.room, node.device),
        topics.status(node.houseId, node.room, node.device),
        ...SENSORS.filter((s) => s.ownerNode === node.id).map((s) =>
          topics.sensor(node.houseId, s.room, s.metric)
        ),
      ];
      for (const t of toClear) {
        this.sysClient.publish(t, '', { qos: 1, retain: true });
        clearedTopics.push(t);
      }
    }

    if (bumpEpoch) {
      this.epoch += 1;
      this._publishSystemMeta();
      for (const node of this.nodes.values()) {
        if (node.connected && !node.killed) {
          node.publishState(null, 'epoch_refresh');
        }
      }
    }

    this.emitSysEvent({
      type: 'STALE_CLEARED',
      houseId: houseId || 'all',
      deviceId: nodeId || 'offline_nodes',
      detail: `Cleared ${clearedTopics.length} retained topic(s) via empty retained publish${bumpEpoch ? ` & bumped epoch=${this.epoch}` : ''}`,
      meta: { clearedTopics, epoch: this.epoch },
    });

    return { clearedTopics, epoch: this.epoch };
  }

  injectStaleRetained(nodeId = 'house1/livingroom/curtain') {
    const node = this.nodes.get(nodeId);
    if (!node || !this.sysClient || !this.sysConnected) {
      throw new Error('Node not found or coordinator disconnected');
    }
    const stalePayload = {
      value: node.value,
      ack_id: 'stale-legacy-msg',
      ts: Date.now() - 3600_000,
      epoch: this.epoch - 1,
      houseId: node.houseId,
      source: 'stale_retained_demo',
    };
    const t = topics.state(node.houseId, node.room, node.device);
    this.sysClient.publish(t, JSON.stringify(stalePayload), { qos: 1, retain: true });
    this.emitSysEvent({
      type: 'STALE_INJECTED',
      houseId: node.houseId,
      deviceId: nodeId,
      topic: t,
      detail: `Injected stale retained state (epoch=${this.epoch - 1}, age=1h) on ${t}`,
    });
    return { topic: t, payload: stalePayload };
  }

  getSnapshot(filterHouseId = null) {
    const nodesAll = Array.from(this.nodes.values());
    const housesSummary = HOUSES.map((h) => {
      const hNodes = nodesAll.filter((n) => n.houseId === h.id);
      const onlineCount = hNodes.filter((n) => n.connected && !n.killed).length;
      const faultCount = hNodes.filter((n) => n.killed || n.flapping || n.dropAck || n.delayMs > 0).length;
      return {
        ...h,
        onlineCount,
        totalNodes: hNodes.length,
        faultCount,
        temp: this.sensorValues[`${h.id}/livingroom/temp`],
        lux: this.sensorValues[`${h.id}/livingroom/lux`],
        power: this.sensorValues[`${h.id}/livingroom/power`],
      };
    });

    const filteredNodes = filterHouseId
      ? nodesAll.filter((n) => n.houseId === filterHouseId)
      : nodesAll;
    const filteredSensors = filterHouseId
      ? SENSORS.filter((s) => s.houseId === filterHouseId)
      : SENSORS;

    return {
      epoch: this.epoch,
      brokerUrl: BROKER_URL,
      keepalive: this.keepaliveSec,
      sensorIntervalMs: this.sensorIntervalMs,
      qosPolicy: this.qosPolicy,
      sysConnected: this.sysConnected,
      houses: filterHouseId ? housesSummary.filter((h) => h.id === filterHouseId) : housesSummary,
      nodes: filteredNodes.map((n) => n.getSummary()),
      sensors: filteredSensors.map((s) => ({
        ...s,
        value: this.sensorValues[s.id],
        overridden: this.sensorOverrides[s.id] !== undefined,
        seq: this.sensorSeq.get(s.id) || 0,
      })),
      rules: this.ruleEngine.getRules(filterHouseId),
      recentEvents: this.recentEvents
        .filter((e) => !filterHouseId || !e.houseId || e.houseId === filterHouseId)
        .slice(0, 30),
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

function resolveTargetNodes(sim, nodeId) {
  if (!nodeId || nodeId === 'all') {
    return Array.from(sim.nodes.values());
  }
  if (sim.nodes.has(nodeId)) {
    return [sim.nodes.get(nodeId)];
  }
  // Support house-level targeting: "house1" or "house2"
  const byHouse = Array.from(sim.nodes.values()).filter((n) => n.houseId === nodeId);
  if (byHouse.length > 0) return byHouse;

  // Support house/room targeting: "house1/livingroom"
  const byHouseRoom = Array.from(sim.nodes.values()).filter((n) => `${n.houseId}/${n.room}` === nodeId);
  if (byHouseRoom.length > 0) return byHouseRoom;

  throw new Error(`Unknown nodeId/house/room: ${nodeId}`);
}

function startSimulatorServer() {
  const sim = new SmartHouseSimulator();
  sim.start();

  const server = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url, `http://127.0.0.1:${API_PORT}`);
    const sendJson = (code, data) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };

    try {
      if (req.method === 'GET' && url.pathname === '/api/state') {
        const houseId = url.searchParams.get('houseId') || null;
        return sendJson(200, sim.getSnapshot(houseId));
      }

      if (req.method === 'GET' && url.pathname === '/api/config/qos') {
        return sendJson(200, {
          qosPolicy: sim.qosPolicy,
          keepaliveSec: sim.keepaliveSec,
          sensorIntervalMs: sim.sensorIntervalMs,
        });
      }

      const body = req.method === 'POST' ? await readJsonBody(req) : {};

      if (req.method === 'POST' && url.pathname === '/api/config/qos') {
        const updated = sim.updateQosConfig(body);
        return sendJson(200, { ok: true, ...updated });
      }

      if (req.method === 'POST' && url.pathname === '/api/fault/kill') {
        const targets = resolveTargetNodes(sim, body.nodeId);
        for (const n of targets) n.kill(body.mode || 'abrupt');
        return sendJson(200, { ok: true, affected: targets.map((n) => n.id), snapshot: sim.getSnapshot() });
      }

      if (req.method === 'POST' && url.pathname === '/api/fault/revive') {
        const targets = resolveTargetNodes(sim, body.nodeId || 'all');
        for (const n of targets) n.revive();
        return sendJson(200, { ok: true, affected: targets.map((n) => n.id), snapshot: sim.getSnapshot() });
      }

      if (req.method === 'POST' && url.pathname === '/api/fault/flap') {
        const targets = resolveTargetNodes(sim, body.nodeId);
        for (const n of targets) {
          if (body.enabled) n.startFlapping(body.intervalMs);
          else n.stopFlapping();
        }
        return sendJson(200, { ok: true, affected: targets.map((n) => n.id), snapshot: sim.getSnapshot() });
      }

      if (req.method === 'POST' && url.pathname === '/api/fault/delay') {
        const targets = resolveTargetNodes(sim, body.nodeId);
        for (const n of targets) {
          if (body.delayMs !== undefined) n.delayMs = Math.max(0, Math.min(15000, Number(body.delayMs) || 0));
          if (body.dropAck !== undefined) n.dropAck = Boolean(body.dropAck);
        }
        return sendJson(200, { ok: true, affected: targets.map((n) => n.id), snapshot: sim.getSnapshot() });
      }

      if (req.method === 'POST' && url.pathname === '/api/fault/duplicate') {
        const result = sim.injectDuplicateCommand(body);
        return sendJson(200, { ok: true, ...result });
      }

      if (req.method === 'POST' && url.pathname === '/api/fault/clear-retained') {
        const result = sim.clearStaleRetained(body);
        return sendJson(200, { ok: true, ...result });
      }

      if (req.method === 'POST' && url.pathname === '/api/fault/inject-stale') {
        const result = sim.injectStaleRetained(body.nodeId);
        return sendJson(200, { ok: true, ...result });
      }

      if (req.method === 'POST' && url.pathname === '/api/sensor/override') {
        const { sensorId, value, clear } = body;
        if (!sensorId || !(sensorId in sim.sensorValues)) {
          return sendJson(400, { error: `Unknown sensorId: ${sensorId}` });
        }
        if (clear) {
          delete sim.sensorOverrides[sensorId];
        } else {
          sim.sensorOverrides[sensorId] = value;
          sim.sensorValues[sensorId] = value;
          const sensorDef = SENSORS.find((s) => s.id === sensorId);
          const owner = sensorDef && sim.nodes.get(sensorDef.ownerNode);
          if (owner && owner.connected && !owner.killed) {
            const seq = (sim.sensorSeq.get(sensorId) || 0) + 1;
            sim.sensorSeq.set(sensorId, seq);
            owner.publishSensor(sensorDef.metric, value, sensorDef.unit, seq);
          }
          sim.ruleEngine.evaluate(sim.sensorValues, sensorDef?.houseId || null);
        }
        return sendJson(200, { ok: true, snapshot: sim.getSnapshot() });
      }

      if (req.method === 'POST' && url.pathname === '/api/rules/update') {
        const updated = sim.ruleEngine.updateRule(body.ruleId, body);
        if (!updated) return sendJson(404, { error: 'Rule not found' });
        return sendJson(200, { ok: true, rule: updated, rules: sim.ruleEngine.getRules() });
      }

      return sendJson(404, { error: 'Not found' });
    } catch (err) {
      return sendJson(500, { error: err.message });
    }
  });

  server.listen(API_PORT, '0.0.0.0', () => {
    console.log(`[Sim] 2-House Fault & QoS API listening on http://127.0.0.1:${API_PORT}`);
  });

  return { sim, server };
}

if (require.main === module) {
  startSimulatorServer();
}

module.exports = { SmartHouseSimulator, startSimulatorServer };
