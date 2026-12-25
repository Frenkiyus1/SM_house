import React, { useMemo, useState } from 'react';
import { Terminal, Search, Pause, Play, Trash2, X } from 'lucide-react';
import { useSmartHouse } from '../context/SmartHouseContext';

const FILTER_CHIPS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'qos0', label: 'QoS 0' },
  { id: 'qos1', label: 'QoS 1' },
  { id: 'retain', label: 'Retain' },
  { id: 'lwt', label: 'LWT' },
  { id: 'dup', label: 'DUPLICATE_IGNORED' },
];

export default function MqttInspector({ drawer = false, onClose }) {
  const { inspectorLogs, setInspectorLogs, inspectorPaused, setInspectorPaused } = useSmartHouse();
  const [topicQuery, setTopicQuery] = useState('');
  const [activeChip, setActiveChip] = useState('all');

  const filtered = useMemo(() => {
    const q = topicQuery.trim().toLowerCase();
    return inspectorLogs.filter((row) => {
      if (q && !row.topic.toLowerCase().includes(q) && !String(row.payload || '').toLowerCase().includes(q)) {
        return false;
      }
      if (activeChip === 'qos0' && row.qos !== 0) return false;
      if (activeChip === 'qos1' && row.qos !== 1) return false;
      if (activeChip === 'retain' && !row.retain) return false;
      if (activeChip === 'lwt' && !row.isLwt && !row.flags?.includes('LWT')) return false;
      if (activeChip === 'dup' && !row.isDuplicate && !row.flags?.includes('DUPLICATE_IGNORED')) return false;
      return true;
    });
  }, [inspectorLogs, topicQuery, activeChip]);

  const flagStyle = (flag) => {
    if (flag === 'LWT' || flag === 'TIMEOUT' || flag === 'FAILED') return 'bg-red-500/20 text-red-400 border-red-500/35';
    if (flag === 'DUPLICATE_IGNORED') return 'bg-pink-500/20 text-pink-300 border-pink-500/35';
    if (flag === 'RETAIN') return 'bg-amber-500/20 text-amber-300 border-amber-500/35';
    if (flag === 'ACK' || flag === 'RESUBSCRIBED') return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35';
    return 'bg-sky-500/20 text-sky-300 border-sky-500/35';
  };

  return (
    <div className={`flex flex-col ${drawer ? 'h-full bg-[#0B1117]' : 'lumi-card overflow-hidden'}`}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 border-b border-white/[0.08] bg-[#111827]/90">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-xl bg-lumi-emerald/15 text-lumi-emerald flex items-center justify-center">
            <Terminal className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white leading-tight">MQTT Inspector</h3>
            <p className="text-[10px] font-mono text-slate-400">{filtered.length} / {inspectorLogs.length} packets</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setInspectorPaused(!inspectorPaused)}
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition ${
              inspectorPaused
                ? 'bg-amber-500/20 border-amber-400/40 text-amber-300'
                : 'bg-white/[0.05] border-white/10 text-slate-300 hover:bg-white/10'
            }`}
          >
            {inspectorPaused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
            {inspectorPaused ? 'Tiếp tục' : 'Tạm dừng'}
          </button>
          <button
            onClick={() => setInspectorLogs([])}
            className="h-8 w-8 rounded-xl border border-white/10 bg-white/[0.05] hover:bg-red-500/20 hover:text-red-300 flex items-center justify-center text-slate-400 transition"
            title="Xóa log"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          {drawer && onClose && (
            <button
              onClick={onClose}
              className="h-8 w-8 rounded-xl border border-white/10 bg-white/[0.05] hover:bg-white/15 flex items-center justify-center text-slate-300 transition"
              title="Đóng Inspector"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="px-4 py-3 border-b border-white/[0.06] bg-[#0F1620] space-y-2.5">
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={topicQuery}
            onChange={(e) => setTopicQuery(e.target.value)}
            placeholder="Lọc Topic hoặc Payload (vd: cmd, status, lux)..."
            className="w-full rounded-xl border border-white/10 bg-[#0B1117] pl-9 pr-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500 outline-none focus:border-lumi-emerald"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {FILTER_CHIPS.map((chip) => {
            const active = activeChip === chip.id;
            return (
              <button
                key={chip.id}
                onClick={() => setActiveChip(chip.id)}
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold border transition ${
                  active
                    ? 'bg-lumi-emerald/20 border-emerald-400/50 text-emerald-300'
                    : 'bg-white/[0.04] border-white/[0.08] text-slate-400 hover:text-white'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Terminal Stream */}
      <div className={`flex-1 overflow-auto terminal-scroll bg-[#070B10] ${drawer ? '' : 'max-h-[340px]'}`}>
        {filtered.length === 0 ? (
          <div className="py-12 text-center font-mono text-xs text-slate-500">
            Không có gói tin nào khớp bộ lọc hiện tại.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.05] font-mono text-[11px]">
            {filtered.map((row) => (
              <div key={row.id} className="px-4 py-2.5 hover:bg-white/[0.03] transition space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-slate-500 text-[10px] shrink-0">{row.timeStr}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold shrink-0 ${
                        row.dir === 'TX'
                          ? 'bg-sky-500/20 text-sky-300'
                          : row.dir === 'SYS'
                          ? 'bg-violet-500/20 text-violet-300'
                          : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      {row.dir}
                    </span>
                    <span className="text-slate-100 font-semibold truncate">{row.topic}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1 shrink-0">
                    <span className="rounded bg-white/[0.07] px-1.5 py-0.5 text-[10px] text-slate-300">
                      QoS {row.qos}
                    </span>
                    {(row.flags || []).map((f) => (
                      <span key={f} className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${flagStyle(f)}`}>
                        {f}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="text-slate-400 break-all text-[10.5px] leading-relaxed pl-1">{row.payload}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
