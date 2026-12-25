import React from 'react';
import { Sun, Moon, Flame, DoorOpen, Radio, Info } from 'lucide-react';
import { useSmartHouse } from '../context/SmartHouseContext';

export default function RoomMap({ compact = false }) {
  const {
    selectedHouseId,
    activeHouse,
    devices,
    sensors,
    sendCommand,
    updateSensorOverride,
    brokerConnected,
  } = useSmartHouse();

  const getDev = (key) => devices[`${selectedHouseId}/${key}`];
  const getSen = (key) => sensors[`${selectedHouseId}/${key}`]?.value;

  const light = getDev('livingroom/light');
  const fan = getDev('livingroom/fan');
  const curtain = getDev('livingroom/curtain');
  const ac = getDev('bedroom/ac');
  const kitchenLight = getDev('kitchen/light');
  const hallwayLight = getDev('hallway/light');
  const doorlock = getDev('entrance/doorlock');

  const temp = Number(getSen('livingroom/temp') ?? 27);
  const hum = getSen('livingroom/humidity') ?? 60;
  const lux = Number(getSen('livingroom/lux') ?? 320);
  const power = getSen('livingroom/power') ?? 0;
  const doorState = getSen('entrance/door') ?? 'CLOSED';
  const motionState = getSen('entrance/motion') ?? 'CLEAR';

  const isNight = lux < 150;
  const isDusk = lux >= 150 && lux < 240;

  const lightOn = light?.online && light?.confirmedValue?.state === 'ON';
  const lightBri = light?.confirmedValue?.brightness ?? 75;
  const fanOn = fan?.online && fan?.confirmedValue?.state === 'ON';
  const fanSpd = fan?.confirmedValue?.speed ?? 2;
  const curtainPos = curtain?.confirmedValue?.position ?? 80;
  const curtainPanelW = Math.round(68 - (curtainPos / 100) * 54);
  const acOn = ac?.online && ac?.confirmedValue?.state === 'ON';
  const acTemp = ac?.confirmedValue?.targetTemp ?? 25;
  const kitchenOn = kitchenLight?.online && kitchenLight?.confirmedValue?.state === 'ON';
  const hallwayOn = hallwayLight?.online && hallwayLight?.confirmedValue?.state === 'ON';
  const locked = doorlock?.confirmedValue?.state === 'LOCKED';

  const sunBeamOpacity = !isNight && curtainPos > 10 ? Math.min(0.65, (curtainPos / 100) * 0.55) : 0;

  const clickDevice = (dev) => {
    if (!dev) return;
    if (dev.type === 'doorlock') {
      sendCommand(dev.id, dev.confirmedValue?.state === 'LOCKED' ? 'UNLOCK' : 'LOCK');
    } else {
      sendCommand(dev.id, 'TOGGLE');
    }
  };

  const stateClass = (dev) => {
    if (!dev || !dev.online) return 'opacity-40 grayscale cursor-not-allowed';
    if (!brokerConnected) return 'opacity-75';
    return 'cursor-pointer hover:brightness-110 transition-all';
  };

  const badge = (dev) => {
    if (!dev || !dev.online) return 'OFFLINE (LWT)';
    if (dev.pendingCmd?.status === 'PENDING') return 'PENDING...';
    if (dev.pendingCmd?.status === 'TIMEOUT') return 'TIMEOUT!';
    return '';
  };

  return (
    <div className="lumi-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200/70 dark:border-white/[0.07]">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Sơ đồ không gian tương tác — {activeHouse.shortName}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
            <Info className="h-3.5 w-3.5 text-lumi-emerald" />
            Chạm trực tiếp vào Đèn, Quạt, Rèm, Điều hòa, Bếp hoặc Khóa cửa để điều khiển
          </p>
        </div>

        {/* Environment quick-switch pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => {
              updateSensorOverride(`${selectedHouseId}/livingroom/lux`, 420);
              updateSensorOverride(`${selectedHouseId}/livingroom/temp`, 26.5);
            }}
            className="inline-flex items-center gap-1 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-400/25 px-2.5 py-1.5 text-[11px] font-semibold text-amber-400 transition"
          >
            <Sun className="h-3.5 w-3.5" /> Ngày
          </button>
          <button
            onClick={() => updateSensorOverride(`${selectedHouseId}/livingroom/lux`, 60)}
            className="inline-flex items-center gap-1 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-400/25 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-300 transition"
          >
            <Moon className="h-3.5 w-3.5" /> Đêm
          </button>
          <button
            onClick={() => updateSensorOverride(`${selectedHouseId}/livingroom/temp`, 33.5)}
            className="inline-flex items-center gap-1 rounded-xl bg-orange-500/10 hover:bg-orange-500/20 border border-orange-400/25 px-2.5 py-1.5 text-[11px] font-semibold text-orange-400 transition"
          >
            <Flame className="h-3.5 w-3.5" /> Nóng 33.5°C
          </button>
          <button
            onClick={() => updateSensorOverride(`${selectedHouseId}/entrance/door`, doorState === 'OPEN' ? 'CLOSED' : 'OPEN')}
            className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-400/25 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-400 transition"
          >
            <DoorOpen className="h-3.5 w-3.5" /> Cửa
          </button>
          <button
            onClick={() => updateSensorOverride(`${selectedHouseId}/entrance/motion`, motionState === 'DETECTED' ? 'CLEAR' : 'DETECTED')}
            className="inline-flex items-center gap-1 rounded-xl bg-violet-500/10 hover:bg-violet-500/20 border border-violet-400/25 px-2.5 py-1.5 text-[11px] font-semibold text-violet-300 transition"
          >
            <Radio className="h-3.5 w-3.5" /> PIR
          </button>
        </div>
      </div>

      {/* Architectural SVG SmartHome Spatial View */}
      <div className={`bg-[#090F16] ${compact ? 'p-2' : 'p-3'}`}>
        <svg viewBox="0 0 980 510" className="w-full h-auto block select-none rounded-xl">
          <defs>
            <linearGradient id="rmSkyDay" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0f2f57" />
              <stop offset="55%" stopColor="#1d6fa5" />
              <stop offset="100%" stopColor="#7dd3fc" />
            </linearGradient>
            <linearGradient id="rmSkyDusk" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1e1b4b" />
              <stop offset="55%" stopColor="#7c2d12" />
              <stop offset="100%" stopColor="#f59e0b" />
            </linearGradient>
            <linearGradient id="rmSkyNight" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#020617" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
            <radialGradient id="rmAmberGlow" cx="50%" cy="35%" r="60%">
              <stop offset="0%" stopColor="#fde047" stopOpacity="0.65" />
              <stop offset="50%" stopColor="#f59e0b" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="rmLightCone" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fef08a" stopOpacity="0.52" />
              <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="rmSunBeam" x1="0" y1="0" x2="0.6" y2="1">
              <stop offset="0%" stopColor="#fef9c3" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#fef9c3" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="rmAcFlow" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.5" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="rmLawn" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0f3f2c" />
              <stop offset="100%" stopColor="#062219" />
            </linearGradient>
          </defs>

          {/* Sky backdrop */}
          <rect
            x="0"
            y="0"
            width="980"
            height="448"
            fill={isNight ? 'url(#rmSkyNight)' : isDusk ? 'url(#rmSkyDusk)' : 'url(#rmSkyDay)'}
          />
          {!isNight ? (
            <g opacity={isDusk ? 0.5 : 0.95}>
              <circle cx="878" cy="64" r="28" fill="#fde047" />
              <circle cx="878" cy="64" r="46" fill="#fde047" opacity="0.2" />
              <g fill="#ffffff" opacity="0.6">
                <ellipse cx="132" cy="60" rx="34" ry="12" />
                <ellipse cx="158" cy="54" rx="22" ry="11" />
                <ellipse cx="745" cy="86" rx="26" ry="10" />
              </g>
            </g>
          ) : (
            <g>
              <path d="M866 44 A22 22 0 1 0 888 74 A17 17 0 1 1 866 44 Z" fill="#fef08a" />
              <g fill="#e2e8f0" opacity="0.85">
                <circle cx="110" cy="46" r="1.8" />
                <circle cx="168" cy="34" r="2" />
                <circle cx="242" cy="62" r="1.4" />
                <circle cx="715" cy="40" r="2" />
                <circle cx="792" cy="70" r="1.6" />
                <circle cx="912" cy="110" r="1.8" />
              </g>
            </g>
          )}

          {/* Ground / Lawn */}
          <rect x="0" y="446" width="980" height="64" fill="url(#rmLawn)" />
          <rect x="52" y="444" width="876" height="8" rx="4" fill="#263140" />
          <polygon points="782,452 858,452 886,510 754,510" fill="#334155" opacity="0.65" />

          {/* Architectural Roof */}
          <polygon points="48,126 490,22 932,126" fill="#1E293B" stroke="#475569" strokeWidth="2.5" />
          <polygon points="88,122 490,32 892,122" fill="none" stroke="#00B86B" strokeOpacity="0.28" strokeWidth="1.5" />
          <text x="490" y="102" textAnchor="middle" fill="#cbd5e1" fontSize="13" fontWeight="700" letterSpacing="2.4">
            {activeHouse.shortName.toUpperCase()} · SMART VILLA
          </text>

          {/* Outer Frame */}
          <rect x="72" y="124" width="836" height="320" fill="#111827" stroke="#475569" strokeWidth="3" />

          {/* =================== TẦNG 2: PHÒNG NGỦ (LEFT) + NHÀ BẾP (RIGHT) =================== */}
          {/* Bedroom Background */}
          <rect x="76" y="128" width="440" height="132" fill="#172030" />
          {/* Kitchen Background */}
          <rect x="524" y="128" width="380" height="132" fill="#18222F" />
          {/* Dividers */}
          <rect x="516" y="128" width="8" height="132" fill="#334155" />
          <rect x="74" y="258" width="832" height="10" fill="#334155" />

          {/* BEDROOM */}
          <text x="94" y="149" fill="#94a3b8" fontSize="11" fontWeight="700" letterSpacing="0.8">
            PHÒNG NGỦ
          </text>
          {/* Window */}
          <rect x="108" y="162" width="96" height="58" rx="4" fill="#38bdf8" fillOpacity="0.2" stroke="#64748b" strokeWidth="1.8" />
          {/* Bed */}
          <g transform="translate(226, 198)">
            <rect x="0" y="0" width="14" height="56" rx="3" fill="#475569" />
            <rect x="14" y="26" width="136" height="22" rx="4" fill="#e2e8f0" />
            <rect x="46" y="24" width="106" height="26" rx="5" fill="#0284c7" fillOpacity="0.8" />
            <rect x="18" y="16" width="28" height="12" rx="5" fill="#f8fafc" />
          </g>
          {/* AC (clickable) */}
          <g transform="translate(432, 166)" className={stateClass(ac)} onClick={() => clickDevice(ac)}>
            {acOn && (
              <g>
                <polygon points="-44,16 44,16 74,80 -74,80" fill="url(#rmAcFlow)" />
                <path d="M-22,24 Q-30,48 -18,70" fill="none" stroke="#7dd3fc" strokeWidth="2" className="ac-wave-anim" />
                <path d="M0,24 Q-8,50 4,74" fill="none" stroke="#7dd3fc" strokeWidth="2" className="ac-wave-anim" />
                <path d="M22,24 Q14,48 26,70" fill="none" stroke="#7dd3fc" strokeWidth="2" className="ac-wave-anim" />
              </g>
            )}
            <rect x="-54" y="-18" width="108" height="34" rx="9" fill="#1E293B" stroke={acOn ? '#38BDF8' : '#64748b'} strokeWidth="2" />
            <circle cx="38" cy="-5" r="3.5" fill={acOn ? '#38BDF8' : '#475569'} />
            <text x="-8" y="-1" textAnchor="middle" fill="#f1f5f9" fontSize="11" fontWeight="700">
              {acOn ? `AC · ${acTemp}°C` : 'AC · Tắt'}
            </text>
            <text x="0" y="30" textAnchor="middle" fill="#fb923c" fontSize="10" fontWeight="700">
              {badge(ac)}
            </text>
          </g>

          {/* KITCHEN */}
          <text x="542" y="149" fill="#94a3b8" fontSize="11" fontWeight="700" letterSpacing="0.8">
            NHÀ BẾP
          </text>
          {kitchenOn && (
            <ellipse cx="660" cy="215" rx="110" ry="48" fill="url(#rmAmberGlow)" opacity={Math.max(0.35, (kitchenLight?.confirmedValue?.brightness ?? 80) / 100)} pointerEvents="none" />
          )}
          {/* Kitchen counter & island */}
          <rect x="556" y="218" width="192" height="38" rx="4" fill="#334155" />
          <rect x="552" y="212" width="200" height="8" rx="2" fill="#cbd5e1" opacity="0.7" />
          {/* Kitchen pendant light (clickable) */}
          <g transform="translate(656, 174)" className={stateClass(kitchenLight)} onClick={() => clickDevice(kitchenLight)}>
            {kitchenOn && <polygon points="-24,6 24,6 68,66 -68,66" fill="url(#rmLightCone)" pointerEvents="none" />}
            <line x1="0" y1="-46" x2="0" y2="-10" stroke="#94a3b8" strokeWidth="2" />
            <path d="M-26,4 Q0,-18 26,4 Z" fill={kitchenOn ? '#F59E0B' : '#475569'} stroke={kitchenOn ? '#FDE68A' : '#64748b'} strokeWidth="1.5" />
            <circle cx="0" cy="6" r="5" fill={kitchenOn ? '#FEF08A' : '#64748b'} />
            <text x="0" y="25" textAnchor="middle" fill="#f1f5f9" fontSize="10.5" fontWeight="700">
              {kitchenOn ? `Bếp · ${kitchenLight?.confirmedValue?.brightness ?? 90}%` : 'Đèn bếp · Tắt'}
            </text>
            <text x="0" y="38" textAnchor="middle" fill="#ef4444" fontSize="9.5" fontWeight="700">
              {badge(kitchenLight)}
            </text>
          </g>
          {/* Power & Climate Summary Card inside Kitchen Corner */}
          <g transform="translate(768, 160)">
            <rect x="0" y="0" width="118" height="72" rx="12" fill="#0B1117" fillOpacity="0.8" stroke="rgba(255,255,255,0.1)" />
            <text x="12" y="22" fill="#94a3b8" fontSize="10">Công suất tổng</text>
            <text x="12" y="46" fill="#00B86B" fontSize="18" fontWeight="800">
              {power} W
            </text>
            <text x="12" y="62" fill="#cbd5e1" fontSize="10">
              {temp}°C · {hum}%
            </text>
          </g>

          {/* =================== TẦNG 1: PHÒNG KHÁCH (LEFT) + HÀNH LANG (RIGHT) =================== */}
          <rect x="76" y="268" width="548" height="174" fill="#131B26" />
          <rect x="632" y="268" width="272" height="174" fill="#151E2B" />
          <rect x="624" y="268" width="8" height="174" fill="#334155" />

          {/* Ambient heat tint if temp > 30°C */}
          {temp > 30 && <rect x="76" y="268" width="548" height="174" fill="#EF4444" opacity="0.1" pointerEvents="none" />}
          {/* Warm chandelier room glow */}
          {lightOn && (
            <ellipse cx="326" cy="350" rx="235" ry="102" fill="url(#rmAmberGlow)" opacity={Math.max(0.28, lightBri / 100)} pointerEvents="none" />
          )}
          <text x="94" y="289" fill="#94a3b8" fontSize="11" fontWeight="700" letterSpacing="0.8">
            PHÒNG KHÁCH
          </text>

          {/* HUD inside Living Room */}
          <g transform="translate(384, 274)">
            <rect x="0" y="0" width="224" height="26" rx="8" fill="#0B1117" fillOpacity="0.82" stroke="rgba(255,255,255,0.1)" />
            <text x="12" y="17" fill="#f1f5f9" fontSize="11" fontWeight="600">
              {temp}°C · {hum}% · {lux} lx
            </text>
          </g>

          {/* Curtain & Panoramic Window (clickable) */}
          <g className={stateClass(curtain)} onClick={() => clickDevice(curtain)}>
            <rect x="104" y="304" width="136" height="82" rx="6" fill="#38bdf8" fillOpacity={isNight ? 0.08 : 0.25} stroke="#64748b" strokeWidth="2" />
            <polygon points="108,308 236,308 288,434 134,434" fill="url(#rmSunBeam)" opacity={sunBeamOpacity} pointerEvents="none" />
            <rect x="96" y="298" width="152" height="6" rx="3" fill="#94a3b8" />
            <rect x="104" y="304" width={curtainPanelW} height="82" rx="2" fill="#00B86B" fillOpacity="0.82" style={{ transition: 'width 0.35s ease' }} />
            <rect x={240 - curtainPanelW} y="304" width={curtainPanelW} height="82" rx="2" fill="#00B86B" fillOpacity="0.82" style={{ transition: 'all 0.35s ease' }} />
            <text x="172" y="402" textAnchor="middle" fill="#f1f5f9" fontSize="11" fontWeight="700">
              Rèm · {curtainPos}%
            </text>
            <text x="172" y="416" textAnchor="middle" fill="#fb923c" fontSize="10" fontWeight="700">
              {badge(curtain)}
            </text>
          </g>

          {/* Modern Sofa */}
          <g transform="translate(306, 386)" pointerEvents="none">
            <rect x="8" y="0" width="136" height="32" rx="9" fill="#334155" />
            <rect x="0" y="16" width="18" height="28" rx="5" fill="#1e293b" />
            <rect x="134" y="16" width="18" height="28" rx="5" fill="#1e293b" />
            <rect x="16" y="22" width="120" height="18" rx="4" fill="#475569" />
            <rect x="24" y="10" width="22" height="16" rx="4" fill="#00B86B" fillOpacity="0.7" />
            <rect x="106" y="10" width="22" height="16" rx="4" fill="#F59E0B" fillOpacity="0.75" />
          </g>
          {/* Plant */}
          <g pointerEvents="none">
            <rect x="572" y="406" width="24" height="26" rx="4" fill="#92400e" />
            <circle cx="584" cy="394" r="16" fill="#059669" />
            <circle cx="574" cy="400" r="10" fill="#047857" />
          </g>

          {/* Chandelier Light (clickable) */}
          <g transform="translate(326, 316)" className={stateClass(light)} onClick={() => clickDevice(light)}>
            {lightOn && (
              <polygon
                points="-22,8 22,8 92,120 -92,120"
                fill="url(#rmLightCone)"
                opacity={Math.max(0.28, lightBri / 100)}
                pointerEvents="none"
              />
            )}
            <line x1="0" y1="-48" x2="0" y2="-16" stroke="#94a3b8" strokeWidth="2.5" />
            <circle cx="0" cy="0" r="24" fill="#1A222D" stroke={lightOn ? '#F59E0B' : '#475569'} strokeWidth="2" />
            <path d="M-16,-1 Q0,-20 16,-1 Z" fill={lightOn ? '#F59E0B' : '#64748b'} />
            <circle cx="0" cy="5" r="6" fill={lightOn ? '#FEF08A' : '#475569'} />
            <text x="0" y="38" textAnchor="middle" fill="#f1f5f9" fontSize="11" fontWeight="700">
              {lightOn ? `Đèn · ${lightBri}%` : 'Đèn · Tắt'}
            </text>
            <text x="0" y="52" textAnchor="middle" fill="#ef4444" fontSize="10" fontWeight="700">
              {badge(light)}
            </text>
          </g>

          {/* Ceiling Fan (clickable) */}
          <g transform="translate(498, 338)" className={stateClass(fan)} onClick={() => clickDevice(fan)}>
            <line x1="0" y1="-70" x2="0" y2="-32" stroke="#94a3b8" strokeWidth="3" />
            <circle cx="0" cy="0" r="32" fill="#1A222D" stroke={fanOn ? '#38BDF8' : '#475569'} strokeWidth="2" />
            {fanOn && (
              <circle cx="0" cy="0" r="40" fill="none" stroke="#38BDF8" strokeWidth="1.5" strokeDasharray="6 6" opacity="0.6" />
            )}
            <g className={fanOn ? `fan-spin-${fanSpd}` : ''} style={{ transformOrigin: '0px 0px' }}>
              <ellipse cx="0" cy="-15" rx="5.5" ry="13" fill={fanOn ? '#e2e8f0' : '#64748b'} />
              <ellipse cx="15" cy="0" rx="13" ry="5.5" fill={fanOn ? '#e2e8f0' : '#64748b'} />
              <ellipse cx="0" cy="15" rx="5.5" ry="13" fill={fanOn ? '#e2e8f0' : '#64748b'} />
              <ellipse cx="-15" cy="0" rx="13" ry="5.5" fill={fanOn ? '#e2e8f0' : '#64748b'} />
              <circle cx="0" cy="0" r="6" fill={fanOn ? '#38BDF8' : '#475569'} />
            </g>
            <text x="0" y="48" textAnchor="middle" fill="#f1f5f9" fontSize="11" fontWeight="700">
              {fanOn ? `Quạt · Lv${fanSpd}` : 'Quạt · Tắt'}
            </text>
            <text x="0" y="62" textAnchor="middle" fill="#ef4444" fontSize="10" fontWeight="700">
              {badge(fan)}
            </text>
          </g>

          {/* HALLWAY & SMART ENTRANCE */}
          <text x="650" y="289" fill="#94a3b8" fontSize="11" fontWeight="700" letterSpacing="0.8">
            HÀNH LANG &amp; CỬA CHÍNH
          </text>
          {hallwayOn && (
            <ellipse cx="705" cy="345" rx="76" ry="58" fill="url(#rmAmberGlow)" opacity="0.65" pointerEvents="none" />
          )}

          {/* Hallway Light */}
          <g transform="translate(706, 306)" className={stateClass(hallwayLight)} onClick={() => clickDevice(hallwayLight)}>
            <circle cx="0" cy="0" r="18" fill="#1A222D" stroke={hallwayOn ? '#F59E0B' : '#475569'} strokeWidth="2" />
            <circle cx="0" cy="0" r="8" fill={hallwayOn ? '#FDE047' : '#64748b'} />
            <text x="0" y="31" textAnchor="middle" fill="#f1f5f9" fontSize="10" fontWeight="700">
              {hallwayOn ? 'Đèn HL: Bật' : 'Đèn HL: Tắt'}
            </text>
          </g>

          {/* PIR Motion radar waves */}
          {motionState === 'DETECTED' && (
            <g transform="translate(756, 286)" pointerEvents="none">
              <circle cx="0" cy="0" r="14" fill="none" stroke="#FB923C" strokeWidth="2" className="radar-pulse" />
              <circle cx="0" cy="0" r="24" fill="none" stroke="#FB923C" strokeWidth="1.5" className="radar-pulse" />
            </g>
          )}

          {/* Wooden Door Leaf */}
          <g transform="translate(788, 314)">
            <rect x="0" y="0" width="76" height="128" rx="4" fill="#020617" stroke="#64748b" strokeWidth="2.5" />
            <g
              style={{
                transformOrigin: '0px 64px',
                transform: doorState === 'OPEN' ? 'scaleX(0.32)' : 'scaleX(1)',
                transition: 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <rect x="3" y="3" width="70" height="122" rx="2" fill="#7c3d12" stroke="#b45309" strokeWidth="1.5" />
              <rect x="13" y="14" width="50" height="36" rx="3" fill="#5c2d0c" />
              <rect x="13" y="62" width="50" height="46" rx="3" fill="#5c2d0c" />
              <rect x="53" y="54" width="12" height="26" rx="3" fill="#0f172a" stroke="#94a3b8" strokeWidth="1" />
              <circle cx="59" cy="61" r="3" fill={locked ? '#00B86B' : '#EF4444'} />
            </g>
          </g>

          {/* Door Lock Clickable Control Pill */}
          <g transform="translate(706, 392)" className={stateClass(doorlock)} onClick={() => clickDevice(doorlock)}>
            <rect
              x="-52"
              y="-24"
              width="104"
              height="48"
              rx="12"
              fill="#1A222D"
              stroke={locked ? '#00B86B' : '#EF4444'}
              strokeWidth="2"
            />
            <text x="0" y="-2" textAnchor="middle" fill={locked ? '#10B981' : '#EF4444'} fontSize="11.5" fontWeight="800">
              {locked ? '🔒 ĐÃ KHÓA' : '🔓 ĐÃ MỞ'}
            </text>
            <text x="0" y="14" textAnchor="middle" fill="#cbd5e1" fontSize="9.5">
              Cửa: {doorState === 'OPEN' ? 'Mở' : 'Đóng'}
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}
