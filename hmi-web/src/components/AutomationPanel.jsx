import React, { useEffect, useState } from 'react';
import { Bot, ShieldCheck, Timer, Zap, Sun, Thermometer } from 'lucide-react';
import { useSmartHouse } from '../context/SmartHouseContext';

export default function AutomationPanel() {
  const { houseRules, sensors, selectedHouseId, updateRule, updateSensorOverride } = useSmartHouse();
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 300);
    return () => clearInterval(t);
  }, []);

  const curTemp = Number(sensors[`${selectedHouseId}/livingroom/temp`]?.value ?? 27);
  const curLux = Number(sensors[`${selectedHouseId}/livingroom/lux`]?.value ?? 320);

  return (
    <div className="space-y-5">
      {/* Interactive Threshold Simulator */}
      <div className="lumi-card p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Bot className="h-5 w-5 text-lumi-emerald" />
            Thử nghiệm cảm biến &amp; Rule Engine (Cooldown chống spam)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Kéo ánh sáng &lt; 150 lux hoặc nhiệt độ &gt; 30°C để kiểm tra tự động kích hoạt và bộ đếm Cooldown 10s
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/70 dark:bg-[#111827]/70 p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="flex items-center gap-1.5 text-amber-400">
                <Sun className="h-4 w-4" /> Ánh sáng phòng khách
              </span>
              <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">{curLux} lux</span>
            </div>
            <input
              type="range"
              min="20"
              max="550"
              step="10"
              value={curLux}
              onChange={(e) => updateSensorOverride(`${selectedHouseId}/livingroom/lux`, Number(e.target.value))}
              style={{
                '--thumb-color': '#F59E0B',
                background: `linear-gradient(to right, #F59E0B ${((curLux - 20) / 530) * 100}%, rgba(148,163,184,0.22) ${((curLux - 20) / 530) * 100}%)`,
              }}
              className="lumi-slider"
            />
          </div>

          <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/70 dark:bg-[#111827]/70 p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="flex items-center gap-1.5 text-orange-400">
                <Thermometer className="h-4 w-4" /> Nhiệt độ phòng khách
              </span>
              <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">{curTemp}°C</span>
            </div>
            <input
              type="range"
              min="20"
              max="36"
              step="0.5"
              value={curTemp}
              onChange={(e) => updateSensorOverride(`${selectedHouseId}/livingroom/temp`, Number(e.target.value))}
              style={{
                '--thumb-color': '#FB923C',
                background: `linear-gradient(to right, #FB923C ${((curTemp - 20) / 16) * 100}%, rgba(148,163,184,0.22) ${((curTemp - 20) / 16) * 100}%)`,
              }}
              className="lumi-slider"
            />
          </div>
        </div>
      </div>

      {/* Rules Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {houseRules.map((rule) => {
          const remainMs =
            rule.lastTriggeredAt > 0 ? Math.max(0, rule.cooldownMs - (now - rule.lastTriggeredAt)) : 0;
          const pct = remainMs > 0 ? Math.min(100, (remainMs / rule.cooldownMs) * 100) : 0;

          return (
            <div
              key={rule.id}
              className={`lumi-card p-5 flex flex-col justify-between gap-4 ${
                remainMs > 0 ? '!border-orange-400/50 shadow-glow-orange' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">{rule.name}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {rule.description}
                  </p>
                </div>
                <button
                  onClick={() => updateRule(rule.id, { enabled: !rule.enabled })}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    rule.enabled ? 'bg-lumi-emerald' : 'bg-slate-400 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      rule.enabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    <Timer className="h-3.5 w-3.5 text-orange-400" />
                    {remainMs > 0 ? `Đang Cooldown: ${(remainMs / 1000).toFixed(1)}s` : `Cooldown: ${rule.cooldownMs / 1000}s`}
                  </span>
                  <span className="font-mono text-[11px] font-bold text-lumi-emerald">
                    {remainMs > 0 ? 'KHÓA LẶP' : 'SẴN SÀNG'}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                  <div
                    style={{ width: `${pct}%` }}
                    className="h-full bg-gradient-to-r from-orange-400 to-lumi-emerald transition-all duration-200"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono pt-2.5 border-t border-slate-200/70 dark:border-white/[0.07]">
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <Zap className="h-3 w-3" /> Kích hoạt: {rule.triggerCount || 0}
                </span>
                <span className="inline-flex items-center gap-1 text-orange-400">
                  <ShieldCheck className="h-3 w-3" /> Chặn spam: {rule.suppressedCount || 0}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
