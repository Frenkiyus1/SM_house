import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Network,
  Server,
  Smartphone,
  Cpu,
  Wifi,
  WifiOff,
  Zap,
  ZapOff,
  Copy,
  Send,
  Database,
  ShieldCheck,
  Radio,
  ArrowRight,
  Pause,
  Play,
  Activity,
} from 'lucide-react';
import { useSmartHouse } from '../context/SmartHouseContext';

// Coordinates inside SVG viewBox 0 0 1120 490
const BROKER_POS = { x: 560, y: 245 };

const HMI_CLIENTS = [
  { id: 'hmi-house1', label: 'App Khách · Nhà 1', sub: 'sub: smarthouse/house1/#', houseId: 'house1', x: 145, y: 125, color: '#00B86B' },
  { id: 'hmi-house2', label: 'App Khách · Nhà 2', sub: 'sub: smarthouse/house2/#', houseId: 'house2', x: 145, y: 255, color: '#A855F7' },
  { id: 'hmi-engineer', label: 'HMI Kỹ sư (kysu)', sub: 'sub: smarthouse/# (2 nhà)', houseId: 'all', x: 145, y: 385, color: '#38BDF8' },
];

const NODE_SLOTS = [
  // House 1 (top right group)
  { key: 'livingroom/light', houseId: 'house1', short: 'Đèn PK', x: 965, y: 74 },
  { key: 'livingroom/fan', houseId: 'house1', short: 'Quạt PK', x: 965, y: 122 },
  { key: 'livingroom/curtain', houseId: 'house1', short: 'Rèm cửa', x: 965, y: 170 },
  { key: 'entrance/doorlock', houseId: 'house1', short: 'Khóa cửa', x: 965, y: 218 },
  // House 2 (bottom right group)
  { key: 'livingroom/light', houseId: 'house2', short: 'Đèn PK', x: 965, y: 298 },
  { key: 'bedroom/ac', houseId: 'house2', short: 'Điều hòa', x: 965, y: 346 },
  { key: 'kitchen/light', houseId: 'house2', short: 'Đèn bếp', x: 965, y: 394 },
  { key: 'hallway/light', houseId: 'house2', short: 'Đèn HL', x: 965, y: 442 },
];

function bezierPath(x1, y1, x2, y2) {
  const cx1 = x1 + (x2 - x1) * 0.45;
  const cx2 = x1 + (x2 - x1) * 0.55;
  return `M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`;
}

function pointOnBezier(x1, y1, x2, y2, t) {
  const cx1 = x1 + (x2 - x1) * 0.45;
  const cx2 = x1 + (x2 - x1) * 0.55;
  const mt = 1 - t;
  const x = mt * mt * mt * x1 + 3 * mt * mt * t * cx1 + 3 * mt * t * t * cx2 + t * t * t * x2;
  const y = mt * mt * mt * y1 + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y2;
  return { x, y };
}

function findNodeSlot(houseId, topic) {
  const exact = NODE_SLOTS.find((s) => s.houseId === houseId && topic.includes(`/${s.key}`));
  if (exact) return exact;
  return NODE_SLOTS.find((s) => s.houseId === houseId) || NODE_SLOTS[0];
}

function classifyPacket(row) {
  const topic = String(row.topic || '');
  const flags = row.flags || [];
  if (flags.includes('LWT') || row.isLwt) {
    return { kind: 'LWT', color: '#EF4444', short: 'LWT offline' };
  }
  if (flags.includes('DUPLICATE_IGNORED') || row.isDuplicate) {
    return { kind: 'DUP', color: '#EC4899', short: 'DUP IGNORED' };
  }
  if (topic.endsWith('/cmd') || flags.includes('CMD')) {
    return { kind: 'CMD', color: '#38BDF8', short: `cmd QoS${row.qos}` };
  }
  if (topic.endsWith('/state') || flags.includes('ACK')) {
    return { kind: 'ACK', color: '#00B86B', short: `state ACK` };
  }
  if (topic.includes('/sensors/')) {
    return { kind: 'SENSOR', color: '#F59E0B', short: `sensor QoS${row.qos}` };
  }
  if (flags.includes('RESUBSCRIBED')) {
    return { kind: 'SUB', color: '#A78BFA', short: 'RESUB' };
  }
  return { kind: 'SYS', color: '#94A3B8', short: 'MQTT' };
}

export default function NetworkObserver() {
  const {
    devices,
    sensors,
    brokerConnected,
    qosPolicy,
    keepaliveSec,
    rttSummary,
    pktStats,
    inspectorLogs,
    currentEpoch,
    sendCommand,
    toggleKillNode,
    injectDuplicate,
    triggerBrokerDisconnect,
    reconnectBrokerNow,
    updateSensorOverride,
    selectedHouseId,
    setSelectedHouseId,
  } = useSmartHouse();

  const [packets, setPackets] = useState([]);
  const [animPaused, setAnimPaused] = useState(false);
  const [selectedLinkNote, setSelectedLinkNote] = useState(
    'Quan sát trực tiếp: mỗi gói tin đi qua Broker ở giữa — Publisher KHÔNG bao giờ gửi thẳng tới Subscriber.'
  );
  const [wireTrace, setWireTrace] = useState([]);
  const seenLogIdsRef = useRef(new Set());
  const animPausedRef = useRef(animPaused);
  animPausedRef.current = animPaused;

  // Spawn animated packet dots whenever new MQTT logs arrive
  useEffect(() => {
    if (!inspectorLogs || inspectorLogs.length === 0) return;
    const newest = inspectorLogs.slice(0, 6).reverse();

    const newPackets = [];
    const newTrace = [];

    for (const row of newest) {
      if (seenLogIdsRef.current.has(row.id)) continue;
      seenLogIdsRef.current.add(row.id);
      if (seenLogIdsRef.current.size > 400) {
        const first = seenLogIdsRef.current.values().next().value;
        seenLogIdsRef.current.delete(first);
      }

      if (animPausedRef.current) continue;
      const meta = classifyPacket(row);
      const hid = row.houseId === 'house2' ? 'house2' : 'house1';
      const nodeSlot = findNodeSlot(hid, row.topic);
      const hmiClient = HMI_CLIENTS.find((c) => c.houseId === hid) || HMI_CLIENTS[0];
      const engClient = HMI_CLIENTS[2];
      const startedAt = performance.now();

      if (meta.kind === 'CMD') {
        // Leg 1: HMI -> Broker
        newPackets.push({
          id: `${row.id}-a`,
          from: { x: hmiClient.x + 86, y: hmiClient.y },
          to: { x: BROKER_POS.x - 68, y: BROKER_POS.y },
          color: meta.color,
          label: meta.short,
          startedAt,
          duration: 750,
        });
        // Leg 2: Broker -> Target Node (delayed to show hop-by-hop!)
        newPackets.push({
          id: `${row.id}-b`,
          from: { x: BROKER_POS.x + 68, y: BROKER_POS.y },
          to: { x: nodeSlot.x - 86, y: nodeSlot.y },
          color: meta.color,
          label: meta.short,
          startedAt: startedAt + 680,
          duration: 800,
        });
        newTrace.push({
          id: row.id,
          time: row.timeStr,
          hop: `${hmiClient.label} → Broker → ${hid}/${nodeSlot.key}`,
          topic: row.topic,
          qos: row.qos,
          retain: row.retain,
          meta,
          payload: row.payload,
        });
      } else if (meta.kind === 'ACK' || meta.kind === 'SENSOR') {
        // Leg 1: Node -> Broker
        newPackets.push({
          id: `${row.id}-a`,
          from: { x: nodeSlot.x - 86, y: nodeSlot.y },
          to: { x: BROKER_POS.x + 68, y: BROKER_POS.y },
          color: meta.color,
          label: meta.short,
          startedAt,
          duration: 700,
        });
        // Leg 2: Broker -> ONLY matching House HMI + Engineer (visualizes Topic Isolation!)
        newPackets.push({
          id: `${row.id}-b`,
          from: { x: BROKER_POS.x - 68, y: BROKER_POS.y },
          to: { x: hmiClient.x + 86, y: hmiClient.y },
          color: meta.color,
          label: meta.short,
          startedAt: startedAt + 620,
          duration: 720,
        });
        newPackets.push({
          id: `${row.id}-c`,
          from: { x: BROKER_POS.x - 68, y: BROKER_POS.y },
          to: { x: engClient.x + 86, y: engClient.y },
          color: meta.color,
          label: '',
          startedAt: startedAt + 620,
          duration: 720,
        });
        newTrace.push({
          id: row.id,
          time: row.timeStr,
          hop: `${hid}/${nodeSlot.key} → Broker → [${hid} + Kỹ sư]`,
          topic: row.topic,
          qos: row.qos,
          retain: row.retain,
          meta,
          payload: row.payload,
        });
      } else if (meta.kind === 'LWT') {
        // Broker autonomously fires LWT offline to subscribed HMIs (node didn't send DISCONNECT!)
        newPackets.push({
          id: `${row.id}-lwt1`,
          from: { x: BROKER_POS.x - 68, y: BROKER_POS.y },
          to: { x: hmiClient.x + 86, y: hmiClient.y },
          color: '#EF4444',
          label: 'LWT offline',
          startedAt,
          duration: 950,
        });
        newPackets.push({
          id: `${row.id}-lwt2`,
          from: { x: BROKER_POS.x - 68, y: BROKER_POS.y },
          to: { x: engClient.x + 86, y: engClient.y },
          color: '#EF4444',
          label: 'LWT',
          startedAt,
          duration: 950,
        });
        newTrace.push({
          id: row.id,
          time: row.timeStr,
          hop: `Broker (tự phát LWT) → [${hid} + Kỹ sư]`,
          topic: row.topic,
          qos: row.qos,
          retain: row.retain,
          meta,
          payload: row.payload,
        });
      } else if (meta.kind === 'DUP') {
        // Bounce back animation at node showing LRU cache drop
        newPackets.push({
          id: `${row.id}-dup`,
          from: { x: nodeSlot.x - 86, y: nodeSlot.y },
          to: { x: BROKER_POS.x + 68, y: BROKER_POS.y },
          color: '#EC4899',
          label: 'DUP IGNORED',
          startedAt,
          duration: 900,
        });
        newTrace.push({
          id: row.id,
          time: row.timeStr,
          hop: `${hid}/${nodeSlot.key} [LRU chặn gói lặp]`,
          topic: row.topic,
          qos: row.qos,
          retain: false,
          meta,
          payload: row.payload,
        });
      }
    }

    if (newPackets.length > 0) {
      setPackets((prev) => [...prev.slice(-26), ...newPackets]);
    }
    if (newTrace.length > 0) {
      setWireTrace((prev) => [...newTrace.reverse(), ...prev].slice(0, 14));
    }
  }, [inspectorLogs]);

  // Smooth RAF animation tick for moving packet dots
  const [frameNow, setFrameNow] = useState(performance.now());
  useEffect(() => {
    let rafId;
    const tick = (t) => {
      setFrameNow(t);
      setPackets((prev) => {
        if (prev.length === 0) return prev;
        const alive = prev.filter((p) => t < p.startedAt + p.duration + 80);
        return alive.length === prev.length ? prev : alive;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Build live Retained Store snapshot from devices + sensors
  const retainedEntries = useMemo(() => {
    const entries = [];
    for (const hid of ['house1', 'house2']) {
      for (const devKey of ['livingroom/light', 'livingroom/fan', 'entrance/doorlock', 'bedroom/ac']) {
        const d = devices[`${hid}/${devKey}`];
        if (!d || d.retainedCleared) continue;
        entries.push({
          topic: `smarthouse/${hid}/${devKey}/status`,
          qos: qosPolicy.status.qos,
          value: d.online ? '{"status":"online"}' : '{"status":"offline","reason":"lwt"}',
          tone: d.online ? 'emerald' : 'red',
        });
        if (qosPolicy.state.retain) {
          entries.push({
            topic: `smarthouse/${hid}/${devKey}/state`,
            qos: qosPolicy.state.qos,
            value: JSON.stringify({ state: d.confirmedValue?.state, epoch: d.stateEpoch }),
            tone: d.isStale ? 'violet' : 'sky',
          });
        }
      }
      if (qosPolicy.sensor.retain) {
        const sTemp = sensors[`${hid}/livingroom/temp`];
        if (sTemp) {
          entries.push({
            topic: `smarthouse/${hid}/livingroom/sensors/temp`,
            qos: qosPolicy.sensor.qos,
            value: JSON.stringify({ value: sTemp.value, seq: sTemp.seq }),
            tone: 'amber',
          });
        }
      }
    }
    return entries.slice(0, 14);
  }, [devices, sensors, qosPolicy]);

  const onlineNodeCount = Object.values(devices).filter((d) => d.online).length;
  const totalNodeCount = Object.values(devices).length;

  // Quick 3rd-person demo trigger buttons
  const demoTargetId = `${selectedHouseId}/livingroom/light`;
  const demoTarget = devices[demoTargetId];

  return (
    <div className="space-y-5">
      {/* HEADER + ONE-CLICK OBSERVER DEMO CONTROLS */}
      <div className="lumi-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Network className="h-5 w-5 text-lumi-emerald" />
              Góc nhìn thứ 3 — Toàn cảnh mạng MQTT thời gian thực
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {selectedLinkNote}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedHouseId}
              onChange={(e) => setSelectedHouseId(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#0B1117] px-3 py-1.5 text-xs font-bold outline-none"
            >
              <option value="house1">Tác động: Nhà 1</option>
              <option value="house2">Tác động: Nhà 2</option>
            </select>
            <button
              onClick={() => setAnimPaused(!animPaused)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                animPaused
                  ? 'bg-amber-500/20 border-amber-400/40 text-amber-300'
                  : 'bg-slate-100 dark:bg-white/[0.06] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
              }`}
            >
              {animPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              {animPaused ? 'Chạy luồng' : 'Dừng hình'}
            </button>
          </div>
        </div>

        {/* Interactive Demo Triggers */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.07]">
          <span className="text-[11px] font-bold text-slate-400 mr-1">Thử trực tiếp đường truyền:</span>
          <button
            onClick={() => {
              sendCommand(demoTargetId, 'TOGGLE');
              setSelectedLinkNote(
                `Luồng lệnh: App → PUBLISH smarthouse/${demoTargetId}/cmd (QoS ${qosPolicy.cmd.qos}, retain=false) → Broker → Node → state ACK.`
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 px-3 py-1.5 text-xs font-bold text-sky-400 transition"
          >
            <Send className="h-3.5 w-3.5" />
            Bắn lệnh cmd → ACK
          </button>

          <button
            onClick={() => {
              if (demoTarget) toggleKillNode(demoTargetId);
              setSelectedLinkNote(
                demoTarget?.online
                  ? `Đã cắt đột ngột TCP của ${demoTargetId} (không gửi DISCONNECT) → Broker TỰ PHÁT bản tin LWT "offline" tới subscriber!`
                  : `Đã nối lại TCP cho ${demoTargetId} → Node gửi online & resubscribe!`
              );
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
              demoTarget?.online
                ? 'bg-red-500/15 hover:bg-red-500/25 border-red-400/40 text-red-400'
                : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/40 text-emerald-400'
            }`}
          >
            {demoTarget?.online ? <ZapOff className="h-3.5 w-3.5" /> : <Zap className="h-3.5 w-3.5" />}
            {demoTarget?.online ? 'Cắt TCP Node (LWT)' : 'Hồi sinh Node'}
          </button>

          <button
            onClick={() => {
              injectDuplicate(demoTargetId);
              setSelectedLinkNote(
                `Bắn 3 gói trùng msg_id tới ${demoTargetId} → Node kiểm tra LRU Cache + TTL, chỉ thực thi 1 lần & trả DUPLICATE_IGNORED.`
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-pink-500/15 hover:bg-pink-500/25 border border-pink-400/40 px-3 py-1.5 text-xs font-bold text-pink-300 transition"
          >
            <Copy className="h-3.5 w-3.5" />
            Bắn 3 gói trùng (LRU)
          </button>

          <button
            onClick={() => {
              updateSensorOverride(`${selectedHouseId}/livingroom/lux`, Math.round(100 + Math.random() * 350));
              setSelectedLinkNote(
                `Gói cảm biến QoS ${qosPolicy.sensor.qos} đi từ Node → Broker → CHỈ định tuyến tới HMI của đúng nhà + Kỹ sư (cô lập Topic).`
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 px-3 py-1.5 text-xs font-bold text-amber-400 transition"
          >
            <Radio className="h-3.5 w-3.5" />
            Phát gói cảm biến (QoS {qosPolicy.sensor.qos})
          </button>

          <button
            onClick={() => {
              if (brokerConnected) {
                triggerBrokerDisconnect(6000);
                setSelectedLinkNote(
                  'Ngắt MQTT Broker ở giữa → Mọi kết nối WebSocket (:9001) và TCP (:1883) cùng đứt, chứng minh vai trò trung tâm định tuyến của Broker!'
                );
              } else {
                reconnectBrokerNow();
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
              brokerConnected
                ? 'bg-orange-500/15 hover:bg-orange-500/25 border-orange-400/40 text-orange-400'
                : 'bg-lumi-emerald text-white border-emerald-400'
            }`}
          >
            {brokerConnected ? <WifiOff className="h-3.5 w-3.5" /> : <Wifi className="h-3.5 w-3.5" />}
            {brokerConnected ? 'Đánh sập Broker (6s)' : 'Bật lại Broker'}
          </button>
        </div>
      </div>

      {/* MAIN 3RD-PERSON SVG NETWORK TOPOLOGY STAGE */}
      <div className="lumi-card overflow-hidden bg-[#070C12] !border-white/[0.08]">
        {/* Stage Legend Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-b border-white/[0.06] bg-[#0D141E] text-[11px]">
          <div className="flex flex-wrap items-center gap-4 text-slate-300">
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-sky-400" /> cmd (QoS {qosPolicy.cmd.qos})</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-lumi-emerald" /> state ACK (QoS {qosPolicy.state.qos})</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-amber-400" /> sensors (QoS {qosPolicy.sensor.qos})</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-red-500" /> LWT offline</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-pink-500" /> DUP IGNORED</span>
          </div>
          <div className="font-mono text-slate-400">
            Topic Isolation: <span className="text-emerald-400">house1/# ↮ house2/#</span>
          </div>
        </div>

        <div className="p-2 sm:p-4 overflow-x-auto">
          <svg viewBox="0 0 1120 490" className="w-full min-w-[780px] h-auto block select-none">
            <defs>
              <radialGradient id="brokerGlowOk" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#00B86B" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#00B86B" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="brokerGlowDown" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#EF4444" stopOpacity="0.38" />
                <stop offset="100%" stopColor="#EF4444" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Zone Backgrounds */}
            <rect x="18" y="24" width="256" height="442" rx="18" fill="#0E1520" stroke="rgba(255,255,255,0.06)" />
            <text x="146" y="50" textAnchor="middle" fill="#64748b" fontSize="11" fontWeight="700" letterSpacing="1.2">
              HMI CLIENTS (WEBSOCKET :9001)
            </text>

            <rect x="405" y="24" width="310" height="442" rx="18" fill="#0D141F" stroke="rgba(255,255,255,0.06)" />
            <text x="560" y="50" textAnchor="middle" fill="#64748b" fontSize="11" fontWeight="700" letterSpacing="1.2">
              MQTT BROKER (TRUNG TÂM ĐỊNH TUYẾN)
            </text>

            {/* House 1 Group */}
            <rect x="838" y="24" width="262" height="222" rx="18" fill="#0D1620" stroke="rgba(0,184,107,0.28)" strokeDasharray="5 4" />
            <text x="969" y="46" textAnchor="middle" fill="#10B981" fontSize="11" fontWeight="700" letterSpacing="1">
              NHÀ 1 · TCP :1883 (house1/*)
            </text>

            {/* House 2 Group */}
            <rect x="838" y="260" width="262" height="206" rx="18" fill="#121223" stroke="rgba(168,85,247,0.3)" strokeDasharray="5 4" />
            <text x="969" y="280" textAnchor="middle" fill="#C084FC" fontSize="11" fontWeight="700" letterSpacing="1">
              NHÀ 2 · TCP :1883 (house2/*)
            </text>

            {/* LINKS: HMI CLIENTS <-> BROKER */}
            {HMI_CLIENTS.map((c) => {
              const d = bezierPath(c.x + 86, c.y, BROKER_POS.x - 68, BROKER_POS.y);
              return (
                <path
                  key={`link-${c.id}`}
                  d={d}
                  fill="none"
                  stroke={brokerConnected ? c.color : '#EF4444'}
                  strokeOpacity={brokerConnected ? 0.35 : 0.6}
                  strokeWidth="2.2"
                  strokeDasharray={brokerConnected ? undefined : '6 6'}
                />
              );
            })}

            {/* LINKS: BROKER <-> DEVICE NODES */}
            {NODE_SLOTS.map((slot) => {
              const dev = devices[`${slot.houseId}/${slot.key}`];
              const isOnline = brokerConnected && dev?.online;
              const isFlapping = dev?.faults?.flapping;
              const d = bezierPath(BROKER_POS.x + 68, BROKER_POS.y, slot.x - 86, slot.y);
              const strokeColor = !isOnline
                ? '#EF4444'
                : isFlapping
                ? '#FB923C'
                : slot.houseId === 'house1'
                ? '#00B86B'
                : '#A855F7';
              return (
                <path
                  key={`link-${slot.houseId}-${slot.key}`}
                  d={d}
                  fill="none"
                  stroke={strokeColor}
                  strokeOpacity={isOnline ? 0.36 : 0.65}
                  strokeWidth={isOnline ? '2' : '2.2'}
                  strokeDasharray={isOnline && !isFlapping ? undefined : '5 5'}
                />
              );
            })}

            {/* LEFT NODES: HMI CLIENTS */}
            {HMI_CLIENTS.map((c) => (
              <g key={c.id} transform={`translate(${c.x}, ${c.y})`}>
                <rect
                  x="-96"
                  y="-30"
                  width="182"
                  height="60"
                  rx="14"
                  fill="#1A222D"
                  stroke={brokerConnected ? c.color : '#EF4444'}
                  strokeOpacity={brokerConnected ? 0.55 : 0.8}
                  strokeWidth="1.8"
                />
                <circle cx="-74" cy="-6" r="5" fill={brokerConnected ? c.color : '#EF4444'} />
                <text x="-60" y="-2" fill="#f8fafc" fontSize="12" fontWeight="700">
                  {c.label}
                </text>
                <text x="-76" y="16" fill="#94a3b8" fontSize="9.5" fontFamily="monospace">
                  {c.sub}
                </text>
              </g>
            ))}

            {/* CENTER HUB: MQTT BROKER */}
            <g transform={`translate(${BROKER_POS.x}, ${BROKER_POS.y})`}>
              <circle
                cx="0"
                cy="0"
                r="128"
                fill={brokerConnected ? 'url(#brokerGlowOk)' : 'url(#brokerGlowDown)'}
              />
              <rect
                x="-76"
                y="-86"
                width="152"
                height="172"
                rx="22"
                fill="#16202E"
                stroke={brokerConnected ? '#00B86B' : '#EF4444'}
                strokeWidth="2.6"
              />
              <circle cx="0" cy="-54" r="18" fill={brokerConnected ? 'rgba(0,184,107,0.18)' : 'rgba(239,68,68,0.2)'} />
              <text x="0" y="-48" textAnchor="middle" fill={brokerConnected ? '#10B981' : '#EF4444'} fontSize="17" fontWeight="800">
                {brokerConnected ? '●' : '✕'}
              </text>
              <text x="0" y="-18" textAnchor="middle" fill="#ffffff" fontSize="14" fontWeight="800">
                MQTT Broker
              </text>
              <text x="0" y="0" textAnchor="middle" fill="#94a3b8" fontSize="10" fontFamily="monospace">
                {brokerConnected ? 'ONLINE · :1883 / :9001' : 'DISCONNECTED'}
              </text>
              <line x1="-54" y1="14" x2="54" y2="14" stroke="rgba(255,255,255,0.08)" />
              <text x="0" y="34" textAnchor="middle" fill="#cbd5e1" fontSize="10.5" fontFamily="monospace">
                Nodes: {onlineNodeCount}/{totalNodeCount}
              </text>
              <text x="0" y="51" textAnchor="middle" fill="#38BDF8" fontSize="10.5" fontFamily="monospace">
                RTT: {rttSummary.last || '--'}ms · {pktStats.rate.toFixed(1)}/s
              </text>
              <text x="0" y="68" textAnchor="middle" fill="#F59E0B" fontSize="10" fontFamily="monospace">
                Retained: {retainedEntries.length} · KA {keepaliveSec}s
              </text>
            </g>

            {/* RIGHT NODES: SMART HOUSE DEVICES */}
            {NODE_SLOTS.map((slot) => {
              const id = `${slot.houseId}/${slot.key}`;
              const dev = devices[id];
              const isOnline = brokerConnected && dev?.online;
              const isPending = dev?.pendingCmd?.status === 'PENDING';
              const isTimeout = dev?.pendingCmd?.status === 'TIMEOUT';
              const strokeColor = !isOnline
                ? '#EF4444'
                : isPending
                ? '#FB923C'
                : isTimeout
                ? '#EF4444'
                : slot.houseId === 'house1'
                ? '#00B86B'
                : '#A855F7';

              const valState = dev?.confirmedValue?.state || '--';
              return (
                <g
                  key={id}
                  transform={`translate(${slot.x}, ${slot.y})`}
                  className="cursor-pointer"
                  onClick={() => {
                    sendCommand(id, 'TOGGLE');
                    setSelectedLinkNote(`Click trực tiếp node ${id} → HMI publish lệnh qua Broker → node thực thi & trả state ACK.`);
                  }}
                >
                  <rect
                    x="-86"
                    y="-19"
                    width="176"
                    height="38"
                    rx="11"
                    fill={isOnline ? '#1A222D' : '#261419'}
                    stroke={strokeColor}
                    strokeOpacity={isOnline ? 0.6 : 0.9}
                    strokeWidth="1.5"
                    opacity={isOnline ? 1 : 0.65}
                  />
                  <circle cx="-70" cy="0" r="4.5" fill={isOnline ? strokeColor : '#EF4444'} />
                  <text x="-58" y="-2" fill="#f8fafc" fontSize="11" fontWeight="700">
                    {slot.short}
                  </text>
                  <text x="-58" y="12" fill="#94a3b8" fontSize="8.8" fontFamily="monospace">
                    {isOnline ? `${valState} · LRU:${dev?.stats?.duplicateIgnored || 0}` : 'OFFLINE (LWT)'}
                  </text>
                  <text x="80" y="4" textAnchor="end" fill={isOnline ? '#10B981' : '#EF4444'} fontSize="9" fontWeight="700">
                    {isPending ? 'WAIT' : isOnline ? 'TCP' : 'DROP'}
                  </text>
                </g>
              );
            })}

            {/* LIVE ANIMATED PACKET PULSES */}
            {packets.map((p) => {
              const rawT = (frameNow - p.startedAt) / p.duration;
              if (rawT < 0 || rawT > 1) return null;
              // Ease-in-out for tactile physical motion
              const t = rawT < 0.5 ? 2 * rawT * rawT : -1 + (4 - 2 * rawT) * rawT;
              const pos = pointOnBezier(p.from.x, p.from.y, p.to.x, p.to.y, t);
              return (
                <g key={p.id} transform={`translate(${pos.x}, ${pos.y})`}>
                  <circle cx="0" cy="0" r="11" fill={p.color} opacity="0.28" />
                  <circle cx="0" cy="0" r="5.5" fill={p.color} stroke="#ffffff" strokeWidth="1.5" />
                  {p.label && (
                    <g transform="translate(0, -16)">
                      <rect x="-36" y="-10" width="72" height="16" rx="6" fill="#0B1117" stroke={p.color} strokeWidth="1" />
                      <text x="0" y="1" textAnchor="middle" fill="#f8fafc" fontSize="8.5" fontWeight="700" fontFamily="monospace">
                        {p.label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* BOTTOM 2-COLUMN PROOF: RETAINED STORE + HOP-BY-HOP TRACE */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Retained Messages Inside Broker */}
        <div className="xl:col-span-5 lumi-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Database className="h-4 w-4 text-amber-400" />
              Retained Store trong Broker (Epoch {currentEpoch})
            </h3>
            <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
              cmd: retain=false
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Bằng chứng MQTT: chỉ <code>state</code>, <code>status</code> (LWT) và <code>sensors</code> được lưu giữ trên Broker; lệnh <code>cmd</code> không bao giờ retain để tránh kích hoạt nhầm khi reboot.
          </p>
          <div className="max-h-[260px] overflow-y-auto terminal-scroll space-y-1.5 pr-1 font-mono text-[10.5px]">
            {retainedEntries.map((item) => (
              <div
                key={item.topic}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/70 dark:border-white/[0.06] bg-slate-50/70 dark:bg-[#0D141E] px-3 py-2"
              >
                <span className="text-slate-700 dark:text-slate-200 truncate">{item.topic}</span>
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-bold ${
                    item.tone === 'red'
                      ? 'bg-red-500/20 text-red-400'
                      : item.tone === 'violet'
                      ? 'bg-violet-500/20 text-violet-300'
                      : item.tone === 'amber'
                      ? 'bg-amber-500/20 text-amber-300'
                      : item.tone === 'sky'
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'bg-emerald-500/20 text-emerald-400'
                  }`}
                >
                  QoS{item.qos} · {item.value.slice(0, 26)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Hop-by-Hop Wire Trace */}
        <div className="xl:col-span-7 lumi-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Activity className="h-4 w-4 text-sky-400" />
              Nhật ký đường truyền (Hop-by-Hop Trace)
            </h3>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-lumi-emerald">
              <ShieldCheck className="h-3.5 w-3.5" />
              Cô lập Topic hoạt động
            </span>
          </div>

          <div className="max-h-[280px] overflow-y-auto terminal-scroll divide-y divide-slate-200/70 dark:divide-white/[0.06] font-mono text-[11px]">
            {wireTrace.length === 0 ? (
              <div className="py-12 text-center text-slate-400">
                Đang chờ gói tin MQTT đi qua Broker... Hãy bấm nút "Bắn lệnh cmd → ACK" hoặc chờ cảm biến gửi!
              </div>
            ) : (
              wireTrace.map((t) => (
                <div key={t.id} className="py-2.5 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold" style={{ color: t.meta.color }}>
                      <ArrowRight className="h-3 w-3" />
                      {t.hop}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {t.time} · QoS {t.qos} {t.retain ? '· RETAIN' : ''}
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 truncate">{t.topic}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
