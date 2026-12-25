import React, { useState } from 'react';
import {
  ZapOff,
  Activity,
  Copy,
  Clock,
  ServerCrash,
  Trash2,
  RotateCcw,
  Sliders,
  Inbox,
  Send,
  AlertOctagon,
  Wifi,
} from 'lucide-react';
import { useSmartHouse } from '../context/SmartHouseContext';

function SwitchToggle({ checked, onChange, tone = 'red', disabled = false }) {
  const activeBg =
    tone === 'orange' ? 'bg-orange-500' : tone === 'emerald' ? 'bg-lumi-emerald' : 'bg-red-500';
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 disabled:opacity-40 disabled:cursor-not-allowed ${
        checked ? activeBg : 'bg-slate-300 dark:bg-slate-700'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-200 ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export default function FaultPanel() {
  const {
    houseDevices,
    brokerConnected,
    qosPolicy,
    keepaliveSec,
    sensorIntervalMs,
    ackTimeoutMs,
    setAckTimeoutMs,
    commandQueue,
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
    updateQos,
  } = useSmartHouse();

  const [targetId, setTargetId] = useState(houseDevices[0]?.id || 'house1/livingroom/light');
  const activeTarget = houseDevices.find((d) => d.id === targetId) || houseDevices[0];

  const [qosDraft, setQosDraft] = useState(qosPolicy);
  const [kaDraft, setKaDraft] = useState(keepaliveSec);
  const [intDraft, setIntDraft] = useState(sensorIntervalMs);

  const isKilled = activeTarget && !activeTarget.online;
  const isFlapping = Boolean(activeTarget?.faults?.flapping);
  const isDropAck = Boolean(activeTarget?.faults?.dropAck);
  const curDelay = activeTarget?.faults?.delayMs || 0;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* LEFT: FAULT INJECTION SWITCHES */}
      <div className="xl:col-span-7 space-y-4">
        <div className="lumi-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <AlertOctagon className="h-5 w-5 text-red-400" />
                Bảng mô phỏng sự cố (Fault Injection Panel)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Bật/tắt công tắc để kiểm chứng cả 3 lớp chịu lỗi ngay trên giao diện
              </p>
            </div>
            <select
              value={activeTarget?.id || ''}
              onChange={(e) => setTargetId(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#0B1117] px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-lumi-emerald"
            >
              {houseDevices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label} ({d.key})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* 1. Kill Node (LWT) */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/70 dark:bg-[#111827]/70 p-4 flex items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="h-9 w-9 rounded-xl bg-red-500/15 text-red-400 flex items-center justify-center shrink-0">
                  <ZapOff className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-bold">Kill Node (LWT)</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Ngắt đột ngột không DISCONNECT → làm mờ riêng node này
                  </div>
                </div>
              </div>
              <SwitchToggle checked={Boolean(isKilled)} onChange={() => activeTarget && toggleKillNode(activeTarget.id)} tone="red" />
            </div>

            {/* 2. Flapping */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/70 dark:bg-[#111827]/70 p-4 flex items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="h-9 w-9 rounded-xl bg-orange-500/15 text-orange-400 flex items-center justify-center shrink-0">
                  <Activity className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-bold">Rớt mạng chập chờn</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Flapping → kiểm tra Backoff + Resubscribe
                  </div>
                </div>
              </div>
              <SwitchToggle checked={isFlapping} onChange={() => activeTarget && toggleFlapping(activeTarget.id)} tone="orange" />
            </div>

            {/* 3. Drop ACK (Layer 3 Timeout) */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/70 dark:bg-[#111827]/70 p-4 flex items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="h-9 w-9 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
                  <Clock className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-bold">Drop ACK (Timeout)</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Nuốt gói phản hồi state → chuyển Pending → TIMEOUT
                  </div>
                </div>
              </div>
              <SwitchToggle
                checked={isDropAck}
                onChange={(v) => activeTarget && setNodeFaultConfig(activeTarget.id, { dropAck: v })}
                tone="orange"
              />
            </div>

            {/* 4. Broker Disconnect (Layer 1) */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/70 dark:bg-[#111827]/70 p-4 flex items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="h-9 w-9 rounded-xl bg-red-500/15 text-red-400 flex items-center justify-center shrink-0">
                  <ServerCrash className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-bold">Ngắt Broker (Lớp 1)</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {brokerConnected ? 'Đang kết nối — bấm để ngắt 7s' : 'Đang mất kết nối'}
                  </div>
                </div>
              </div>
              {brokerConnected ? (
                <button
                  onClick={() => triggerBrokerDisconnect(7000)}
                  className="rounded-xl bg-red-500 hover:bg-red-400 text-white px-3 py-1.5 text-xs font-semibold transition shrink-0"
                >
                  Ngắt 7s
                </button>
              ) : (
                <button
                  onClick={reconnectBrokerNow}
                  className="rounded-xl bg-lumi-emerald hover:bg-emerald-500 text-white px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1 transition shrink-0"
                >
                  <Wifi className="h-3.5 w-3.5" /> Nối lại
                </button>
              )}
            </div>
          </div>

          {/* Packet Duplicate / Delay / Stale Retained Controls */}
          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-200/70 dark:border-white/[0.07]">
            <button
              onClick={() => activeTarget && injectDuplicate(activeTarget.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 px-3.5 py-2 text-xs font-semibold text-sky-400 transition"
            >
              <Copy className="h-3.5 w-3.5" />
              Gửi 3 gói trùng (Duplicate)
            </button>

            <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#0B1117] px-3 py-1.5 text-xs">
              <span className="text-slate-500">Độ trễ:</span>
              <select
                value={curDelay}
                onChange={(e) => activeTarget && setNodeFaultConfig(activeTarget.id, { delayMs: Number(e.target.value) })}
                className="bg-transparent font-mono font-semibold outline-none"
              >
                <option value={0}>0 ms</option>
                <option value={1200}>1200 ms</option>
                <option value={3000}>3000 ms</option>
                <option value={5500}>5500 ms (Timeout)</option>
              </select>
            </div>

            <button
              onClick={() => activeTarget && injectStaleRetained(activeTarget.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/35 px-3 py-2 text-xs font-semibold text-violet-300 transition"
            >
              Tiêm Stale
            </button>

            <button
              onClick={() => clearStaleRetained(activeTarget?.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 px-3 py-2 text-xs font-semibold text-emerald-400 transition"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Stale Retained
            </button>
          </div>
        </div>

        {/* Live QoS & Keepalive Tuning */}
        <div className="lumi-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sliders className="h-4 w-4 text-lumi-emerald" />
              Cấu hình QoS, Retain &amp; Timeout (Kỹ sư bảo trì)
            </h3>
            <span className="text-[11px] font-mono text-slate-400">
              ACK Timeout:
              <select
                value={ackTimeoutMs}
                onChange={(e) => setAckTimeoutMs(Number(e.target.value))}
                className="ml-1.5 rounded-lg bg-slate-100 dark:bg-[#0B1117] border border-slate-200 dark:border-white/10 px-2 py-0.5 text-xs outline-none"
              >
                <option value={3000}>3s</option>
                <option value={4000}>4s</option>
                <option value={5000}>5s</option>
              </select>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {[
              { key: 'cmd', label: 'Lệnh (.../cmd)' },
              { key: 'state', label: 'Trạng thái (.../state)' },
              { key: 'sensor', label: 'Cảm biến (.../sensors/*)' },
              { key: 'status', label: 'LWT (.../status)' },
            ].map(({ key, label }) => (
              <div
                key={key}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/60 dark:bg-[#111827]/70 px-3.5 py-2.5 text-xs"
              >
                <span className="font-semibold">{label}</span>
                <div className="flex items-center gap-2">
                  <select
                    value={qosDraft[key]?.qos ?? 1}
                    onChange={(e) =>
                      setQosDraft((p) => ({
                        ...p,
                        [key]: { ...p[key], qos: Number(e.target.value) },
                      }))
                    }
                    className="rounded-lg bg-white dark:bg-[#0B1117] border border-slate-200 dark:border-white/10 px-2 py-1 font-mono text-[11px] outline-none"
                  >
                    <option value={0}>QoS 0</option>
                    <option value={1}>QoS 1</option>
                  </select>
                  <label className="inline-flex items-center gap-1 text-[11px] text-slate-500 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(qosDraft[key]?.retain)}
                      onChange={(e) =>
                        setQosDraft((p) => ({
                          ...p,
                          [key]: { ...p[key], retain: e.target.checked },
                        }))
                      }
                      className="accent-lumi-emerald"
                    />
                    Retain
                  </label>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                Chu kỳ cảm biến
                <select
                  value={intDraft}
                  onChange={(e) => setIntDraft(Number(e.target.value))}
                  className="rounded-lg bg-slate-100 dark:bg-[#0B1117] border border-slate-200 dark:border-white/10 px-2 py-1 font-mono outline-none"
                >
                  <option value={1000}>1s</option>
                  <option value={2000}>2s</option>
                  <option value={5000}>5s</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                Keepalive
                <select
                  value={kaDraft}
                  onChange={(e) => setKaDraft(Number(e.target.value))}
                  className="rounded-lg bg-slate-100 dark:bg-[#0B1117] border border-slate-200 dark:border-white/10 px-2 py-1 font-mono outline-none"
                >
                  <option value={5}>5s</option>
                  <option value={10}>10s</option>
                  <option value={30}>30s</option>
                </select>
              </label>
            </div>
            <button
              onClick={() => updateQos({ ...qosDraft, keepaliveSec: kaDraft, sensorIntervalMs: intDraft })}
              className="rounded-xl bg-lumi-emerald hover:bg-emerald-500 text-white px-4 py-2 text-xs font-bold shadow-glow-emerald transition active:scale-95"
            >
              Áp dụng QoS
            </button>
          </div>
        </div>
      </div>

      {/* RIGHT: COMMAND QUEUE & RETRY LOG */}
      <div className="xl:col-span-5 lumi-card p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Inbox className="h-4 w-4 text-orange-400" />
              Hàng đợi lệnh &amp; Retry ({commandQueue.length})
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Không nuốt lệnh khi rớt mạng — hỗ trợ gửi lại giữ nguyên msg_id
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={flushQueue}
              className="inline-flex items-center gap-1 rounded-xl bg-lumi-emerald/20 hover:bg-lumi-emerald/30 border border-emerald-400/40 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-400 transition"
            >
              <Send className="h-3 w-3" /> Gửi lại
            </button>
            <button
              onClick={clearCompletedQueue}
              className="rounded-xl border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-slate-500 hover:text-slate-200 transition"
            >
              Dọn
            </button>
          </div>
        </div>

        <div className="flex-1 max-h-[390px] overflow-y-auto terminal-scroll space-y-2 pr-1">
          {commandQueue.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/10 py-12 text-center text-xs text-slate-400">
              Chưa có lệnh nào trong lịch sử. Hãy bật/tắt 1 thiết bị để xem luồng ACK &amp; RTT!
            </div>
          ) : (
            commandQueue.map((item) => {
              const badgeCls =
                item.status === 'ACKED'
                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                  : item.status === 'PENDING' || item.status === 'QUEUED'
                  ? 'bg-orange-500/20 text-orange-300 border-orange-500/30'
                  : 'bg-red-500/20 text-red-400 border-red-500/30';
              return (
                <div
                  key={item.msg_id}
                  className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/70 dark:bg-[#111827]/75 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold truncate">
                      {item.label} → <code className="text-sky-400">{item.action}</code>
                      {item.value !== undefined ? ` (${item.value})` : ''}
                    </span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold shrink-0 ${badgeCls}`}>
                      {item.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
                    <span className="truncate">{item.msg_id}</span>
                    <span className="shrink-0">
                      retry {item.retries}/{item.maxRetries}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{item.note}</span>
                    {(item.status === 'QUEUED' || item.status === 'TIMEOUT') && (
                      <button
                        onClick={() => retryCommand(item.msg_id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 px-2 py-0.5 text-[10px] font-bold shrink-0 transition"
                      >
                        <RotateCcw className="h-2.5 w-2.5" /> Thử lại
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
