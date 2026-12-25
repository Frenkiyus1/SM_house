import React, { useEffect, useState } from 'react';
import {
  Lightbulb,
  Fan,
  Snowflake,
  Blinds,
  Lock,
  Unlock,
  Loader2,
  WifiOff,
  RotateCcw,
  Clock,
  Minus,
  Plus,
  Power,
  ShieldAlert,
  Inbox,
} from 'lucide-react';
import { useSmartHouse } from '../context/SmartHouseContext';

function ArcTempControl({ value, disabled, onChange }) {
  // Semi-arc slider visual (16°C -> 30°C)
  const min = 16;
  const max = 30;
  const pct = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const radius = 50;
  const stroke = 8;
  const startAngle = Math.PI * 0.8;
  const totalAngle = Math.PI * 1.4;
  const cx = 64;
  const cy = 62;

  const polar = (ang) => ({
    x: cx + radius * Math.cos(ang),
    y: cy + radius * Math.sin(ang),
  });

  const arcPath = (fraction) => {
    const start = polar(startAngle);
    const end = polar(startAngle + totalAngle * fraction);
    const largeArc = totalAngle * fraction > Math.PI ? 1 : 0;
    return `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
  };

  const knob = polar(startAngle + totalAngle * pct);

  return (
    <div className="flex flex-col items-center">
      <div className="relative h-[108px] w-[128px] select-none">
        <svg viewBox="0 0 128 112" className="h-full w-full">
          <path
            d={arcPath(1)}
            fill="none"
            stroke="currentColor"
            className="text-slate-200 dark:text-white/10"
            strokeWidth={stroke}
            strokeLinecap="round"
          />
          <path
            d={arcPath(Math.max(0.02, pct))}
            fill="none"
            stroke="#38BDF8"
            strokeWidth={stroke}
            strokeLinecap="round"
            style={{ filter: 'drop-shadow(0 0 6px rgba(56,189,248,0.6))' }}
          />
          <circle cx={knob.x} cy={knob.y} r="6.5" fill="#ffffff" stroke="#38BDF8" strokeWidth="3" />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-2">
          <span className="text-2xl font-extrabold tabular-nums text-sky-400">{value}°C</span>
          <span className="text-[10px] font-medium text-slate-400">Nhiệt độ đặt</span>
        </div>
      </div>

      <div className="flex items-center gap-3 -mt-1">
        <button
          disabled={disabled || value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
          className="h-8 w-8 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/[0.06] hover:bg-sky-500/20 hover:border-sky-400/50 flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed transition"
        >
          <Minus className="h-4 w-4" />
        </button>
        <span className="text-[11px] font-mono text-slate-400">16–30°C</span>
        <button
          disabled={disabled || value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
          className="h-8 w-8 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/[0.06] hover:bg-sky-500/20 hover:border-sky-400/50 flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed transition"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export default function DeviceCard({ device }) {
  const { brokerConnected, sendCommand, retryCommand } = useSmartHouse();
  const val = device.confirmedValue || {};

  const [localSlider, setLocalSlider] = useState(null);
  const [confirmLockOpen, setConfirmLockOpen] = useState(false);

  // Clear local slider preview when confirmed value updates
  useEffect(() => {
    setLocalSlider(null);
  }, [val.brightness, val.position, val.targetTemp]);

  const isOffline = !device.online;
  const isPending = device.pendingCmd?.status === 'PENDING';
  const isTimeout = device.pendingCmd?.status === 'TIMEOUT' || device.pendingCmd?.status === 'FAILED';
  const wsDown = !brokerConnected;
  const controlsLocked = isOffline || wsDown || isPending;

  const isOn = val.state === 'ON' || val.state === 'OPEN' || val.state === 'UNLOCKED';
  const isLocked = val.state === 'LOCKED';

  // Semantic Lumi Life+ Glow classes
  let glowClass = '';
  let iconBg = 'bg-slate-100 dark:bg-white/[0.07] text-slate-500 dark:text-slate-400';
  if (!isOffline) {
    if (isPending) {
      glowClass = '!border-orange-400/60 shadow-glow-orange';
    } else if (isTimeout) {
      glowClass = '!border-red-500/65 shadow-glow-coral';
    } else if (device.type === 'light' && val.state === 'ON') {
      glowClass = '!border-amber-400/50 shadow-glow-amber bg-gradient-to-br from-amber-500/[0.12] via-[#1A222D]/95 to-[#1A222D]/95 dark:from-amber-500/[0.14] dark:via-[#1A222D]/95 dark:to-[#1A222D]/95';
      iconBg = 'bg-amber-500/20 text-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.35)]';
    } else if ((device.type === 'fan' || device.type === 'ac') && val.state === 'ON') {
      glowClass = '!border-sky-400/50 shadow-glow-sky bg-gradient-to-br from-sky-500/[0.10] via-white/95 to-white/95 dark:from-sky-500/[0.13] dark:via-[#1A222D]/95 dark:to-[#1A222D]/95';
      iconBg = 'bg-sky-500/20 text-sky-400 shadow-[0_0_20px_rgba(56,189,248,0.32)]';
    } else if (device.type === 'curtain' && (val.position ?? 0) >= 50) {
      glowClass = '!border-emerald-500/45 shadow-glow-emerald';
      iconBg = 'bg-emerald-500/20 text-lumi-emerald';
    } else if (device.type === 'doorlock') {
      glowClass = isLocked ? '!border-emerald-500/45 shadow-glow-emerald' : '!border-red-500/55 shadow-glow-coral';
      iconBg = isLocked ? 'bg-emerald-500/20 text-lumi-emerald' : 'bg-red-500/20 text-red-400';
    }
  }

  const renderIcon = () => {
    if (device.type === 'light') return <Lightbulb className="h-5 w-5" />;
    if (device.type === 'fan') {
      const spinClass = !isOffline && val.state === 'ON' ? `fan-spin-${val.speed || 2}` : '';
      return <Fan className={`h-5 w-5 ${spinClass}`} />;
    }
    if (device.type === 'ac') return <Snowflake className="h-5 w-5" />;
    if (device.type === 'curtain') return <Blinds className="h-5 w-5" />;
    return isLocked ? <Lock className="h-5 w-5" /> : <Unlock className="h-5 w-5" />;
  };

  const brightnessDisplay = localSlider !== null && device.type === 'light' ? localSlider : val.brightness ?? 75;
  const curtainDisplay = localSlider !== null && device.type === 'curtain' ? localSlider : val.position ?? 80;
  const curtainPanelPct = Math.max(8, Math.round((100 - curtainDisplay) / 2));

  return (
    <div
      className={`lumi-card relative p-5 flex flex-col justify-between gap-4 overflow-hidden ${glowClass} ${
        isOffline ? 'opacity-45 grayscale !border-red-500/45' : ''
      }`}
    >
      {/* Top Corner Badges: Layer 2 LWT / Layer 3 Pending / Timeout / Stale */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`h-11 w-11 rounded-2xl flex items-center justify-center shrink-0 transition-all duration-300 ${iconBg}`}>
            {renderIcon()}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">{device.label}</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{device.subtitle}</p>
          </div>
        </div>

        {/* Status / Power action */}
        <div className="flex items-center gap-2 shrink-0">
          {isOffline ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-500/20 border border-red-500/50 px-2.5 py-1 text-[10px] font-bold text-red-400">
              <WifiOff className="h-3 w-3" />
              OFFLINE (LWT)
            </span>
          ) : device.type !== 'doorlock' && device.type !== 'curtain' ? (
            <button
              disabled={controlsLocked}
              onClick={() => sendCommand(device.id, 'TOGGLE')}
              aria-label={`Bật tắt ${device.label}`}
              className={`h-9 w-9 rounded-xl flex items-center justify-center border transition-all duration-200 active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed ${
                isOn
                  ? device.type === 'light'
                    ? 'bg-amber-500 border-amber-400 text-slate-950 shadow-lg shadow-amber-500/30'
                    : 'bg-sky-500 border-sky-400 text-slate-950 shadow-lg shadow-sky-500/30'
                  : 'bg-slate-100 dark:bg-white/[0.06] border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-300 hover:border-emerald-500/50'
              }`}
            >
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Power className="h-4 w-4" />}
            </button>
          ) : null}
        </div>
      </div>

      {/* Device-Specific Interactive Controls */}
      <div className="space-y-3">
        {/* LIGHT: Dimmer Slider 0-100% */}
        {device.type === 'light' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                Trạng thái:{' '}
                <strong className={val.state === 'ON' ? 'text-amber-400' : 'text-slate-400'}>
                  {val.state === 'ON' ? 'Đang sáng' : 'Đã tắt'}
                </strong>
              </span>
              <span className="font-mono font-bold text-amber-400 tabular-nums">{brightnessDisplay}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              disabled={controlsLocked}
              value={brightnessDisplay}
              onChange={(e) => setLocalSlider(Number(e.target.value))}
              onMouseUp={(e) => sendCommand(device.id, 'SET_BRIGHTNESS', Number(e.target.value))}
              onTouchEnd={(e) => sendCommand(device.id, 'SET_BRIGHTNESS', Number(e.target.value))}
              onKeyUp={(e) => sendCommand(device.id, 'SET_BRIGHTNESS', Number(e.target.value))}
              style={{
                '--thumb-color': '#F59E0B',
                background: `linear-gradient(to right, #F59E0B ${brightnessDisplay}%, rgba(148,163,184,0.22) ${brightnessDisplay}%)`,
              }}
              className="lumi-slider"
            />
          </div>
        )}

        {/* FAN: 3-Speed Tactile Pill Selector */}
        {device.type === 'fan' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                Trạng thái:{' '}
                <strong className={val.state === 'ON' ? 'text-sky-400' : 'text-slate-400'}>
                  {val.state === 'ON' ? `Đang quay · Mức ${val.speed || 2}` : 'Đã tắt'}
                </strong>
              </span>
              <span className="font-mono text-[11px] text-slate-400">DC Inverter</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[1, 2, 3].map((spd) => {
                const active = val.state === 'ON' && (val.speed || 2) === spd;
                return (
                  <button
                    key={spd}
                    disabled={controlsLocked}
                    onClick={() => sendCommand(device.id, 'SET_SPEED', spd)}
                    className={`rounded-xl py-2 text-xs font-semibold border transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                      active
                        ? 'bg-sky-500/20 border-sky-400/60 text-sky-300 shadow-glow-sky'
                        : 'bg-slate-100 dark:bg-white/[0.05] border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:border-sky-400/40'
                    }`}
                  >
                    Mức {spd}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* AC: Arc Slider + Wind Speed */}
        {device.type === 'ac' && (
          <div className="flex flex-col items-center gap-2">
            <ArcTempControl
              value={localSlider !== null ? localSlider : val.targetTemp ?? 25}
              disabled={controlsLocked}
              onChange={(t) => sendCommand(device.id, 'SET_TEMP', t)}
            />
            <div className="grid grid-cols-3 gap-1.5 w-full mt-1">
              {[
                { s: 1, label: 'Êm dịu' },
                { s: 2, label: 'Vừa' },
                { s: 3, label: 'Turbo' },
              ].map(({ s, label }) => {
                const active = val.state === 'ON' && (val.fanSpeed || 2) === s;
                return (
                  <button
                    key={s}
                    disabled={controlsLocked}
                    onClick={() => sendCommand(device.id, 'SET_FAN', s)}
                    className={`rounded-xl py-1.5 text-[11px] font-semibold border transition disabled:opacity-40 ${
                      active
                        ? 'bg-sky-500/20 border-sky-400/60 text-sky-300'
                        : 'bg-slate-100 dark:bg-white/[0.05] border-slate-200 dark:border-white/[0.08] text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* CURTAIN: Dual Panel Visual + % Slider + Open/Stop/Close */}
        {device.type === 'curtain' && (
          <div className="space-y-3">
            {/* Dual Curtain Visual Track */}
            <div className="relative h-12 rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-gradient-to-b from-sky-400/25 via-sky-300/15 to-amber-200/15">
              <div
                style={{ width: `${curtainPanelPct}%` }}
                className="absolute inset-y-0 left-0 bg-gradient-to-r from-emerald-700/90 to-emerald-500/80 border-r border-emerald-300/40 transition-all duration-300"
              />
              <div
                style={{ width: `${curtainPanelPct}%` }}
                className="absolute inset-y-0 right-0 bg-gradient-to-l from-emerald-700/90 to-emerald-500/80 border-l border-emerald-300/40 transition-all duration-300"
              />
              <div className="absolute inset-0 flex items-center justify-center font-mono text-xs font-bold text-white drop-shadow">
                Mở {curtainDisplay}%
              </div>
            </div>

            <input
              type="range"
              min="0"
              max="100"
              step="5"
              disabled={controlsLocked}
              value={curtainDisplay}
              onChange={(e) => setLocalSlider(Number(e.target.value))}
              onMouseUp={(e) => sendCommand(device.id, 'SET_POSITION', Number(e.target.value))}
              onTouchEnd={(e) => sendCommand(device.id, 'SET_POSITION', Number(e.target.value))}
              style={{
                '--thumb-color': '#00B86B',
                background: `linear-gradient(to right, #00B86B ${curtainDisplay}%, rgba(148,163,184,0.22) ${curtainDisplay}%)`,
              }}
              className="lumi-slider"
            />

            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Mở', action: 'OPEN' },
                { label: 'Dừng', action: 'STOP' },
                { label: 'Đóng', action: 'CLOSE' },
              ].map((btn) => (
                <button
                  key={btn.action}
                  disabled={controlsLocked}
                  onClick={() => sendCommand(device.id, btn.action)}
                  className="rounded-xl py-2 text-xs font-semibold border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/[0.06] hover:border-emerald-500/50 hover:bg-emerald-500/15 disabled:opacity-40 disabled:cursor-not-allowed transition active:scale-95"
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* DOORLOCK: Safety Confirmation Toggle */}
        {device.type === 'doorlock' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">An ninh cửa chính</span>
              <span
                className={`font-bold px-2.5 py-0.5 rounded-full text-[11px] ${
                  isLocked
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/35'
                    : 'bg-red-500/20 text-red-400 border border-red-500/40'
                }`}
              >
                {isLocked ? 'ĐÃ KHÓA AN TOÀN' : 'ĐANG MỞ KHÓA'}
              </span>
            </div>

            {confirmLockOpen ? (
              <div className="rounded-xl border border-amber-400/45 bg-amber-500/10 p-2.5 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  Xác nhận {isLocked ? 'MỞ KHÓA cửa chính?' : 'KHÓA cửa chính?'}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      sendCommand(device.id, isLocked ? 'UNLOCK' : 'LOCK');
                      setConfirmLockOpen(false);
                    }}
                    className={`rounded-lg py-1.5 text-xs font-bold text-white transition ${
                      isLocked ? 'bg-red-500 hover:bg-red-400' : 'bg-emerald-600 hover:bg-emerald-500'
                    }`}
                  >
                    Xác nhận
                  </button>
                  <button
                    onClick={() => setConfirmLockOpen(false)}
                    className="rounded-lg py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/20 text-slate-200 transition"
                  >
                    Hủy
                  </button>
                </div>
              </div>
            ) : (
              <button
                disabled={controlsLocked}
                onClick={() => setConfirmLockOpen(true)}
                className={`w-full rounded-xl py-2.5 text-xs font-bold flex items-center justify-center gap-2 border transition active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed ${
                  isLocked
                    ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-400 hover:bg-emerald-500/25'
                    : 'bg-red-500/15 border-red-500/45 text-red-400 hover:bg-red-500/25'
                }`}
              >
                {isLocked ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                {isLocked ? 'Chạm để mở khóa (có xác nhận)' : 'Khóa cửa ngay'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Footer Feedback Strip: Layer 1 Queue / Layer 2 Offline / Layer 3 Pending & Timeout / Stale */}
      <div className="pt-2 border-t border-slate-200/70 dark:border-white/[0.06] flex items-center justify-between gap-2 min-h-[28px]">
        {isOffline ? (
          <span className="text-[11px] font-semibold text-red-400 flex items-center gap-1.5">
            <WifiOff className="h-3.5 w-3.5" />
            Mất kết nối Node — đã khóa riêng
          </span>
        ) : wsDown ? (
          <button
            onClick={() => sendCommand(device.id, 'TOGGLE')}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500/15 border border-amber-400/40 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/25 transition"
          >
            <Inbox className="h-3.5 w-3.5" />
            Xếp hàng đợi ngoại tuyến (QUEUED)
          </button>
        ) : isPending ? (
          <span className="text-[11px] font-semibold text-orange-400 flex items-center gap-1.5">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Đang chờ phản hồi... (pending)
          </span>
        ) : isTimeout ? (
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-[11px] font-bold text-red-400 flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {device.pendingCmd.status}
            </span>
            {device.pendingCmd.status === 'TIMEOUT' && (
              <button
                onClick={() => retryCommand(device.pendingCmd.msg_id)}
                className="inline-flex items-center gap-1 rounded-lg bg-red-500 hover:bg-red-400 text-white px-2.5 py-1 text-[11px] font-semibold transition"
              >
                <RotateCcw className="h-3 w-3" />
                Thử lại
              </button>
            )}
          </div>
        ) : (
          <>
            <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 truncate">
              {device.id}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {device.isStale && (
                <span className="rounded-md bg-violet-500/20 border border-violet-400/40 px-1.5 py-0.5 text-[10px] font-bold text-violet-300">
                  STALE
                </span>
              )}
              <span className="h-2 w-2 rounded-full bg-lumi-emerald shadow-[0_0_8px_#00B86B]" />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
