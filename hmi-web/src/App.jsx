import React, { useMemo, useState } from 'react';
import {
  Sofa,
  BedDouble,
  ChefHat,
  Footprints,
  LayoutGrid,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Info,
} from 'lucide-react';
import { SmartHouseProvider, useSmartHouse } from './context/SmartHouseContext';
import { ROOM_TABS } from './data/mockConfig';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import BrokerStatusBanner from './components/BrokerStatusBanner';
import SceneBar from './components/SceneBar';
import SensorStrip from './components/SensorStrip';
import DeviceCard from './components/DeviceCard';
import RoomMap from './components/RoomMap';
import FaultPanel from './components/FaultPanel';
import MqttInspector from './components/MqttInspector';
import AutomationPanel from './components/AutomationPanel';
import LoginModal from './components/LoginModal';
import NetworkObserver from './components/NetworkObserver';
import DualHouseMonitor from './components/DualHouseMonitor';

const ROOM_ICONS = {
  all: LayoutGrid,
  livingroom: Sofa,
  bedroom: BedDouble,
  kitchen: ChefHat,
  hallway: Footprints,
};

function ToastStack() {
  const { toasts } = useSmartHouse();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-[60] flex flex-col gap-2.5 max-w-sm pointer-events-none">
      {toasts.map((t) => {
        const style =
          t.type === 'success'
            ? 'border-emerald-400/50 bg-emerald-950/90 text-emerald-100'
            : t.type === 'error'
            ? 'border-red-400/55 bg-red-950/90 text-red-100'
            : t.type === 'warning'
            ? 'border-orange-400/55 bg-orange-950/90 text-orange-100'
            : 'border-sky-400/45 bg-slate-900/90 text-slate-100';
        const Icon =
          t.type === 'success'
            ? CheckCircle2
            : t.type === 'error'
            ? XCircle
            : t.type === 'warning'
            ? AlertTriangle
            : Info;
        return (
          <div
            key={t.id}
            className={`flex items-start gap-2.5 rounded-2xl border backdrop-blur-xl px-4 py-3 text-xs font-semibold shadow-2xl ${style}`}
          >
            <Icon className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{t.message}</span>
          </div>
        );
      })}
    </div>
  );
}

function DashboardShell() {
  const {
    activeNav,
    activeRoom,
    setActiveRoom,
    houseDevices,
    inspectorOpen,
    setInspectorOpen,
    toggleKillNode,
    triggerBrokerDisconnect,
    injectDuplicate,
  } = useSmartHouse();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const visibleDevices = useMemo(() => {
    if (activeRoom === 'all') return houseDevices;
    return houseDevices.filter((d) => d.roomTab === activeRoom);
  }, [houseDevices, activeRoom]);

  const countActiveInRoom = (roomId) => {
    const list = roomId === 'all' ? houseDevices : houseDevices.filter((d) => d.roomTab === roomId);
    return list.filter(
      (d) =>
        d.online &&
        (d.confirmedValue?.state === 'ON' ||
          d.confirmedValue?.state === 'OPEN' ||
          d.confirmedValue?.state === 'UNLOCKED')
    ).length;
  };

  return (
    <div className="min-h-screen flex">
      {/* Left Collapsible Sidebar */}
      <Sidebar mobileOpen={mobileMenuOpen} onCloseMobile={() => setMobileMenuOpen(false)} />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <TopBar onOpenMobileMenu={() => setMobileMenuOpen(true)} />
        <BrokerStatusBanner />

        <main className="flex-1 px-4 lg:px-6 py-5 lg:py-6 max-w-[1600px] w-full mx-auto space-y-6">
          {/* 1. TRANG CHỦ */}
          {activeNav === 'home' && (
            <>
              <SceneBar />

              {/* Room Tabs (with active device count) */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex gap-2 overflow-x-auto lumi-pill-scroll pb-0.5">
                    {ROOM_TABS.map((tab) => {
                      const Icon = ROOM_ICONS[tab.id] || LayoutGrid;
                      const active = activeRoom === tab.id;
                      const count = countActiveInRoom(tab.id);
                      return (
                        <button
                          key={tab.id}
                          onClick={() => setActiveRoom(tab.id)}
                          className={`inline-flex items-center gap-2 shrink-0 rounded-2xl px-4 py-2 text-xs font-bold border transition-all duration-200 ${
                            active
                              ? 'bg-lumi-emerald text-white border-emerald-400 shadow-glow-emerald'
                              : 'bg-white/80 dark:bg-[#1A222D]/90 border-slate-200/80 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:border-emerald-500/40'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{tab.label}</span>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-mono ${
                              active
                                ? 'bg-white/25 text-white'
                                : 'bg-slate-200/80 dark:bg-white/[0.08] text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Quick One-Click Fault State Preview Pills for effortless demoing */}
                  <div className="hidden 2xl:flex items-center gap-1.5 text-[11px]">
                    <span className="text-slate-400 mr-1">Test nhanh lỗi:</span>
                    <button
                      onClick={() => houseDevices[0] && toggleKillNode(houseDevices[0].id)}
                      className="rounded-xl border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 px-2.5 py-1 font-semibold text-red-400 transition"
                    >
                      LWT Đèn PK
                    </button>
                    <button
                      onClick={() => triggerBrokerDisconnect(6000)}
                      className="rounded-xl border border-orange-500/35 bg-orange-500/10 hover:bg-orange-500/20 px-2.5 py-1 font-semibold text-orange-400 transition"
                    >
                      Ngắt Broker
                    </button>
                    <button
                      onClick={() => houseDevices[0] && injectDuplicate(houseDevices[0].id)}
                      className="rounded-xl border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 px-2.5 py-1 font-semibold text-sky-400 transition"
                    >
                      Duplicate
                    </button>
                  </div>
                </div>

                {/* Device Control Tiles Bento Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
                  {visibleDevices.map((dev) => (
                    <DeviceCard key={dev.id} device={dev} />
                  ))}
                </div>
              </div>

              <SensorStrip />
            </>
          )}

          {/* 2. SƠ ĐỒ PHÒNG */}
          {activeNav === 'room' && (
            <div className="space-y-5">
              <RoomMap />
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                {houseDevices.slice(0, 4).map((dev) => (
                  <DeviceCard key={dev.id} device={dev} />
                ))}
              </div>
              <SensorStrip />
            </div>
          )}

          {/* 3. GIÁM SÁT 2 NHÀ (CHỈ XEM, KHÔNG ĐIỀU KHIỂN) */}
          {activeNav === 'monitor' && <DualHouseMonitor />}

          {/* 4. GÓC NHÌN THỨ 3 — MẠNG MQTT */}
          {activeNav === 'observer' && <NetworkObserver />}

          {/* 4. TỰ ĐỘNG HÓA */}
          {activeNav === 'automation' && <AutomationPanel />}

          {/* 4. KỸ THUẬT & SỰ CỐ */}
          {activeNav === 'fault' && (
            <div className="space-y-5">
              <FaultPanel />
              <MqttInspector />
            </div>
          )}
        </main>
      </div>

      {/* Right Slide-Over MQTT Inspector Drawer (accessible from any screen!) */}
      {inspectorOpen && (
        <div className="fixed inset-0 z-40 flex justify-end">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setInspectorOpen(false)}
          />
          <div className="relative z-10 w-full max-w-[540px] h-full border-l border-white/10 shadow-2xl">
            <MqttInspector drawer onClose={() => setInspectorOpen(false)} />
          </div>
        </div>
      )}

      <LoginModal />
      <ToastStack />
    </div>
  );
}

export default function App() {
  return (
    <SmartHouseProvider>
      <DashboardShell />
    </SmartHouseProvider>
  );
}
