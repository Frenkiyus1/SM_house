import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_QOS_POLICY,
  DEFAULT_RULES,
  DEVICE_TEMPLATES,
  HOUSES,
  SENSOR_TEMPLATES,
  computeBackoff,
  computeDevicePower,
  createInitialDevices,
  createInitialSensors,
} from '../data/mockConfig';

const SmartHouseContext = createContext(null);

const formatTimeMs = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(
    d.getSeconds()
  ).padStart(2, '0')}.${String(d.getMilliseconds()).padStart(3, '0')}`;
};

export function SmartHouseProvider({ children }) {
  // Theme (Dark Mode Lumi default + Light toggle)
  const [darkMode, setDarkMode] = useState(() => {
    try {
      const saved = localStorage.getItem('lumi_theme');
      return saved ? saved === 'dark' : true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('lumi_theme', darkMode ? 'dark' : 'light');
    } catch {}
  }, [darkMode]);

  // Mode: 'mock' (instant standalone interactive demo) | 'live' (connected to Mosquitto/Aedes WS + RBAC)
  const [dataMode, setDataMode] = useState('mock');

  // Auth state (for Live MQTT RBAC or Demo User display)
  const [authToken, setAuthToken] = useState(() => {
    try {
      return localStorage.getItem('smarthouse_auth_token') || null;
    } catch {
      return null;
    }
  });
  const [currentUser, setCurrentUser] = useState(null);
  const [demoAccounts, setDemoAccounts] = useState([]);
  const [authScreenOpen, setAuthScreenOpen] = useState(false);

  // Houses & navigation
  const [houses, setHouses] = useState(HOUSES);
  const [selectedHouseId, setSelectedHouseId] = useState('house1');
  const [activeNav, setActiveNav] = useState('home'); // home | room | automation | fault
  const [activeRoom, setActiveRoom] = useState('all'); // all | livingroom | bedroom | kitchen | hallway
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Broker / Connection Layer 1
  const [brokerConnected, setBrokerConnected] = useState(true);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const [nextReconnectAt, setNextReconnectAt] = useState(null);
  const [reconnectCountdownSec, setReconnectCountdownSec] = useState(0);
  const [ackTimeoutMs, setAckTimeoutMs] = useState(4000);
  const [currentEpoch, setCurrentEpoch] = useState(1);

  // Core Device & Sensor state
  const [devices, setDevices] = useState(() => createInitialDevices(HOUSES));
  const [sensors, setSensors] = useState(() => createInitialSensors(HOUSES));
  const [rules, setRules] = useState(() => [...DEFAULT_RULES('house1'), ...DEFAULT_RULES('house2')]);
  const [qosPolicy, setQosPolicy] = useState(DEFAULT_QOS_POLICY);
  const [keepaliveSec, setKeepaliveSec] = useState(5);
  const [sensorIntervalMs, setSensorIntervalMs] = useState(2000);

  // Command Queue (Layer 1 offline queue + Layer 3 ACK/TIMEOUT tracker)
  const [commandQueue, setCommandQueue] = useState([]);
  const inFlightTimers = useRef(new Map());
  const mockDedupCache = useRef(new Map()); // msg_id -> expiresAt
  const reconnectTimerRef = useRef(null);
  const flapTimersRef = useRef(new Map());
  const wsClientRef = useRef(null);
  const brokerHoldUntilRef = useRef(0);
  const brokerDownMockRef = useRef(false);

  // Telemetry & Logs
  const [rttSamples, setRttSamples] = useState([28, 34, 24, 41, 31]);
  const [pktStats, setPktStats] = useState({ rate: 3.5, tx: 0, rx: 0 });
  const pktTimesRef = useRef([]);
  const [inspectorLogs, setInspectorLogs] = useState([]);
  const [inspectorPaused, setInspectorPaused] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [brokerBackendStatus, setBrokerBackendStatus] = useState({ controllable: false, running: true });
  const [simSnapshot, setSimSnapshot] = useState(null);

  const devicesRef = useRef(devices);
  devicesRef.current = devices;
  const sensorsRef = useRef(sensors);
  sensorsRef.current = sensors;
  const brokerConnectedRef = useRef(brokerConnected);
  brokerConnectedRef.current = brokerConnected;
  const qosRef = useRef(qosPolicy);
  qosRef.current = qosPolicy;
  const ackTimeoutRef = useRef(ackTimeoutMs);
  ackTimeoutRef.current = ackTimeoutMs;
  const epochRef = useRef(currentEpoch);
  epochRef.current = currentEpoch;
  const pausedRef = useRef(inspectorPaused);
  pausedRef.current = inspectorPaused;

  // Helpers
  const pushToast = useCallback((message, type = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    setToasts((prev) => [{ id, message, type }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const recordPacket = useCallback((dir) => {
    pktTimesRef.current.push(Date.now());
    setPktStats((prev) => ({
      ...prev,
      tx: dir === 'tx' ? prev.tx + 1 : prev.tx,
      rx: dir === 'rx' ? prev.rx + 1 : prev.rx,
    }));
  }, []);

  const recordRtt = useCallback((rttMs) => {
    setRttSamples((prev) => [...prev.slice(-19), Math.max(1, Math.round(rttMs))]);
  }, []);

  const addLog = useCallback((entry) => {
    if (pausedRef.current) return;
    setInspectorLogs((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(16).slice(2, 7)}`,
        timeStr: formatTimeMs(),
        ...entry,
      },
      ...prev,
    ].slice(0, 260));
  }, []);

  // Recompute packet rate every 400ms + reconnect countdown timer
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      const windowMs = 5000;
      pktTimesRef.current = pktTimesRef.current.filter((t) => now - t <= windowMs);
      const rate = Number((pktTimesRef.current.length / (windowMs / 1000)).toFixed(1));
      setPktStats((prev) => (prev.rate === rate ? prev : { ...prev, rate }));

      if (nextReconnectAt) {
        setReconnectCountdownSec(Math.max(0, (nextReconnectAt - now) / 1000));
      } else {
        setReconnectCountdownSec(0);
      }
    }, 250);
    return () => clearInterval(timer);
  }, [nextReconnectAt]);

  // Apply action helper (for mock simulator)
  const applyActionToValue = useCallback((type, curVal, action, val) => {
    const next = { ...curVal };
    const act = String(action || '').toUpperCase();
    if (type === 'light') {
      if (act === 'ON') next.state = 'ON';
      else if (act === 'OFF') next.state = 'OFF';
      else if (act === 'TOGGLE') next.state = next.state === 'ON' ? 'OFF' : 'ON';
      else if (act === 'SET_BRIGHTNESS') {
        const b = Math.max(0, Math.min(100, Math.round(Number(val))));
        next.brightness = b;
        next.state = b > 0 ? 'ON' : 'OFF';
      }
    } else if (type === 'fan') {
      if (act === 'ON') next.state = 'ON';
      else if (act === 'OFF') next.state = 'OFF';
      else if (act === 'TOGGLE') next.state = next.state === 'ON' ? 'OFF' : 'ON';
      else if (act === 'SET_SPEED') {
        const s = Math.max(0, Math.min(3, Math.round(Number(val))));
        next.speed = s;
        next.state = s > 0 ? 'ON' : 'OFF';
      }
    } else if (type === 'curtain') {
      if (act === 'OPEN') {
        next.state = 'OPEN';
        next.position = 100;
      } else if (act === 'CLOSE' || act === 'CLOSED') {
        next.state = 'CLOSED';
        next.position = 0;
      } else if (act === 'STOP') {
        // Keep current position as confirmed stop state
        next.state = (next.position ?? 50) >= 50 ? 'OPEN' : 'CLOSED';
      } else if (act === 'TOGGLE') {
        const open = next.state !== 'OPEN';
        next.state = open ? 'OPEN' : 'CLOSED';
        next.position = open ? 100 : 0;
      } else if (act === 'SET_POSITION') {
        const p = Math.max(0, Math.min(100, Math.round(Number(val))));
        next.position = p;
        next.state = p >= 50 ? 'OPEN' : 'CLOSED';
      }
    } else if (type === 'doorlock') {
      if (act === 'LOCK') next.state = 'LOCKED';
      else if (act === 'UNLOCK') next.state = 'UNLOCKED';
      else if (act === 'TOGGLE') next.state = next.state === 'LOCKED' ? 'UNLOCKED' : 'LOCKED';
    } else if (type === 'ac') {
      if (act === 'ON') next.state = 'ON';
      else if (act === 'OFF') next.state = 'OFF';
      else if (act === 'TOGGLE') next.state = next.state === 'ON' ? 'OFF' : 'ON';
      else if (act === 'SET_TEMP') {
        next.targetTemp = Math.max(16, Math.min(30, Math.round(Number(val))));
        next.state = 'ON';
      } else if (act === 'SET_FAN') {
        next.fanSpeed = Math.max(1, Math.min(3, Math.round(Number(val))));
      }
    }
    return next;
  }, []);

  // Recompute mock house power
  const recomputeHousePowerMock = useCallback((devs, houseId) => {
    let total = 18;
    for (const d of Object.values(devs)) {
      if (d.houseId === houseId) total += computeDevicePower(d);
    }
    return total;
  }, []);

  // Command Timeout Handler
  const handleCommandTimeout = useCallback(
    (msgId, deviceId) => {
      inFlightTimers.current.delete(msgId);
      setCommandQueue((prev) =>
        prev.map((q) => {
          if (q.msg_id !== msgId || q.status !== 'PENDING') return q;
          const exhausted = q.retries >= q.maxRetries;
          const nextStatus = exhausted ? 'FAILED' : 'TIMEOUT';
          const updated = {
            ...q,
            status: nextStatus,
            note: exhausted
              ? `Hết ${q.maxRetries} lần thử — Không nhận được ACK`
              : `Quá ${ackTimeoutRef.current / 1000}s chưa nhận state ACK`,
          };
          setDevices((dPrev) => {
            const dev = dPrev[deviceId];
            if (!dev || dev.pendingCmd?.msg_id !== msgId) return dPrev;
            return { ...dPrev, [deviceId]: { ...dev, pendingCmd: updated } };
          });
          addLog({
            dir: 'SYS',
            houseId: devHouse(deviceId),
            topic: `hmi/timeout/${deviceId}`,
            qos: 1,
            retain: false,
            flags: [nextStatus],
            payload: `${nextStatus}: msg_id=${msgId} sau ${ackTimeoutRef.current}ms`,
          });
          pushToast(`${nextStatus}: ${q.label} chưa phản hồi sau ${ackTimeoutRef.current / 1000}s`, 'error');
          return updated;
        })
      );
    },
    [addLog, pushToast]
  );

  // ACK handler (matched by ack_id)
  const handleAckReceived = useCallback(
    (ackId, deviceId, newValue, meta = {}) => {
      const timer = inFlightTimers.current.get(ackId);
      if (timer) {
        clearTimeout(timer);
        inFlightTimers.current.delete(ackId);
      }

      const now = Date.now();
      setCommandQueue((prev) =>
        prev.map((q) => {
          if (q.msg_id !== ackId) return q;
          const rtt = Math.max(8, now - (q.sentAt || now));
          recordRtt(rtt);
          return {
            ...q,
            status: 'ACKED',
            rttMs: rtt,
            note: meta.duplicate ? `ACK trùng (${rtt}ms)` : `Đã xác nhận (${rtt}ms)`,
          };
        })
      );

      setDevices((prev) => {
        const dev = prev[deviceId];
        if (!dev) return prev;
        const nextDevs = {
          ...prev,
          [deviceId]: {
            ...dev,
            confirmedValue: newValue ?? dev.confirmedValue,
            stateTs: now,
            stateEpoch: meta.epoch ?? epochRef.current,
            isStale: Boolean(meta.epoch && meta.epoch < epochRef.current),
            retainedCleared: false,
            pendingCmd: dev.pendingCmd?.msg_id === ackId ? null : dev.pendingCmd,
            stats: meta.incrementExec
              ? { ...dev.stats, cmdExecuted: dev.stats.cmdExecuted + 1 }
              : dev.stats,
          },
        };
        if (meta.recomputePower) {
          const pw = recomputeHousePowerMock(nextDevs, dev.houseId);
          setSensors((sPrev) => {
            const pKey = `${dev.houseId}/livingroom/power`;
            const curP = sPrev[pKey];
            if (!curP) return sPrev;
            return { ...sPrev, [pKey]: { ...curP, value: pw, ts: now, seq: curP.seq + 1 } };
          });
        }
        return nextDevs;
      });
    },
    [recordRtt, recomputeHousePowerMock]
  );

  // =========================================================================
  // AUTH & BACKEND HELPERS
  // =========================================================================
  const fetchAccounts = useCallback(async () => {
    try {
      const r = await fetch('/api/auth/accounts');
      if (r.ok) {
        const data = await r.json();
        setDemoAccounts(data.accounts || []);
        if (data.houses) setHouses(data.houses);
      }
    } catch {}
  }, []);

  useEffect(() => {
    fetchAccounts();
    if (authToken) {
      fetch('/api/auth/me', { headers: { Authorization: `Bearer ${authToken}` } })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.ok && data.user) {
            setCurrentUser(data.user);
            setSelectedHouseId(data.user.houseId || 'house1');
          }
        })
        .catch(() => {});
    }
  }, [fetchAccounts, authToken]);

  const apiCall = useCallback(
    async (path, method = 'GET', body = null) => {
      const headers = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      if (body) headers['Content-Type'] = 'application/json';
      const res = await fetch(path, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      return data;
    },
    [authToken]
  );

  const login = useCallback(
    async (username, password) => {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Sai tên đăng nhập hoặc mật khẩu');
      }
      setAuthToken(data.token);
      setCurrentUser(data.user);
      setSelectedHouseId(data.user.houseId || 'house1');
      if (data.houses) setHouses(data.houses);
      try {
        localStorage.setItem('smarthouse_auth_token', data.token);
      } catch {}
      setAuthScreenOpen(false);
      setDataMode('live');
      pushToast(`Đăng nhập thành công: ${data.user.displayName}`, 'success');
      return data.user;
    },
    [pushToast]
  );

  const logout = useCallback(async () => {
    try {
      if (authToken) {
        await fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${authToken}` } });
      }
    } catch {}
    setAuthToken(null);
    setCurrentUser(null);
    try {
      localStorage.removeItem('smarthouse_auth_token');
    } catch {}
    if (wsClientRef.current) {
      try {
        wsClientRef.current.removeAllListeners();
        wsClientRef.current.on('error', () => {});
        wsClientRef.current.end(true);
      } catch {}
      wsClientRef.current = null;
    }
    setDataMode('mock');
    setBrokerConnected(true);
    setNextReconnectAt(null);
    setAuthScreenOpen(false);
    pushToast('Đã đăng xuất — chuyển về chế độ Mock Demo.', 'info');
  }, [authToken, pushToast]);

  // =========================================================================
  // MOCK SIMULATOR ENGINE (sensors tick, rule cooldown, reconnect backoff)
  // =========================================================================
  useEffect(() => {
    if (dataMode !== 'mock') return;
    const interval = setInterval(() => {
      if (!brokerConnectedRef.current) return;
      const now = Date.now();
      setSensors((prev) => {
        const next = { ...prev };
        for (const h of HOUSES) {
          const tKey = `${h.id}/livingroom/temp`;
          const hKey = `${h.id}/livingroom/humidity`;
          const lKey = `${h.id}/livingroom/lux`;
          const pKey = `${h.id}/livingroom/power`;

          const fanOn = devicesRef.current[`${h.id}/livingroom/fan`]?.confirmedValue?.state === 'ON';
          const lightOn = devicesRef.current[`${h.id}/livingroom/light`]?.confirmedValue?.state === 'ON';
          const curtainPos = devicesRef.current[`${h.id}/livingroom/curtain`]?.confirmedValue?.position ?? 80;

          if (next[tKey]) {
            const curT = Number(next[tKey].value) || 27;
            const drift = fanOn ? -0.1 : (Math.random() - 0.48) * 0.25;
            next[tKey] = {
              ...next[tKey],
              value: Number(Math.max(20, Math.min(36, curT + drift)).toFixed(1)),
              ts: now,
              seq: next[tKey].seq + 1,
            };
          }
          if (next[hKey]) {
            const curH = Number(next[hKey].value) || 60;
            next[hKey] = {
              ...next[hKey],
              value: Math.round(Math.max(38, Math.min(82, curH + (Math.random() - 0.5) * 1.4))),
              ts: now,
              seq: next[hKey].seq + 1,
            };
          }
          if (next[lKey] && !next[lKey].manualOverride) {
            const targetLux = Math.round(90 + curtainPos * 2.4 + (lightOn ? 160 : 0) + (Math.random() - 0.5) * 14);
            next[lKey] = {
              ...next[lKey],
              value: Math.max(20, targetLux),
              ts: now,
              seq: next[lKey].seq + 1,
            };
          }
          if (next[pKey]) {
            const pw = recomputeHousePowerMock(devicesRef.current, h.id);
            next[pKey] = { ...next[pKey], value: pw, ts: now, seq: next[pKey].seq + 1 };
          }
        }
        return next;
      });
      recordPacket('rx');
      const h1Lux = sensorsRef.current['house1/livingroom/lux'];
      if (h1Lux) {
        addLog({
          dir: 'RX',
          houseId: 'house1',
          topic: 'smarthouse/house1/livingroom/sensors/lux',
          qos: qosRef.current.sensor.qos,
          retain: qosRef.current.sensor.retain,
          flags: qosRef.current.sensor.retain ? ['RETAIN'] : [],
          payload: JSON.stringify({ value: h1Lux.value, unit: 'lux', ts: now, seq: h1Lux.seq + 1 }),
        });
      }
    }, sensorIntervalMs);
    return () => clearInterval(interval);
  }, [dataMode, sensorIntervalMs, addLog, recordPacket, recomputeHousePowerMock]);

  // Evaluate Automation Rules in Mock Mode
  const evaluateRulesMock = useCallback(
    (latestSensors) => {
      const now = Date.now();
      setRules((prevRules) =>
        prevRules.map((rule) => {
          if (!rule.enabled) return rule;
          const reading = latestSensors[rule.sensorId]?.value;
          if (reading === undefined) return rule;

          let met = false;
          if (rule.operator === '<') met = Number(reading) < Number(rule.threshold);
          else if (rule.operator === '>') met = Number(reading) > Number(rule.threshold);
          else if (rule.operator === '==') met = String(reading) === String(rule.threshold);
          if (met && rule.id.endsWith(':auto_light_motion')) {
            const lux = Number(latestSensors[`${rule.houseId}/livingroom/lux`]?.value ?? 500);
            if (lux >= 220) met = false;
          }
          if (!met) return rule;

          const target = devicesRef.current[rule.targetNodeId];
          if (!target || !target.online || target.confirmedValue?.state === 'ON') return rule;

          const elapsed = now - rule.lastTriggeredAt;
          if (rule.lastTriggeredAt > 0 && elapsed < rule.cooldownMs) {
            addLog({
              dir: 'SYS',
              houseId: rule.houseId,
              topic: 'smarthouse/_sys/events',
              qos: 0,
              retain: false,
              flags: ['COOLDOWN'],
              payload: `RULE_COOLDOWN_BLOCKED: ${rule.name} (${((rule.cooldownMs - elapsed) / 1000).toFixed(1)}s left)`,
            });
            return { ...rule, suppressedCount: rule.suppressedCount + 1 };
          }

          // Trigger rule command
          const nextVal = applyActionToValue(target.type, target.confirmedValue, rule.action);
          addLog({
            dir: 'SYS',
            houseId: rule.houseId,
            topic: 'smarthouse/_sys/events',
            qos: 0,
            retain: false,
            flags: ['RULE'],
            payload: `RULE_TRIGGERED: ${rule.name} (${reading}) -> ${rule.targetNodeId} ${rule.action}`,
          });
          setTimeout(() => {
            handleAckReceived(`rule-${rule.id}-${now}`, rule.targetNodeId, nextVal, {
              incrementExec: true,
              recomputePower: true,
            });
          }, 120);
          pushToast(`🤖 Tự động hóa: ${rule.name}`, 'info');
          return { ...rule, lastTriggeredAt: now, triggerCount: rule.triggerCount + 1 };
        })
      );
    },
    [addLog, applyActionToValue, handleAckReceived, pushToast]
  );

  // =========================================================================
  // LIVE MQTT WEBSOCKETS ENGINE
  // =========================================================================
  const scheduleLiveReconnect = useCallback(
    (reason) => {
      if (reconnectTimerRef.current) return;
      const now = Date.now();
      if (now < brokerHoldUntilRef.current) {
        const wait = brokerHoldUntilRef.current - now;
        setNextReconnectAt(brokerHoldUntilRef.current);
        reconnectTimerRef.current = setTimeout(() => {
          reconnectTimerRef.current = null;
          connectLiveMqtt();
        }, wait);
        return;
      }

      setReconnectAttempt((prev) => {
        const attempt = prev + 1;
        const step = computeBackoff(attempt);
        setNextReconnectAt(Date.now() + step.delayMs);
        addLog({
          dir: 'SYS',
          houseId: 'all',
          topic: 'hmi/ws/reconnect',
          qos: 0,
          retain: false,
          flags: ['BACKOFF'],
          payload: `WS down (${reason}) — thử lại lần #${attempt} sau ${step.delayMs}ms (jitter ${step.jitterMs >= 0 ? '+' : ''}${step.jitterMs}ms)`,
        });
        reconnectTimerRef.current = setTimeout(() => {
          reconnectTimerRef.current = null;
          connectLiveMqtt();
        }, step.delayMs);
        return attempt;
      });
    },
    [addLog]
  );

  const connectLiveMqtt = useCallback(() => {
    if (dataMode !== 'live' || !window.mqtt) return;
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wsClientRef.current) {
      try {
        wsClientRef.current.removeAllListeners();
        wsClientRef.current.on('error', () => {});
        wsClientRef.current.end(true);
      } catch {}
      wsClientRef.current = null;
    }

    const wsUrl = `ws://${window.location.hostname || 'localhost'}:9001`;
    const client = window.mqtt.connect(wsUrl, {
      clientId: `lumi-hmi-${currentUser?.username || 'guest'}-${Math.random().toString(16).slice(2, 6)}`,
      clean: true,
      keepalive: 5,
      connectTimeout: 4000,
      reconnectPeriod: 0,
    });
    wsClientRef.current = client;

    client.on('connect', () => {
      if (wsClientRef.current !== client) return;
      setBrokerConnected(true);
      setReconnectAttempt(0);
      setNextReconnectAt(null);

      const subTopics =
        currentUser?.role === 'user'
          ? [`smarthouse/${currentUser.houseId}/#`, 'smarthouse/_sys/epoch', 'smarthouse/_sys/qos']
          : ['smarthouse/#'];

      client.subscribe(subTopics, { qos: 1 });
      addLog({
        dir: 'SYS',
        houseId: 'all',
        topic: subTopics.join(', '),
        qos: 1,
        retain: false,
        flags: ['RESUBSCRIBED'],
        payload: `Connected to ${wsUrl} and subscribed`,
      });
      pushToast('Đã kết nối Live MQTT Broker (WebSockets)', 'success');
    });

    client.on('message', (topic, buf, packet) => {
      if (wsClientRef.current !== client) return;
      recordPacket('rx');
      const rawStr = buf ? buf.toString('utf8') : '';
      const qos = packet?.qos ?? 0;
      const retain = Boolean(packet?.retain);
      let payload = null;
      if (rawStr) {
        try {
          payload = JSON.parse(rawStr);
        } catch {
          payload = rawStr;
        }
      }
      const flags = [];
      if (retain) flags.push('RETAIN');

      if (topic === 'smarthouse/_sys/epoch' && payload?.epoch) {
        setCurrentEpoch(payload.epoch);
        return;
      }
      if (topic === 'smarthouse/_sys/qos' && payload?.qosPolicy) {
        setQosPolicy(payload.qosPolicy);
        setKeepaliveSec(payload.keepaliveSec ?? 5);
        setSensorIntervalMs(payload.sensorIntervalMs ?? 2000);
        return;
      }
      if (topic === 'smarthouse/_sys/events' && payload) {
        if (payload.type === 'DUPLICATE_IGNORED') {
          flags.push('DUPLICATE_IGNORED');
          pushToast(`LRU Idempotency: Đã chặn lệnh trùng ${payload.msg_id}`, 'warning');
        } else if (payload.type === 'RULE_TRIGGERED') flags.push('RULE');
        else if (payload.type === 'RULE_COOLDOWN_BLOCKED') flags.push('COOLDOWN');
        else if (payload.type === 'NODE_RESUBSCRIBED') flags.push('RESUBSCRIBED');
        addLog({
          dir: 'SYS',
          houseId: payload.houseId || 'all',
          topic,
          qos,
          retain,
          flags,
          isDuplicate: payload.type === 'DUPLICATE_IGNORED',
          payload: payload.detail || rawStr,
        });
        return;
      }

      const parts = topic.split('/');
      if (parts[0] === 'smarthouse' && (parts[1] === 'house1' || parts[1] === 'house2')) {
        const hid = parts[1];
        if (parts[3] === 'sensors' && parts[4]) {
          const sid = `${hid}/${parts[2]}/${parts[4]}`;
          setSensors((prev) => ({
            ...prev,
            [sid]: {
              ...(prev[sid] || { key: `${parts[2]}/${parts[4]}`, houseId: hid }),
              value: payload?.value ?? '--',
              unit: payload?.unit ?? prev[sid]?.unit ?? '',
              ts: payload?.ts || Date.now(),
              seq: payload?.seq ?? (prev[sid]?.seq || 0) + 1,
            },
          }));
          addLog({ dir: 'RX', houseId: hid, topic, qos, retain, flags, payload: rawStr });
          return;
        }
        if (parts.length === 5) {
          const devId = `${hid}/${parts[2]}/${parts[3]}`;
          const kind = parts[4];
          if (kind === 'status') {
            const isOffline = payload?.status === 'offline';
            if (isOffline) flags.push('LWT');
            setDevices((prev) => {
              const dev = prev[devId];
              if (!dev) return prev;
              return {
                ...prev,
                [devId]: {
                  ...dev,
                  online: rawStr ? !isOffline : false,
                  lwtReason: isOffline ? payload?.reason || 'lwt_offline' : null,
                  statusTs: payload?.ts || Date.now(),
                  retainedCleared: !rawStr,
                },
              };
            });
            addLog({ dir: 'RX', houseId: hid, topic, qos, retain, flags, isLwt: isOffline, payload: rawStr || '<CLEARED>' });
            return;
          }
          if (kind === 'state') {
            if (payload?.duplicate) flags.push('DUPLICATE_IGNORED');
            if (payload?.ack_id) {
              flags.push('ACK');
              handleAckReceived(payload.ack_id, devId, payload.value, {
                duplicate: payload.duplicate,
                epoch: payload.epoch,
              });
            } else if (rawStr) {
              setDevices((prev) => {
                const dev = prev[devId];
                if (!dev) return prev;
                return {
                  ...prev,
                  [devId]: {
                    ...dev,
                    confirmedValue: payload?.value ?? dev.confirmedValue,
                    stateTs: payload?.ts || Date.now(),
                    stateEpoch: payload?.epoch ?? epochRef.current,
                    isStale: Boolean(payload?.epoch && payload.epoch < epochRef.current),
                    retainedCleared: false,
                  },
                };
              });
            } else {
              setDevices((prev) => {
                const dev = prev[devId];
                if (!dev) return prev;
                return { ...prev, [devId]: { ...dev, confirmedValue: null, retainedCleared: true, isStale: false } };
              });
            }
            addLog({ dir: 'RX', houseId: hid, topic, qos, retain, flags, isCmd: Boolean(payload?.ack_id), payload: rawStr || '<CLEARED>' });
            return;
          }
          if (kind === 'cmd') {
            flags.push('CMD');
            addLog({ dir: 'RX', houseId: hid, topic, qos, retain, flags, isCmd: true, payload: rawStr });
          }
        }
      }
    });

    const onDrop = (reason) => {
      if (wsClientRef.current !== client) return;
      setBrokerConnected(false);
      try {
        client.removeAllListeners();
        client.on('error', () => {});
        client.end(true);
      } catch {}
      wsClientRef.current = null;
      scheduleLiveReconnect(reason);
    };
    client.on('close', () => onDrop('WebSocket closed'));
    client.on('error', (err) => onDrop(err?.message || 'WS error'));
  }, [dataMode, currentUser, addLog, handleAckReceived, pushToast, recordPacket, scheduleLiveReconnect]);

  useEffect(() => {
    if (dataMode === 'live') {
      connectLiveMqtt();
      const poll = setInterval(async () => {
        if (!authToken) return;
        try {
          const snap = await apiCall('/api/sim/api/state');
          setSimSnapshot(snap);
          if (snap.rules) setRules(snap.rules);
          if (snap.qosPolicy) setQosPolicy(snap.qosPolicy);
          if (currentUser?.role === 'engineer') {
            const b = await apiCall('/api/broker/status').catch(() => null);
            if (b) setBrokerBackendStatus(b);
          }
        } catch {}
      }, 1500);
      return () => {
        clearInterval(poll);
        if (wsClientRef.current) {
          try {
            wsClientRef.current.removeAllListeners();
            wsClientRef.current.on('error', () => {});
            wsClientRef.current.end(true);
          } catch {}
          wsClientRef.current = null;
        }
      };
    } else {
      setBrokerConnected(!brokerDownMockRef.current);
      setNextReconnectAt(null);
      setReconnectAttempt(0);
    }
  }, [dataMode, connectLiveMqtt, authToken, apiCall, currentUser]);

  // =========================================================================
  // COMMAND DISPATCH (Anti-flicker Pending -> ACK / Timeout + Offline Queue)
  // =========================================================================
  const sendCommand = useCallback(
    (deviceId, action, value, existingItem = null) => {
      const dev = devicesRef.current[deviceId];
      if (!dev) return;

      if (!dev.online) {
        pushToast(`${dev.label} đang ngoại tuyến (LWT offline)`, 'error');
        return;
      }

      const msgId = existingItem?.msg_id || `hmi-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
      const baseItem = existingItem || {
        msg_id: msgId,
        deviceId,
        houseId: dev.houseId,
        label: dev.label,
        action,
        value,
        createdAt: Date.now(),
        sentAt: null,
        status: 'QUEUED',
        retries: 0,
        maxRetries: 3,
        rttMs: null,
        note: '',
      };

      // Layer 1: Broker/WS disconnected -> QUEUED / FAILED (never swallow!)
      if (!brokerConnectedRef.current) {
        const activeQueued = commandQueue.filter((q) => q.status === 'QUEUED').length;
        const nextStatus = activeQueued >= 10 && !existingItem ? 'FAILED' : 'QUEUED';
        const qItem = {
          ...baseItem,
          status: nextStatus,
          note: nextStatus === 'FAILED' ? 'Hàng đợi đầy (max 10)' : 'Chờ Broker kết nối lại để gửi',
        };
        setCommandQueue((prev) =>
          existingItem ? prev.map((x) => (x.msg_id === msgId ? qItem : x)) : [qItem, ...prev].slice(0, 25)
        );
        pushToast(
          nextStatus === 'FAILED'
            ? `Hàng đợi đầy — ${dev.label} chuyển sang FAILED`
            : `Đã xếp hàng đợi [QUEUED]: ${dev.label} (${action})`,
          nextStatus === 'FAILED' ? 'error' : 'warning'
        );
        return;
      }

      if (baseItem.retries >= baseItem.maxRetries) {
        const failed = { ...baseItem, status: 'FAILED', note: `Quá ${baseItem.maxRetries} lần thử lại` };
        setCommandQueue((prev) => prev.map((x) => (x.msg_id === msgId ? failed : x)));
        setDevices((prev) => ({ ...prev, [deviceId]: { ...prev[deviceId], pendingCmd: failed } }));
        return;
      }

      const cmdQos = qosRef.current.cmd;
      const topic = `smarthouse/${dev.houseId}/${dev.room}/${dev.device}/cmd`;
      const payload = {
        msg_id: msgId,
        ts: Date.now(),
        action,
        ...(value !== undefined ? { value } : {}),
      };
      const payloadStr = JSON.stringify(payload);

      const pendingItem = {
        ...baseItem,
        sentAt: Date.now(),
        status: 'PENDING',
        retries: baseItem.retries + 1,
        note: `Đang chờ phản hồi ACK (lần ${baseItem.retries + 1}/${baseItem.maxRetries})...`,
      };

      setCommandQueue((prev) =>
        existingItem ? prev.map((x) => (x.msg_id === msgId ? pendingItem : x)) : [pendingItem, ...prev].slice(0, 25)
      );
      setDevices((prev) => ({
        ...prev,
        [deviceId]: { ...prev[deviceId], pendingCmd: pendingItem },
      }));

      // Schedule timeout
      const prevTimer = inFlightTimers.current.get(msgId);
      if (prevTimer) clearTimeout(prevTimer);
      inFlightTimers.current.set(
        msgId,
        setTimeout(() => handleCommandTimeout(msgId, deviceId), ackTimeoutRef.current)
      );

      recordPacket('tx');
      addLog({
        dir: 'TX',
        houseId: dev.houseId,
        topic,
        qos: cmdQos.qos,
        retain: cmdQos.retain,
        flags: cmdQos.retain ? ['CMD', 'RETAIN'] : ['CMD'],
        isCmd: true,
        payload: payloadStr,
      });

      if (dataMode === 'live' && wsClientRef.current) {
        wsClientRef.current.publish(topic, payloadStr, { qos: cmdQos.qos, retain: cmdQos.retain });
      } else {
        // Mock broker + simulator round-trip
        const simulatedRtt = (dev.faults?.delayMs || 0) + 180 + Math.round(Math.random() * 140);
        if (mockDedupCache.current.has(msgId) && Date.now() < mockDedupCache.current.get(msgId)) {
          addLog({
            dir: 'SYS',
            houseId: dev.houseId,
            topic: 'smarthouse/_sys/events',
            qos: 0,
            retain: false,
            flags: ['DUPLICATE_IGNORED'],
            isDuplicate: true,
            payload: `DUPLICATE_IGNORED: msg_id="${msgId}" đã có trong LRU Cache`,
          });
          setDevices((prev) => {
            const d = prev[deviceId];
            if (!d) return prev;
            return { ...prev, [deviceId]: { ...d, stats: { ...d.stats, duplicateIgnored: d.stats.duplicateIgnored + 1 } } };
          });
          setTimeout(() => {
            handleAckReceived(msgId, deviceId, dev.confirmedValue, { duplicate: true });
          }, 120);
          return;
        }
        mockDedupCache.current.set(msgId, Date.now() + 60000);

        if (dev.faults?.dropAck) {
          addLog({
            dir: 'SYS',
            houseId: dev.houseId,
            topic: 'smarthouse/_sys/events',
            qos: 0,
            retain: false,
            flags: ['DROP_ACK'],
            payload: `FAULT dropAck: Đã nuốt gói phản hồi state cho msg_id="${msgId}"`,
          });
          return;
        }

        const nextValue = applyActionToValue(dev.type, dev.confirmedValue, action, value);
        setTimeout(() => {
          if (!brokerConnectedRef.current) return;
          const liveDev = devicesRef.current[deviceId];
          if (!liveDev || !liveDev.online) return;
          const stateTopic = `smarthouse/${dev.houseId}/${dev.room}/${dev.device}/state`;
          const statePayload = { value: nextValue, ack_id: msgId, ts: Date.now(), epoch: epochRef.current };
          recordPacket('rx');
          addLog({
            dir: 'RX',
            houseId: dev.houseId,
            topic: stateTopic,
            qos: qosRef.current.state.qos,
            retain: qosRef.current.state.retain,
            flags: qosRef.current.state.retain ? ['RETAIN', 'ACK'] : ['ACK'],
            isCmd: true,
            payload: JSON.stringify(statePayload),
          });
          handleAckReceived(msgId, deviceId, nextValue, { incrementExec: true, recomputePower: true });
        }, simulatedRtt);
      }
    },
    [addLog, applyActionToValue, commandQueue, dataMode, handleAckReceived, handleCommandTimeout, pushToast, recordPacket]
  );

  const retryCommand = useCallback(
    (msgId) => {
      const item = commandQueue.find((q) => q.msg_id === msgId);
      if (!item) return;
      if (!brokerConnectedRef.current) {
        pushToast('Broker vẫn đang mất kết nối!', 'warning');
        return;
      }
      sendCommand(item.deviceId, item.action, item.value, item);
    },
    [commandQueue, pushToast, sendCommand]
  );

  const flushQueue = useCallback(() => {
    if (!brokerConnectedRef.current) {
      pushToast('Broker đang mất kết nối, chưa thể gửi hàng đợi!', 'warning');
      return;
    }
    const queued = commandQueue.filter((q) => q.status === 'QUEUED').reverse();
    if (queued.length === 0) {
      pushToast('Không có lệnh nào đang chờ trong hàng đợi.', 'info');
      return;
    }
    queued.forEach((item, idx) => {
      setTimeout(() => sendCommand(item.deviceId, item.action, item.value, item), idx * 100);
    });
    pushToast(`Đang gửi lại ${queued.length} lệnh từ hàng đợi...`, 'success');
  }, [commandQueue, pushToast, sendCommand]);

  const clearCompletedQueue = useCallback(() => {
    setCommandQueue((prev) => prev.filter((q) => q.status === 'QUEUED' || q.status === 'PENDING'));
  }, []);

  // =========================================================================
  // FAULT INJECTION ACTIONS (Work in BOTH Mock Mode & Live MQTT Mode!)
  // =========================================================================
  const toggleKillNode = useCallback(
    async (deviceId) => {
      const dev = devicesRef.current[deviceId];
      if (!dev) return;
      const shouldKill = dev.online;
      if (dataMode === 'live' && authToken) {
        try {
          await apiCall(shouldKill ? '/api/sim/api/fault/kill' : '/api/sim/api/fault/revive', 'POST', {
            nodeId: deviceId,
            mode: 'abrupt',
          });
          pushToast(shouldKill ? `Đã Kill ${dev.label} → Broker LWT offline` : `Đã Revive ${dev.label}`, 'warning');
        } catch (e) {
          pushToast(e.message, 'error');
        }
        return;
      }

      setDevices((prev) => ({
        ...prev,
        [deviceId]: {
          ...prev[deviceId],
          online: !shouldKill,
          lwtReason: shouldKill ? 'lwt_ungraceful_disconnect' : null,
          statusTs: Date.now(),
        },
      }));
      const topic = `smarthouse/${dev.houseId}/${dev.room}/${dev.device}/status`;
      addLog({
        dir: 'RX',
        houseId: dev.houseId,
        topic,
        qos: qosRef.current.status.qos,
        retain: true,
        flags: shouldKill ? ['RETAIN', 'LWT'] : ['RETAIN'],
        isLwt: shouldKill,
        payload: JSON.stringify({ status: shouldKill ? 'offline' : 'online', reason: shouldKill ? 'lwt_ungraceful_disconnect' : 'reconnect', ts: Date.now() }),
      });
      pushToast(
        shouldKill ? `⚡ LWT Offline: ${dev.label} (phòng khác vẫn dùng bình thường)` : `🟢 Online lại: ${dev.label}`,
        shouldKill ? 'error' : 'success'
      );
    },
    [addLog, apiCall, authToken, dataMode, pushToast]
  );

  const toggleFlapping = useCallback(
    async (deviceId) => {
      const dev = devicesRef.current[deviceId];
      if (!dev) return;
      const nextFlap = !dev.faults?.flapping;

      if (dataMode === 'live' && authToken) {
        try {
          await apiCall('/api/sim/api/fault/flap', 'POST', { nodeId: deviceId, enabled: nextFlap, intervalMs: 3200 });
          setDevices((prev) => ({
            ...prev,
            [deviceId]: { ...prev[deviceId], faults: { ...prev[deviceId].faults, flapping: nextFlap } },
          }));
          pushToast(`${nextFlap ? 'Bật' : 'Tắt'} Flapping cho ${dev.label}`, 'warning');
        } catch (e) {
          pushToast(e.message, 'error');
        }
        return;
      }

      setDevices((prev) => ({
        ...prev,
        [deviceId]: { ...prev[deviceId], faults: { ...prev[deviceId].faults, flapping: nextFlap } },
      }));

      if (nextFlap) {
        const timer = setInterval(() => {
          setDevices((prev) => {
            const d = prev[deviceId];
            if (!d) return prev;
            const goingOffline = d.online;
            addLog({
              dir: goingOffline ? 'RX' : 'SYS',
              houseId: d.houseId,
              topic: goingOffline ? `smarthouse/${d.houseId}/${d.room}/${d.device}/status` : 'smarthouse/_sys/events',
              qos: 1,
              retain: goingOffline,
              flags: goingOffline ? ['RETAIN', 'LWT'] : ['RESUBSCRIBED'],
              isLwt: goingOffline,
              payload: goingOffline
                ? JSON.stringify({ status: 'offline', reason: 'flapping_drop', ts: Date.now() })
                : `NODE_RESUBSCRIBED: ${deviceId} reconnect with Exponential Backoff + Jitter`,
            });
            return {
              ...prev,
              [deviceId]: {
                ...d,
                online: !goingOffline,
                stats: !goingOffline ? { ...d.stats, resubscribes: d.stats.resubscribes + 1 } : d.stats,
              },
            };
          });
        }, 2200);
        flapTimersRef.current.set(deviceId, timer);
        pushToast(`📶 Bật Flapping: ${dev.label} (Backoff + Resubscribe)`, 'warning');
      } else {
        const t = flapTimersRef.current.get(deviceId);
        if (t) clearInterval(t);
        flapTimersRef.current.delete(deviceId);
        setDevices((prev) => ({ ...prev, [deviceId]: { ...prev[deviceId], online: true } }));
        pushToast(`Đã dừng Flapping: ${dev.label}`, 'success');
      }
    },
    [addLog, apiCall, authToken, dataMode, pushToast]
  );

  const setNodeFaultConfig = useCallback(
    async (deviceId, patch) => {
      const dev = devicesRef.current[deviceId];
      if (!dev) return;
      if (dataMode === 'live' && authToken) {
        try {
          await apiCall('/api/sim/api/fault/delay', 'POST', { nodeId: deviceId, ...patch });
        } catch (e) {
          pushToast(e.message, 'error');
          return;
        }
      }
      setDevices((prev) => ({
        ...prev,
        [deviceId]: {
          ...prev[deviceId],
          faults: { ...prev[deviceId].faults, ...patch },
        },
      }));
      pushToast(`Cập nhật lỗi ${dev.label}: ${JSON.stringify(patch)}`, 'info');
    },
    [apiCall, authToken, dataMode, pushToast]
  );

  const injectDuplicate = useCallback(
    async (deviceId) => {
      const dev = devicesRef.current[deviceId];
      if (!dev) return;
      if (dataMode === 'live' && authToken) {
        try {
          const res = await apiCall('/api/sim/api/fault/duplicate', 'POST', {
            nodeId: deviceId,
            action: 'TOGGLE',
            count: 3,
          });
          pushToast(`Đã bắn 3 gói trùng msg_id=${res.msgId}`, 'info');
        } catch (e) {
          pushToast(e.message, 'error');
        }
        return;
      }

      const dupId = `dup-${Date.now()}-${Math.random().toString(16).slice(2, 5)}`;
      sendCommand(deviceId, 'TOGGLE', undefined, {
        msg_id: dupId,
        deviceId,
        houseId: dev.houseId,
        label: dev.label,
        action: 'TOGGLE',
        createdAt: Date.now(),
        sentAt: null,
        status: 'QUEUED',
        retries: 0,
        maxRetries: 3,
      });
      setTimeout(() => sendCommand(deviceId, 'TOGGLE', undefined, {
        msg_id: dupId, deviceId, houseId: dev.houseId, label: dev.label, action: 'TOGGLE', createdAt: Date.now(), retries: 0, maxRetries: 3,
      }), 220);
      setTimeout(() => sendCommand(deviceId, 'TOGGLE', undefined, {
        msg_id: dupId, deviceId, houseId: dev.houseId, label: dev.label, action: 'TOGGLE', createdAt: Date.now(), retries: 0, maxRetries: 3,
      }), 440);
      pushToast(`🔁 Gửi 3 gói trùng msg_id=${dupId} (LRU sẽ chặn 2 gói lặp)`, 'warning');
    },
    [apiCall, authToken, dataMode, pushToast, sendCommand]
  );

  const triggerBrokerDisconnect = useCallback(
    async (holdMs = 7000) => {
      brokerHoldUntilRef.current = Date.now() + holdMs;
      if (dataMode === 'live') {
        if (brokerBackendStatus.controllable && authToken) {
          try {
            await apiCall('/api/broker/restart', 'POST', { downMs: holdMs });
            pushToast(`Broker Restart (down ${holdMs / 1000}s) — Kiểm tra Banner Lớp 1!`, 'error');
            return;
          } catch {}
        }
        if (wsClientRef.current) {
          try {
            wsClientRef.current.removeAllListeners();
            wsClientRef.current.on('error', () => {});
            wsClientRef.current.end(true);
          } catch {}
          wsClientRef.current = null;
        }
        setBrokerConnected(false);
        scheduleLiveReconnect('Simulated Broker Down');
        return;
      }

      // Mock Mode Broker Disconnect with Exponential Backoff Countdown
      brokerDownMockRef.current = true;
      setBrokerConnected(false);
      const step = computeBackoff(1);
      const target = Date.now() + Math.max(holdMs, step.delayMs);
      setReconnectAttempt(1);
      setNextReconnectAt(target);
      addLog({
        dir: 'SYS',
        houseId: 'all',
        topic: 'hmi/ws/reconnect',
        qos: 0,
        retain: false,
        flags: ['BACKOFF'],
        payload: `BROKER_DOWN: Đang đếm ngược ${(Math.max(holdMs, step.delayMs) / 1000).toFixed(1)}s (Exponential Backoff + Jitter)`,
      });
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = setTimeout(() => {
        reconnectTimerRef.current = null;
        brokerDownMockRef.current = false;
        setBrokerConnected(true);
        setReconnectAttempt(0);
        setNextReconnectAt(null);
        addLog({
          dir: 'SYS',
          houseId: 'all',
          topic: 'smarthouse/#',
          qos: 1,
          retain: false,
          flags: ['RESUBSCRIBED'],
          payload: 'HMI reconnected & resubscribed to all topics',
        });
        pushToast('🟢 Broker đã online trở lại & Resubscribe thành công!', 'success');
      }, Math.max(holdMs, step.delayMs));
      pushToast(`🔌 Đã ngắt kết nối Broker trong ${(holdMs / 1000).toFixed(0)}s (Lớp 1)!`, 'error');
    },
    [addLog, apiCall, authToken, brokerBackendStatus.controllable, dataMode, pushToast, scheduleLiveReconnect]
  );

  const reconnectBrokerNow = useCallback(() => {
    brokerHoldUntilRef.current = 0;
    brokerDownMockRef.current = false;
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (dataMode === 'live') {
      setReconnectAttempt(0);
      connectLiveMqtt();
    } else {
      setBrokerConnected(true);
      setReconnectAttempt(0);
      setNextReconnectAt(null);
      addLog({
        dir: 'SYS',
        houseId: 'all',
        topic: 'smarthouse/#',
        qos: 1,
        retain: false,
        flags: ['RESUBSCRIBED'],
        payload: 'Manual reconnect succeeded — resubscribed smarthouse/#',
      });
      pushToast('Đã kết nối lại Broker!', 'success');
    }
  }, [addLog, connectLiveMqtt, dataMode, pushToast]);

  const injectStaleRetained = useCallback(
    async (deviceId) => {
      if (dataMode === 'live' && authToken) {
        try {
          await apiCall('/api/sim/api/fault/inject-stale', 'POST', { nodeId: deviceId });
          pushToast(`Đã tiêm stale retained vào ${deviceId}`, 'warning');
        } catch (e) {
          pushToast(e.message, 'error');
        }
        return;
      }
      setDevices((prev) => {
        const d = prev[deviceId];
        if (!d) return prev;
        return { ...prev, [deviceId]: { ...d, isStale: true, stateEpoch: Math.max(0, epochRef.current - 1) } };
      });
      pushToast(`🧪 Đã gắn cờ STALE retained (Epoch cũ) trên ${deviceId}`, 'warning');
    },
    [apiCall, authToken, dataMode, pushToast]
  );

  const clearStaleRetained = useCallback(
    async (deviceId) => {
      if (dataMode === 'live' && authToken) {
        try {
          const res = await apiCall('/api/sim/api/fault/clear-retained', 'POST', {
            nodeId: deviceId || undefined,
            houseId: selectedHouseId,
            bumpEpoch: true,
          });
          pushToast(`Đã xóa ${res.clearedTopics.length} retained topic cũ!`, 'success');
        } catch (e) {
          pushToast(e.message, 'error');
        }
        return;
      }
      const nextEpoch = currentEpoch + 1;
      setCurrentEpoch(nextEpoch);
      setDevices((prev) => {
        const out = { ...prev };
        for (const [id, d] of Object.entries(out)) {
          if (!deviceId || id === deviceId) {
            out[id] = { ...d, isStale: false, stateEpoch: nextEpoch, retainedCleared: !d.online };
          }
        }
        return out;
      });
      addLog({
        dir: 'TX',
        houseId: selectedHouseId,
        topic: deviceId ? `smarthouse/${deviceId}/state` : `smarthouse/${selectedHouseId}/#`,
        qos: 1,
        retain: true,
        flags: ['RETAIN', 'CLEARED'],
        payload: `<EMPTY — RETAINED CLEARED> · Epoch=${nextEpoch}`,
      });
      pushToast(`🧹 Đã xóa stale retained & nâng Epoch → ${nextEpoch}`, 'success');
    },
    [addLog, apiCall, authToken, currentEpoch, dataMode, pushToast, selectedHouseId]
  );

  const updateSensorOverride = useCallback(
    async (sensorId, value, clear = false) => {
      if (dataMode === 'live' && authToken) {
        try {
          await apiCall('/api/sim/api/sensor/override', 'POST', { sensorId, value, clear });
        } catch (e) {
          pushToast(e.message, 'error');
        }
        return;
      }
      setSensors((prev) => {
        const cur = prev[sensorId];
        if (!cur) return prev;
        const next = {
          ...prev,
          [sensorId]: {
            ...cur,
            value: clear ? cur.value : value,
            manualOverride: !clear,
            ts: Date.now(),
            seq: cur.seq + 1,
          },
        };
        if (!clear) evaluateRulesMock(next);
        return next;
      });
    },
    [apiCall, authToken, dataMode, evaluateRulesMock, pushToast]
  );

  const updateRule = useCallback(
    async (ruleId, patch) => {
      if (dataMode === 'live' && authToken) {
        try {
          await apiCall('/api/sim/api/rules/update', 'POST', { ruleId, ...patch });
        } catch (e) {
          pushToast(e.message, 'error');
          return;
        }
      }
      setRules((prev) => prev.map((r) => (r.id === ruleId ? { ...r, ...patch } : r)));
      pushToast('Đã cập nhật luật tự động hóa!', 'success');
    },
    [apiCall, authToken, dataMode, pushToast]
  );

  const updateQos = useCallback(
    async (patch) => {
      if (dataMode === 'live' && authToken) {
        try {
          const res = await apiCall('/api/sim/api/config/qos', 'POST', patch);
          setQosPolicy(res.qosPolicy);
          setKeepaliveSec(res.keepaliveSec);
          setSensorIntervalMs(res.sensorIntervalMs);
          pushToast('Đã áp dụng cấu hình QoS trực tiếp cho cả 2 nhà!', 'success');
          return;
        } catch (e) {
          pushToast(e.message, 'error');
          return;
        }
      }
      setQosPolicy((prev) => ({
        cmd: patch.cmd || prev.cmd,
        state: patch.state || prev.state,
        sensor: patch.sensor || prev.sensor,
        status: patch.status || prev.status,
      }));
      if (patch.keepaliveSec) setKeepaliveSec(patch.keepaliveSec);
      if (patch.sensorIntervalMs) setSensorIntervalMs(patch.sensorIntervalMs);
      pushToast('Đã cập nhật QoS Policy (Mock Mode)', 'success');
    },
    [apiCall, authToken, dataMode, pushToast]
  );

  const rttSummary = useMemo(() => {
    if (rttSamples.length === 0) return { last: 0, avg: 0, max: 0 };
    const last = rttSamples[rttSamples.length - 1];
    const avg = Math.round(rttSamples.reduce((a, b) => a + b, 0) / rttSamples.length);
    const max = Math.max(...rttSamples);
    return { last, avg, max };
  }, [rttSamples]);

  const houseDevices = useMemo(
    () =>
      DEVICE_TEMPLATES.map((tpl) => devices[`${selectedHouseId}/${tpl.key}`]).filter(Boolean),
    [devices, selectedHouseId]
  );

  const houseSensors = useMemo(
    () =>
      SENSOR_TEMPLATES.map((st) => sensors[`${selectedHouseId}/${st.key}`]).filter(Boolean),
    [sensors, selectedHouseId]
  );

  const houseRules = useMemo(
    () => rules.filter((r) => r.houseId === selectedHouseId),
    [rules, selectedHouseId]
  );

  const activeHouse = useMemo(
    () => houses.find((h) => h.id === selectedHouseId) || HOUSES[0],
    [houses, selectedHouseId]
  );

  const value = {
    darkMode,
    setDarkMode,
    dataMode,
    setDataMode,
    currentUser,
    authToken,
    demoAccounts,
    authScreenOpen,
    setAuthScreenOpen,
    login,
    logout,
    houses,
    selectedHouseId,
    setSelectedHouseId,
    activeHouse,
    activeNav,
    setActiveNav,
    activeRoom,
    setActiveRoom,
    inspectorOpen,
    setInspectorOpen,
    sidebarCollapsed,
    setSidebarCollapsed,
    brokerConnected,
    reconnectAttempt,
    reconnectCountdownSec,
    ackTimeoutMs,
    setAckTimeoutMs,
    currentEpoch,
    devices,
    houseDevices,
    sensors,
    houseSensors,
    houseRules,
    qosPolicy,
    keepaliveSec,
    sensorIntervalMs,
    commandQueue,
    rttSamples,
    rttSummary,
    pktStats,
    inspectorLogs,
    setInspectorLogs,
    inspectorPaused,
    setInspectorPaused,
    toasts,
    simSnapshot,
    brokerBackendStatus,
    sendCommand,
    retryCommand,
    flushQueue,
    clearCompletedQueue,
    toggleKillNode,
    toggleFlapping,
    setNodeFaultConfig,
    injectDuplicate,
    triggerBrokerDisconnect,
    reconnectBrokerNow,
    injectStaleRetained,
    clearStaleRetained,
    updateSensorOverride,
    updateRule,
    updateQos,
    pushToast,
  };

  return <SmartHouseContext.Provider value={value}>{children}</SmartHouseContext.Provider>;
}

function devHouse(deviceId) {
  return String(deviceId || '').split('/')[0] || 'house1';
}

export function useSmartHouse() {
  const ctx = useContext(SmartHouseContext);
  if (!ctx) throw new Error('useSmartHouse must be used inside SmartHouseProvider');
  return ctx;
}
