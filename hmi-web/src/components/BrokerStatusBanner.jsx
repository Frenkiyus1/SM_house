import React from 'react';
import { WifiOff, RefreshCw, Inbox, AlertTriangle } from 'lucide-react';
import { useSmartHouse } from '../context/SmartHouseContext';

export default function BrokerStatusBanner() {
  const {
    brokerConnected,
    reconnectAttempt,
    reconnectCountdownSec,
    reconnectBrokerNow,
    commandQueue,
    flushQueue,
  } = useSmartHouse();

  if (brokerConnected) return null;

  const queuedCount = commandQueue.filter((q) => q.status === 'QUEUED').length;
  const failedCount = commandQueue.filter((q) => q.status === 'FAILED').length;

  return (
    <div
      role="alert"
      className="sticky top-[72px] z-30 border-b border-red-500/40 bg-red-500/15 backdrop-blur-xl px-4 lg:px-6 py-3 shadow-glow-coral transition-all duration-300"
    >
      <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 rounded-xl bg-red-500/20 border border-red-400/40 flex items-center justify-center shrink-0">
            <WifiOff className="h-5 w-5 text-red-400 animate-pulse" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-red-200 dark:text-red-100">
                Mất kết nối HMI ↔ MQTT Broker (WebSocket Down)
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-red-500/25 border border-red-400/35 px-2.5 py-0.5 text-[11px] font-semibold text-red-200">
                <AlertTriangle className="h-3 w-3" />
                Lớp 1
              </span>
            </div>
            <p className="text-xs text-red-200/80 dark:text-red-200/85 mt-0.5">
              Đã khóa gửi lệnh trực tiếp (Exponential Backoff lần #{Math.max(1, reconnectAttempt)}).{' '}
              {queuedCount > 0 || failedCount > 0 ? (
                <span className="font-semibold text-amber-200">
                  Hàng đợi: {queuedCount} QUEUED · {failedCount} FAILED
                </span>
              ) : (
                'Lệnh bấm lúc mất mạng sẽ được lưu vào hàng đợi QUEUED.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="rounded-xl bg-slate-950/70 border border-orange-400/40 px-3 py-1.5 font-mono text-xs font-semibold text-orange-300 tabular-nums">
            Thử kết nối lại sau {reconnectCountdownSec.toFixed(1)}s...
          </div>
          {queuedCount > 0 && (
            <button
              onClick={flushQueue}
              disabled
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/20 border border-amber-400/30 px-3 py-1.5 text-xs font-semibold text-amber-200 opacity-60 cursor-not-allowed"
            >
              <Inbox className="h-3.5 w-3.5" />
              {queuedCount} chờ gửi
            </button>
          )}
          <button
            onClick={reconnectBrokerNow}
            className="inline-flex items-center gap-1.5 rounded-xl bg-red-500 hover:bg-red-400 text-white px-3.5 py-1.5 text-xs font-semibold shadow-lg shadow-red-500/25 transition active:scale-95"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Thử lại ngay
          </button>
        </div>
      </div>
    </div>
  );
}
