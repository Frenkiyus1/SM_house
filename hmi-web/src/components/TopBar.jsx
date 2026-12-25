import React from 'react';
import {
  Thermometer,
  Droplets,
  Zap,
  Wifi,
  WifiOff,
  Activity,
  Terminal,
  Sun,
  Moon,
  Menu,
} from 'lucide-react';
import { useSmartHouse } from '../context/SmartHouseContext';

export default function TopBar({ onOpenMobileMenu }) {
  const {
    darkMode,
    setDarkMode,
    selectedHouseId,
    sensors,
    brokerConnected,
    rttSummary,
    pktStats,
    inspectorOpen,
    setInspectorOpen,
    currentUser,
    dataMode,
  } = useSmartHouse();

  const temp = sensors[`${selectedHouseId}/livingroom/temp`]?.value ?? '--';
  const hum = sensors[`${selectedHouseId}/livingroom/humidity`]?.value ?? '--';
  const power = sensors[`${selectedHouseId}/livingroom/power`]?.value ?? '--';

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? 'Chào buổi sáng' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';

  return (
    <header className="sticky top-0 z-30 h-[72px] lumi-glass border-t-0 border-l-0 border-r-0 px-4 lg:px-6 flex items-center justify-between gap-3">
      {/* Left: Mobile menu + Greeting + Quick Env */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onOpenMobileMenu}
          className="lg:hidden h-9 w-9 rounded-xl border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-600 dark:text-slate-300"
          aria-label="Mở menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
              {greeting}, {currentUser ? currentUser.displayName.split('(')[0].trim() : 'Chủ nhà'} 👋
            </h1>
            <span
              className={`hidden sm:inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                dataMode === 'live'
                  ? 'bg-sky-500/15 text-sky-400 border border-sky-400/30'
                  : 'bg-emerald-500/15 text-emerald-400 border border-emerald-400/30'
              }`}
            >
              {dataMode === 'live' ? 'Live WS' : 'Mock Demo'}
            </span>
          </div>

          <div className="hidden md:flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-medium tabular-nums">
            <span className="inline-flex items-center gap-1">
              <Thermometer className="h-3.5 w-3.5 text-orange-400" /> {temp}°C
            </span>
            <span className="inline-flex items-center gap-1">
              <Droplets className="h-3.5 w-3.5 text-sky-400" /> {hum}%
            </span>
            <span className="inline-flex items-center gap-1 text-lumi-emerald font-semibold">
              <Zap className="h-3.5 w-3.5" /> {power} W
            </span>
          </div>
        </div>
      </div>

      {/* Right: Realtime Broker Cluster + Theme + Inspector Drawer Button */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        {/* Broker Online/Offline Pill */}
        <div
          className={`inline-flex items-center gap-2 rounded-2xl border px-3 py-1.5 text-xs font-bold ${
            brokerConnected
              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
              : 'bg-red-500/15 border-red-500/45 text-red-400 animate-pulse'
          }`}
        >
          {brokerConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          <span className="hidden sm:inline">{brokerConnected ? 'Broker Online' : 'Broker Offline'}</span>
        </div>

        {/* RTT & Packet Rate */}
        <div className="hidden xl:flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-slate-100/80 dark:bg-[#1A222D]/90 px-3.5 py-1.5 font-mono text-[11px] tabular-nums">
          <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <Activity className="h-3.5 w-3.5 text-sky-400" />
            RTT <strong className="text-sky-400">{rttSummary.last || '--'}</strong> ms
          </span>
          <span className="h-3.5 w-px bg-slate-300 dark:bg-white/10" />
          <span className="text-slate-600 dark:text-slate-300">
            <strong className="text-lumi-emerald">{pktStats.rate.toFixed(1)}</strong> msg/s
          </span>
        </div>

        {/* Dark / Light Mode Toggle */}
        <button
          onClick={() => setDarkMode(!darkMode)}
          title={darkMode ? 'Chuyển sang Light Mode' : 'Chuyển sang Dark Mode'}
          className="h-9 w-9 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100/80 dark:bg-white/[0.05] hover:border-emerald-500/50 flex items-center justify-center text-slate-600 dark:text-slate-200 transition"
        >
          {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-indigo-600" />}
        </button>

        {/* Slide-Over MQTT Inspector Quick Button */}
        <button
          onClick={() => setInspectorOpen(!inspectorOpen)}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
            inspectorOpen
              ? 'bg-lumi-emerald border-emerald-400 text-white shadow-glow-emerald'
              : 'border-slate-200 dark:border-white/10 bg-slate-100/80 dark:bg-white/[0.05] text-slate-700 dark:text-slate-200 hover:border-emerald-500/50'
          }`}
        >
          <Terminal className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Inspector</span>
        </button>
      </div>
    </header>
  );
}
