import React from 'react';
import {
  Home,
  LayoutGrid,
  Bot,
  Wrench,
  ChevronLeft,
  ChevronRight,
  Building2,
  LogIn,
  LogOut,
  Radio,
  Sparkles,
  Network,
  Eye,
} from 'lucide-react';
import { useSmartHouse } from '../context/SmartHouseContext';

const NAV_ITEMS = [
  { id: 'home', label: 'Trang chủ', icon: Home },
  { id: 'room', label: 'Sơ đồ phòng', icon: LayoutGrid },
  { id: 'monitor', label: 'Giám sát 2 nhà', icon: Eye },
  { id: 'observer', label: 'Góc nhìn MQTT', icon: Network },
  { id: 'automation', label: 'Tự động hóa', icon: Bot },
  { id: 'fault', label: 'Kỹ thuật & Sự cố', icon: Wrench },
];

export default function Sidebar({ mobileOpen, onCloseMobile }) {
  const {
    activeNav,
    setActiveNav,
    sidebarCollapsed,
    setSidebarCollapsed,
    activeHouse,
    houses,
    selectedHouseId,
    setSelectedHouseId,
    currentUser,
    setAuthScreenOpen,
    logout,
    dataMode,
    setDataMode,
    commandQueue,
  } = useSmartHouse();

  const canSwitchHouses = !currentUser || currentUser.role === 'engineer';
  const pendingOrQueued = commandQueue.filter((q) => q.status === 'QUEUED' || q.status === 'TIMEOUT').length;

  const content = (
    <aside
      className={`h-full flex flex-col justify-between lumi-glass border-r border-t-0 border-b-0 border-l-0 transition-all duration-300 ${
        sidebarCollapsed ? 'w-[78px]' : 'w-[252px]'
      }`}
    >
      {/* Top: Brand + House Name + Navigation */}
      <div className="p-3.5 space-y-5 overflow-y-auto terminal-scroll">
        {/* Brand Logo */}
        <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between'} gap-2`}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-lumi-emerald to-teal-600 flex items-center justify-center text-white shadow-glow-emerald shrink-0">
              <Home className="h-5 w-5" />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
                  SmartHouse
                </div>
                <div className="text-[11px] font-medium text-lumi-emerald truncate">
                  {activeHouse.shortName} · Lumi Style
                </div>
              </div>
            )}
          </div>

          <button
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="hidden lg:flex h-7 w-7 rounded-lg border border-slate-200 dark:border-white/10 hover:bg-white/10 items-center justify-center text-slate-500 dark:text-slate-400 transition shrink-0"
            title={sidebarCollapsed ? 'Mở rộng sidebar' : 'Thu gọn sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {/* House Switcher (Engineer or Mock Mode) */}
        {!sidebarCollapsed && canSwitchHouses && (
          <div className="space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1 flex items-center gap-1">
              <Building2 className="h-3 w-3" /> Chọn ngôi nhà
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {houses.map((h) => {
                const active = h.id === selectedHouseId;
                return (
                  <button
                    key={h.id}
                    onClick={() => setSelectedHouseId(h.id)}
                    className={`rounded-xl py-1.5 px-2 text-xs font-bold border transition ${
                      active
                        ? 'bg-lumi-emerald/15 border-emerald-500/50 text-lumi-emerald'
                        : 'bg-slate-100/80 dark:bg-white/[0.04] border-slate-200 dark:border-white/[0.06] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {h.shortName}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Nav Items (4 required sections) */}
        <nav className="space-y-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveNav(item.id);
                  if (onCloseMobile) onCloseMobile();
                }}
                title={sidebarCollapsed ? item.label : undefined}
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-0' : 'justify-between px-3.5'
                } py-2.5 rounded-2xl text-sm font-semibold transition-all duration-200 ${
                  isActive
                    ? 'bg-lumi-emerald text-white shadow-glow-emerald'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!sidebarCollapsed && item.id === 'fault' && pendingOrQueued > 0 && (
                  <span className="rounded-full bg-orange-500 text-white text-[10px] font-bold px-1.5 py-0.5">
                    {pendingOrQueued}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom: Data Mode Switch (Mock / Live MQTT) + Account */}
      <div className="p-3.5 space-y-2.5 border-t border-slate-200/70 dark:border-white/[0.07]">
        {!sidebarCollapsed && (
          <div className="rounded-2xl bg-slate-100/90 dark:bg-[#0B1117]/80 border border-slate-200 dark:border-white/[0.07] p-1 grid grid-cols-2 gap-1">
            <button
              onClick={() => setDataMode('mock')}
              className={`rounded-xl py-1.5 text-[11px] font-bold flex items-center justify-center gap-1 transition ${
                dataMode === 'mock'
                  ? 'bg-white dark:bg-[#1A222D] text-lumi-emerald shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
              }`}
            >
              <Sparkles className="h-3 w-3" /> Mock
            </button>
            <button
              onClick={() => {
                if (!currentUser) setAuthScreenOpen(true);
                else setDataMode('live');
              }}
              className={`rounded-xl py-1.5 text-[11px] font-bold flex items-center justify-center gap-1 transition ${
                dataMode === 'live'
                  ? 'bg-white dark:bg-[#1A222D] text-sky-400 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
              }`}
            >
              <Radio className="h-3 w-3" /> Live MQTT
            </button>
          </div>
        )}

        {currentUser ? (
          <div
            className={`flex items-center ${
              sidebarCollapsed ? 'justify-center' : 'justify-between'
            } gap-2 rounded-2xl bg-slate-100/70 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/[0.06] p-2`}
          >
            {!sidebarCollapsed && (
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-lg">{currentUser.avatar || '👤'}</span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {currentUser.displayName}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {currentUser.roleLabel}
                  </div>
                </div>
              </div>
            )}
            <button
              onClick={logout}
              title="Đăng xuất"
              className="h-8 w-8 rounded-xl hover:bg-red-500/20 text-slate-400 hover:text-red-400 flex items-center justify-center transition shrink-0"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            onClick={() => setAuthScreenOpen(true)}
            className={`w-full flex items-center justify-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-lumi-emerald py-2.5 text-xs font-bold transition`}
          >
            <LogIn className="h-4 w-4" />
            {!sidebarCollapsed && <span>Đăng nhập (7 tài khoản)</span>}
          </button>
        )}
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <div className="hidden lg:block sticky top-0 h-screen shrink-0 z-30">{content}</div>

      {/* Tablet/Mobile Slide-Over Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
