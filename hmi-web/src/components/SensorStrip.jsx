import React from 'react';
import { Thermometer, Droplets, Sun, DoorOpen, Radio, Zap } from 'lucide-react';
import { useSmartHouse } from '../context/SmartHouseContext';

const ICON_MAP = {
  temp: { Icon: Thermometer, color: 'text-orange-400 bg-orange-500/15' },
  humidity: { Icon: Droplets, color: 'text-sky-400 bg-sky-500/15' },
  lux: { Icon: Sun, color: 'text-amber-400 bg-amber-500/15' },
  door: { Icon: DoorOpen, color: 'text-emerald-400 bg-emerald-500/15' },
  motion: { Icon: Radio, color: 'text-violet-400 bg-violet-500/15' },
  power: { Icon: Zap, color: 'text-lumi-emerald bg-emerald-500/15' },
};

function formatTimeShort(ts) {
  if (!ts) return '--:--:--';
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(
    d.getSeconds()
  ).padStart(2, '0')}`;
}

function formatSensorVal(sensor) {
  if (sensor.value === undefined || sensor.value === null) return '--';
  if (sensor.icon === 'door') return sensor.value === 'OPEN' ? 'Đang mở' : 'Đã đóng';
  if (sensor.icon === 'motion') return sensor.value === 'DETECTED' ? 'Có người' : 'Yên tĩnh';
  return `${sensor.value}${sensor.unit ? ` ${sensor.unit}` : ''}`;
}

export default function SensorStrip() {
  const { houseSensors, selectedHouseId, updateSensorOverride } = useSmartHouse();

  const toggleSecuritySensor = (sensor) => {
    if (sensor.icon === 'door') {
      updateSensorOverride(sensor.id, sensor.value === 'OPEN' ? 'CLOSED' : 'OPEN');
    } else if (sensor.icon === 'motion') {
      updateSensorOverride(sensor.id, sensor.value === 'DETECTED' ? 'CLEAR' : 'DETECTED');
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold tracking-wide text-slate-700 dark:text-slate-200">
          Cảm biến môi trường &amp; an ninh
        </h2>
        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
          QoS 0 · Retain=true · Cập nhật thực tế
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        {houseSensors.map((sensor) => {
          const meta = ICON_MAP[sensor.icon] || ICON_MAP.power;
          const Icon = meta.Icon;
          const isAlert =
            (sensor.icon === 'door' && sensor.value === 'OPEN') ||
            (sensor.icon === 'motion' && sensor.value === 'DETECTED') ||
            (sensor.icon === 'temp' && Number(sensor.value) > 30);
          const clickable = sensor.icon === 'door' || sensor.icon === 'motion';

          return (
            <div
              key={`${selectedHouseId}-${sensor.key}`}
              onClick={clickable ? () => toggleSecuritySensor(sensor) : undefined}
              title={clickable ? 'Bấm để giả lập đổi trạng thái cảm biến' : undefined}
              className={`lumi-card p-3.5 flex flex-col justify-between gap-2.5 ${
                clickable ? 'cursor-pointer lumi-card-hover' : ''
              } ${isAlert ? '!border-amber-500/45 shadow-glow-orange' : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className={`h-8 w-8 rounded-xl flex items-center justify-center ${meta.color}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-slate-400">
                  #{sensor.seq ?? 0}
                </span>
              </div>

              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  {sensor.label}
                </div>
                <div
                  className={`text-lg font-bold tracking-tight tabular-nums mt-0.5 ${
                    isAlert ? 'text-amber-500 dark:text-amber-300' : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {formatSensorVal(sensor)}
                </div>
              </div>

              <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 dark:text-slate-500 border-t border-slate-200/70 dark:border-white/[0.06] pt-2">
                <span>ts {formatTimeShort(sensor.ts)}</span>
                {clickable && <span className="text-lumi-emerald font-sans font-semibold">Bấm test</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
