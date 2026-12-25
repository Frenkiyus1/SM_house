'use strict';

const mqtt = require('mqtt');
const { ExponentialBackoff } = require('../shared/backoff');
const { LRUCacheTTL } = require('../shared/lru-cache');
const { topics } = require('../shared/topics');

/**
 * Virtual IoT SmartHouse Device Node (multi-house).
 * Each device owns an independent TCP MQTT client so abrupt socket destruction
 * triggers a real broker-level LWT on `smarthouse/{houseId}/{room}/{device}/status`.
 */
class DeviceNode {
  constructor(config, options) {
    this.id = config.id; // e.g. "house1/livingroom/light"
    this.key = config.key; // e.g. "livingroom/light"
    this.houseId = config.houseId;
    this.houseName = config.houseName;
    this.room = config.room;
    this.roomLabel = config.roomLabel;
    this.device = config.device;
    this.label = config.label;
    this.type = config.type;
    this.powerWatts = config.powerWatts || 0;
    this.value = JSON.parse(JSON.stringify(config.initialValue));

    this.brokerUrl = options.brokerUrl;
    this.getKeepalive = options.getKeepalive || (() => 5);
    this.getQosPolicy = options.getQosPolicy;
    this.getEpoch = options.getEpoch;
    this.emitSysEvent = options.emitSysEvent;
    this.onStateChanged = options.onStateChanged;

    this.client = null;
    this.connected = false;
    this.killed = false;
    this.killMode = null;
    this.reconnectTimer = null;
    this.flapTimer = null;
    this.flapping = false;
    this.flapIntervalMs = 4000;
    this.reconnectCount = 0;
    this.nextReconnectAt = null;
    this.lastBackoff = null;

    // Fault injection parameters
    this.delayMs = 0;
    this.dropAck = false;
    this.replyStateOnDuplicate = true;

    // Reliability primitives
    this.backoff = new ExponentialBackoff({
      baseMs: 1000,
      factor: 2,
      maxMs: 12000,
      jitterRatio: 0.35,
    });
    this.dedupCache = new LRUCacheTTL({
      maxSize: 500,
      ttlMs: 60_000,
    });

    this.stats = {
      cmdReceived: 0,
      cmdExecuted: 0,
      duplicateIgnored: 0,
      acksDropped: 0,
      resubscribes: 0,
      lastCmdAt: null,
      lastStateAt: null,
    };
  }

  start() {
    this.killed = false;
    this.killMode = null;
    this._connect();
  }

  /**
   * Gracefully reconnect to apply updated LWT QoS or keepalive settings (engineer maintenance).
   */
  applyConnectionConfig() {
    if (this.killed) return;
    if (this.client) {
      const old = this.client;
      this.client = null;
      this.connected = false;
      try {
        old.removeAllListeners();
        old.on('error', () => {});
        if (old.keepaliveManager && typeof old.keepaliveManager.destroy === 'function') {
          old.keepaliveManager.destroy();
        }
        old.end(true); // Graceful DISCONNECT -> does not trigger LWT
      } catch (_) {}
    }
    this.backoff.reset();
    this._connect();
  }

  _connect() {
    if (this.killed) return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.nextReconnectAt = null;

    const qosPolicy = this.getQosPolicy();
    const keepalive = this.getKeepalive();
    const statusTopic = topics.status(this.houseId, this.room, this.device);
    const cmdTopic = topics.cmd(this.houseId, this.room, this.device);
    const clientId = `sim-${this.houseId}-${this.room}-${this.device}-${Math.random().toString(16).slice(2, 6)}`;

    const lwtPayload = JSON.stringify({
      status: 'offline',
      reason: 'lwt_ungraceful_disconnect',
      houseId: this.houseId,
      device: this.id,
      epoch: this.getEpoch(),
      ts: Date.now(),
    });

    const client = mqtt.connect(this.brokerUrl, {
      clientId,
      clean: true,
      keepalive,
      connectTimeout: 4000,
      reconnectPeriod: 0,
      will: {
        topic: statusTopic,
        payload: lwtPayload,
        qos: qosPolicy.status.qos,
        retain: qosPolicy.status.retain,
      },
    });

    this.client = client;

    client.on('connect', () => {
      if (this.client !== client) return;
      const wasReconnect = this.reconnectCount > 0 || this.backoff.attempt > 0;
      this.connected = true;
      this.backoff.reset();
      this.lastBackoff = null;
      this.nextReconnectAt = null;

      const curPolicy = this.getQosPolicy();
      client.subscribe(cmdTopic, { qos: curPolicy.cmd.qos }, (err) => {
        if (err) {
          console.error(`[Sim][${this.id}] Subscribe failed:`, err.message);
          return;
        }
        if (wasReconnect) {
          this.stats.resubscribes += 1;
          this.emitSysEvent({
            type: 'NODE_RESUBSCRIBED',
            houseId: this.houseId,
            deviceId: this.id,
            topic: cmdTopic,
            detail: `Resubscribed to ${cmdTopic} (QoS ${curPolicy.cmd.qos}) after reconnect #${this.reconnectCount}`,
          });
        }
      });

      const onlinePayload = JSON.stringify({
        status: 'online',
        houseId: this.houseId,
        device: this.id,
        epoch: this.getEpoch(),
        reconnects: this.reconnectCount,
        ts: Date.now(),
      });
      client.publish(statusTopic, onlinePayload, {
        qos: curPolicy.status.qos,
        retain: curPolicy.status.retain,
      });

      this.publishState(null, 'connect_sync');
      this.reconnectCount += 1;
      console.log(`[Sim][${this.id}] Connected as ${clientId} (keepalive=${keepalive}s)`);
    });

    client.on('message', (topic, messageBuffer) => {
      if (this.client !== client || this.killed) return;
      if (topic === cmdTopic) {
        this._handleCommand(topic, messageBuffer);
      }
    });

    const handleDisconnect = (reason) => {
      if (this.client !== client) return;
      const wasConnected = this.connected;
      this.connected = false;
      this._disposeClientSilently(client, true);
      this.client = null;

      if (!this.killed) {
        this._scheduleReconnect(wasConnected ? reason : 'connect_retry');
      }
    };

    client.on('close', () => handleDisconnect('socket_closed'));
    client.on('error', (err) => {
      console.warn(`[Sim][${this.id}] MQTT error: ${err.message}`);
      handleDisconnect('mqtt_error');
    });
  }

  _scheduleReconnect(reason) {
    if (this.killed || this.reconnectTimer) return;
    const step = this.backoff.next();
    this.lastBackoff = step;
    this.nextReconnectAt = Date.now() + step.delayMs;

    console.log(
      `[Sim][${this.id}] Reconnect attempt #${step.attempt} in ${step.delayMs}ms (raw=${step.rawDelayMs}ms, jitter=${step.jitterMs >= 0 ? '+' : ''}${step.jitterMs}ms, reason=${reason})`
    );

    this.emitSysEvent({
      type: 'NODE_RECONNECT_BACKOFF',
      houseId: this.houseId,
      deviceId: this.id,
      detail: `Attempt #${step.attempt} in ${step.delayMs}ms (raw ${step.rawDelayMs}ms, jitter ${step.jitterMs >= 0 ? '+' : ''}${step.jitterMs}ms)`,
      meta: step,
    });

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this._connect();
    }, step.delayMs);
  }

  _handleCommand(topic, messageBuffer) {
    this.stats.cmdReceived += 1;
    this.stats.lastCmdAt = Date.now();

    let payload;
    try {
      payload = JSON.parse(messageBuffer.toString('utf8'));
    } catch (err) {
      console.warn(`[Sim][${this.id}] Invalid JSON cmd:`, err.message);
      return;
    }

    const msgId = payload.msg_id || `auto-${Date.now()}`;

    if (this.dedupCache.has(msgId)) {
      this.stats.duplicateIgnored += 1;
      console.log(`[Sim][${this.id}] DUPLICATE_IGNORED msg_id=${msgId} action=${payload.action}`);
      this.emitSysEvent({
        type: 'DUPLICATE_IGNORED',
        houseId: this.houseId,
        deviceId: this.id,
        topic,
        msg_id: msgId,
        action: payload.action,
        detail: `Duplicate msg_id="${msgId}" ignored by LRU+TTL cache (size=${this.dedupCache.map.size})`,
      });
      if (this.replyStateOnDuplicate) {
        this.publishState(msgId, 'duplicate_ack', true);
      }
      return;
    }

    this.dedupCache.set(msgId, {
      action: payload.action,
      receivedAt: Date.now(),
    });

    const execute = () => {
      if (this.killed || !this.connected) return;

      if (this.dropAck) {
        this.stats.acksDropped += 1;
        console.log(`[Sim][${this.id}] FAULT dropAck active — swallowing ACK for msg_id=${msgId}`);
        this.emitSysEvent({
          type: 'FAULT_ACK_DROPPED',
          houseId: this.houseId,
          deviceId: this.id,
          topic,
          msg_id: msgId,
          detail: `Simulated ACK drop for msg_id="${msgId}" (HMI should transition PENDING -> TIMEOUT)`,
        });
        return;
      }

      this._applyAction(payload);
      this.stats.cmdExecuted += 1;
      this.publishState(msgId, payload.source || 'hmi_cmd', false);
      if (this.onStateChanged) {
        this.onStateChanged(this);
      }
    };

    if (this.delayMs > 0) {
      setTimeout(execute, this.delayMs);
    } else {
      execute();
    }
  }

  _applyAction(payload) {
    const action = String(payload.action || '').toUpperCase();
    const val = payload.value;

    switch (this.type) {
      case 'light': {
        if (action === 'ON') this.value.state = 'ON';
        else if (action === 'OFF') this.value.state = 'OFF';
        else if (action === 'TOGGLE') this.value.state = this.value.state === 'ON' ? 'OFF' : 'ON';
        else if (action === 'SET_BRIGHTNESS' && Number.isFinite(Number(val))) {
          const b = Math.max(0, Math.min(100, Math.round(Number(val))));
          this.value.brightness = b;
          this.value.state = b > 0 ? 'ON' : 'OFF';
        }
        break;
      }
      case 'fan': {
        if (action === 'ON') this.value.state = 'ON';
        else if (action === 'OFF') this.value.state = 'OFF';
        else if (action === 'TOGGLE') this.value.state = this.value.state === 'ON' ? 'OFF' : 'ON';
        else if (action === 'SET_SPEED' && Number.isFinite(Number(val))) {
          const s = Math.max(0, Math.min(3, Math.round(Number(val))));
          this.value.speed = s;
          this.value.state = s > 0 ? 'ON' : 'OFF';
        }
        break;
      }
      case 'curtain': {
        if (action === 'OPEN') {
          this.value.state = 'OPEN';
          this.value.position = 100;
        } else if (action === 'CLOSE' || action === 'CLOSED') {
          this.value.state = 'CLOSED';
          this.value.position = 0;
        } else if (action === 'STOP') {
          this.value.state = (this.value.position ?? 50) >= 50 ? 'OPEN' : 'CLOSED';
        } else if (action === 'TOGGLE') {
          const open = this.value.state !== 'OPEN';
          this.value.state = open ? 'OPEN' : 'CLOSED';
          this.value.position = open ? 100 : 0;
        } else if (action === 'SET_POSITION' && Number.isFinite(Number(val))) {
          const p = Math.max(0, Math.min(100, Math.round(Number(val))));
          this.value.position = p;
          this.value.state = p >= 50 ? 'OPEN' : 'CLOSED';
        }
        break;
      }
      case 'doorlock': {
        if (action === 'LOCK' || action === 'LOCKED') this.value.state = 'LOCKED';
        else if (action === 'UNLOCK' || action === 'UNLOCKED') this.value.state = 'UNLOCKED';
        else if (action === 'TOGGLE') {
          this.value.state = this.value.state === 'LOCKED' ? 'UNLOCKED' : 'LOCKED';
        }
        break;
      }
      case 'ac': {
        if (action === 'ON') this.value.state = 'ON';
        else if (action === 'OFF') this.value.state = 'OFF';
        else if (action === 'TOGGLE') this.value.state = this.value.state === 'ON' ? 'OFF' : 'ON';
        else if (action === 'SET_TEMP' && Number.isFinite(Number(val))) {
          this.value.targetTemp = Math.max(16, Math.min(30, Math.round(Number(val))));
          this.value.state = 'ON';
        }
        break;
      }
      default:
        break;
    }
  }

  publishState(ackId = null, source = 'state_sync', duplicate = false) {
    if (!this.client || !this.connected) return false;
    const qosPolicy = this.getQosPolicy();
    const stateTopic = topics.state(this.houseId, this.room, this.device);
    const payload = {
      value: this.value,
      ack_id: ackId,
      ts: Date.now(),
      epoch: this.getEpoch(),
      houseId: this.houseId,
      source,
      duplicate,
    };
    this.stats.lastStateAt = payload.ts;
    this.client.publish(stateTopic, JSON.stringify(payload), {
      qos: qosPolicy.state.qos,
      retain: qosPolicy.state.retain,
    });
    return true;
  }

  publishSensor(metric, value, unit, seq) {
    if (!this.client || !this.connected || this.killed) return false;
    const qosPolicy = this.getQosPolicy();
    const sensorTopic = topics.sensor(this.houseId, this.room, metric);
    const payload = {
      value,
      unit,
      ts: Date.now(),
      seq,
      epoch: this.getEpoch(),
      houseId: this.houseId,
    };
    this.client.publish(sensorTopic, JSON.stringify(payload), {
      qos: qosPolicy.sensor.qos,
      retain: qosPolicy.sensor.retain,
    });
    return true;
  }

  _disposeClientSilently(client, destroyStream = true) {
    if (!client) return;
    try {
      client.removeAllListeners();
      client.on('error', () => {});
      if (client.keepaliveManager && typeof client.keepaliveManager.destroy === 'function') {
        client.keepaliveManager.destroy();
      }
      if (client.pingTimer) {
        clearInterval(client.pingTimer);
        client.pingTimer = null;
      }
      if (destroyStream && client.stream && !client.stream.destroyed) {
        client.stream.destroy();
      }
    } catch (_) {}
  }

  kill(mode = 'abrupt') {
    this.stopFlapping();
    this.killed = true;
    this.killMode = mode;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.nextReconnectAt = null;
    const client = this.client;
    this.connected = false;
    const keepalive = this.getKeepalive();

    if (!client) return;

    if (mode === 'keepalive_timeout') {
      console.log(
        `[Sim][${this.id}] FAULT KILL (keepalive_timeout) — silencing PINGREQ; Broker LWT expected in ~${Math.round(keepalive * 1.5)}s`
      );
      this._disposeClientSilently(client, false);
      if (client.stream && typeof client.stream.pause === 'function') {
        client.stream.pause();
      }
      setTimeout(() => {
        try {
          if (client.stream && !client.stream.destroyed) client.stream.destroy();
        } catch (_) {}
      }, Math.round(keepalive * 2200));
      this.client = null;
    } else {
      console.log(`[Sim][${this.id}] FAULT KILL (abrupt TCP destroy, NO DISCONNECT) -> triggering Broker LWT`);
      this._disposeClientSilently(client, true);
      this.client = null;
    }

    this.emitSysEvent({
      type: 'FAULT_NODE_KILLED',
      houseId: this.houseId,
      deviceId: this.id,
      detail:
        mode === 'keepalive_timeout'
          ? `Node silenced (no PINGREQ, no DISCONNECT) — awaiting Broker LWT after ~${Math.round(keepalive * 1.5)}s`
          : `TCP socket severed abruptly without DISCONNECT — Broker LWT triggered`,
    });
  }

  revive() {
    if (!this.killed && this.connected) return;
    console.log(`[Sim][${this.id}] Reviving node...`);
    this.killed = false;
    this.killMode = null;
    this.backoff.reset();
    this._connect();
  }

  startFlapping(intervalMs = 3500) {
    this.stopFlapping();
    if (this.killed) this.revive();
    this.flapping = true;
    this.flapIntervalMs = Math.max(1500, Math.min(15000, Number(intervalMs) || 3500));
    console.log(`[Sim][${this.id}] FAULT FLAPPING enabled (every ${this.flapIntervalMs}ms)`);

    const dropOnce = () => {
      if (!this.flapping || this.killed) return;
      if (this.client && this.client.stream && !this.client.stream.destroyed) {
        console.log(`[Sim][${this.id}] Flapping drop — severing socket`);
        this.client.stream.destroy();
      }
    };

    dropOnce();
    this.flapTimer = setInterval(dropOnce, this.flapIntervalMs);
  }

  stopFlapping() {
    if (this.flapTimer) {
      clearInterval(this.flapTimer);
      this.flapTimer = null;
    }
    this.flapping = false;
  }

  getActivePowerWatts() {
    if (this.killed || !this.connected) return 0;
    if (this.type === 'light' && this.value.state === 'ON') {
      return Math.round((this.powerWatts * (this.value.brightness ?? 100)) / 100);
    }
    if (this.type === 'fan' && this.value.state === 'ON') {
      return Math.round((this.powerWatts * (this.value.speed ?? 2)) / 3);
    }
    if (this.type === 'ac' && this.value.state === 'ON') {
      const delta = Math.max(1, 30 - (this.value.targetTemp ?? 25));
      return Math.round(450 + delta * 45);
    }
    if (this.type === 'doorlock') return this.powerWatts;
    return 0;
  }

  getSummary() {
    return {
      id: this.id,
      key: this.key,
      houseId: this.houseId,
      houseName: this.houseName,
      room: this.room,
      roomLabel: this.roomLabel,
      device: this.device,
      label: this.label,
      type: this.type,
      connected: this.connected,
      killed: this.killed,
      killMode: this.killMode,
      flapping: this.flapping,
      flapIntervalMs: this.flapIntervalMs,
      delayMs: this.delayMs,
      dropAck: this.dropAck,
      value: this.value,
      keepalive: this.getKeepalive(),
      backoffAttempt: this.backoff.attempt,
      lastBackoff: this.lastBackoff,
      nextReconnectAt: this.nextReconnectAt,
      dedup: this.dedupCache.stats(),
      stats: this.stats,
    };
  }

  shutdown() {
    this.stopFlapping();
    this.killed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.client) {
      try {
        this._disposeClientSilently(this.client, false);
        this.client.end(true);
      } catch (_) {}
    }
  }
}

module.exports = { DeviceNode };
