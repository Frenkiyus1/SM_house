import React, { useState } from 'react';
import { Home, LogOut, Sparkles, Moon, Clapperboard } from 'lucide-react';
import { SCENES } from '../data/mockConfig';
import { useSmartHouse } from '../context/SmartHouseContext';

const SCENE_ICONS = {
  home: Home,
  away: LogOut,
  relax: Sparkles,
  sleep: Moon,
  movie: Clapperboard,
};

const ACCENT_STYLES = {
  emerald: {
    active: 'border-emerald-500/60 bg-emerald-500/15 shadow-glow-emerald',
    icon: 'bg-emerald-500/20 text-emerald-400',
    ripple: 'bg-emerald-400/40',
  },
  coral: {
    active: 'border-red-500/60 bg-red-500/15 shadow-glow-coral',
    icon: 'bg-red-500/20 text-red-400',
    ripple: 'bg-red-400/40',
  },
  amber: {
    active: 'border-amber-500/60 bg-amber-500/15 shadow-glow-amber',
    icon: 'bg-amber-500/20 text-amber-400',
    ripple: 'bg-amber-400/40',
  },
  sky: {
    active: 'border-sky-500/60 bg-sky-500/15 shadow-glow-sky',
    icon: 'bg-sky-500/20 text-sky-400',
    ripple: 'bg-sky-400/40',
  },
  orange: {
    active: 'border-orange-500/60 bg-orange-500/15 shadow-glow-orange',
    icon: 'bg-orange-500/20 text-orange-400',
    ripple: 'bg-orange-400/40',
  },
};

export default function SceneBar() {
  const { selectedHouseId, sendCommand, pushToast, brokerConnected } = useSmartHouse();
  const [activeSceneId, setActiveSceneId] = useState(null);
  const [ripples, setRipples] = useState({});

  const triggerScene = (scene, e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const key = Date.now();
    setRipples((prev) => ({ ...prev, [scene.id]: { x, y, key } }));
    setTimeout(() => {
      setRipples((prev) => {
        if (prev[scene.id]?.key !== key) return prev;
        const copy = { ...prev };
        delete copy[scene.id];
        return copy;
      });
    }, 620);

    setActiveSceneId(scene.id);
    scene.actions.forEach(([devKey, action, val], idx) => {
      setTimeout(() => {
        sendCommand(`${selectedHouseId}/${devKey}`, action, val);
      }, idx * 80);
    });

    pushToast(
      brokerConnected
        ? `✨ Đã kích hoạt ngữ cảnh "${scene.label}"`
        : `📥 Đã đưa ngữ cảnh "${scene.label}" vào hàng đợi`,
      brokerConnected ? 'success' : 'warning'
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold tracking-wide text-slate-700 dark:text-slate-200 flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-lumi-emerald" />
          Ngữ cảnh nhanh
        </h2>
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          Chạm để gửi chuỗi lệnh tự động
        </span>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-1 lumi-pill-scroll snap-x snap-mandatory">
        {SCENES.map((scene) => {
          const Icon = SCENE_ICONS[scene.id] || Sparkles;
          const style = ACCENT_STYLES[scene.accent] || ACCENT_STYLES.emerald;
          const isActive = activeSceneId === scene.id;
          const ripple = ripples[scene.id];

          return (
            <button
              key={scene.id}
              onClick={(e) => triggerScene(scene, e)}
              className={`relative overflow-hidden snap-start shrink-0 flex items-center gap-3.5 px-4 py-3.5 min-w-[205px] rounded-2xl border text-left transition-all duration-300 backdrop-blur-md active:scale-[0.97] ${
                isActive
                  ? style.active
                  : 'bg-white/85 dark:bg-[#1A222D]/90 border-slate-200/80 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20'
              }`}
            >
              {ripple && (
                <span
                  key={ripple.key}
                  style={{ left: ripple.x - 24, top: ripple.y - 24 }}
                  className={`pointer-events-none absolute h-12 w-12 rounded-full animate-ripple ${style.ripple}`}
                />
              )}
              <div className={`h-11 w-11 rounded-2xl flex items-center justify-center shrink-0 transition-transform duration-300 ${style.icon}`}>
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white truncate">{scene.label}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
                  {scene.desc}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
