export const HOUSES = [
  {
    id: 'house1',
    name: 'Nhà của tôi — Villa Thảo Điền',
    shortName: 'Nhà 1',
    address: '12 Nguyễn Văn Hưởng, TP. Thủ Đức',
  },
  {
    id: 'house2',
    name: 'Villa Phú Mỹ Hưng',
    shortName: 'Nhà 2',
    address: '88 Nguyễn Đức Cảnh, Quận 7',
  },
];

export const ROOM_TABS = [
  { id: 'all', label: 'Tất cả phòng', shortLabel: 'Tất cả' },
  { id: 'livingroom', label: 'Phòng khách', shortLabel: 'P. Khách' },
  { id: 'bedroom', label: 'Phòng ngủ', shortLabel: 'P. Ngủ' },
  { id: 'kitchen', label: 'Nhà bếp', shortLabel: 'Nhà bếp' },
  { id: 'hallway', label: 'Hành lang', shortLabel: 'Hành lang' },
];

export const DEVICE_TEMPLATES = [
  {
    key: 'livingroom/light',
    roomTab: 'livingroom',
    room: 'livingroom',
    device: 'light',
    label: 'Đèn phòng khách',
    subtitle: 'Đèn chùm âm trần · Dimmer',
    type: 'light',
    powerWatts: 45,
    initialValue: { state: 'ON', brightness: 75 },
  },
  {
    key: 'livingroom/fan',
    roomTab: 'livingroom',
    room: 'livingroom',
    device: 'fan',
    label: 'Quạt trần phòng khách',
    subtitle: 'DC Inverter · 3 cấp gió',
    type: 'fan',
    powerWatts: 120,
    initialValue: { state: 'ON', speed: 2 },
  },
  {
    key: 'livingroom/curtain',
    roomTab: 'livingroom',
    room: 'livingroom',
    device: 'curtain',
    label: 'Rèm cửa tự động',
    subtitle: 'Động cơ đôi · Điều khiển %',
    type: 'curtain',
    powerWatts: 25,
    initialValue: { state: 'OPEN', position: 80 },
  },
  {
    key: 'bedroom/ac',
    roomTab: 'bedroom',
    room: 'bedroom',
    device: 'ac',
    label: 'Điều hòa phòng ngủ',
    subtitle: 'Inverter Dual Cool · 16–30°C',
    type: 'ac',
    powerWatts: 850,
    initialValue: { state: 'ON', targetTemp: 25, fanSpeed: 2 },
  },
  {
    key: 'kitchen/light',
    roomTab: 'kitchen',
    room: 'kitchen',
    device: 'light',
    label: 'Đèn đảo bếp',
    subtitle: 'LED Warm White · Dimmer',
    type: 'light',
    powerWatts: 36,
    initialValue: { state: 'OFF', brightness: 90 },
  },
  {
    key: 'entrance/doorlock',
    roomTab: 'hallway',
    room: 'entrance',
    device: 'doorlock',
    label: 'Khóa cửa thông minh',
    subtitle: 'Vân tay · Mã số · Xác nhận kép',
    type: 'doorlock',
    powerWatts: 8,
    initialValue: { state: 'LOCKED' },
  },
  {
    key: 'hallway/light',
    roomTab: 'hallway',
    room: 'hallway',
    device: 'light',
    label: 'Đèn cảm ứng hành lang',
    subtitle: 'LED dẫn hướng · Tự động',
    type: 'light',
    powerWatts: 18,
    initialValue: { state: 'ON', brightness: 60 },
  },
];

export const SENSOR_TEMPLATES = [
  { key: 'livingroom/temp', room: 'livingroom', metric: 'temp', label: 'Nhiệt độ PK', unit: '°C', icon: 'temp' },
  { key: 'livingroom/humidity', room: 'livingroom', metric: 'humidity', label: 'Độ ẩm không khí', unit: '%', icon: 'humidity' },
  { key: 'livingroom/lux', room: 'livingroom', metric: 'lux', label: 'Ánh sáng (Lux)', unit: 'lux', icon: 'lux' },
  { key: 'entrance/door', room: 'entrance', metric: 'door', label: 'Cảm biến cửa', unit: '', icon: 'door' },
  { key: 'entrance/motion', room: 'entrance', metric: 'motion', label: 'Chuyển động PIR', unit: '', icon: 'motion' },
  { key: 'livingroom/power', room: 'livingroom', metric: 'power', label: 'Công suất tổng', unit: 'W', icon: 'power' },
];

export const SCENES = [
  {
    id: 'home',
    label: 'Về nhà',
    desc: 'Bật đèn sáng 85% · Mở rèm · Quạt mát',
    accent: 'emerald',
    actions: [
      ['livingroom/light', 'SET_BRIGHTNESS', 85],
      ['livingroom/curtain', 'OPEN'],
      ['livingroom/fan', 'ON'],
      ['hallway/light', 'SET_BRIGHTNESS', 70],
    ],
  },
  {
    id: 'away',
    label: 'Ra ngoài',
    desc: 'Tắt hết điện · Đóng rèm · Khóa cửa',
    accent: 'coral',
    actions: [
      ['livingroom/light', 'OFF'],
      ['livingroom/fan', 'OFF'],
      ['livingroom/curtain', 'CLOSE'],
      ['bedroom/ac', 'OFF'],
      ['kitchen/light', 'OFF'],
      ['hallway/light', 'OFF'],
      ['entrance/doorlock', 'LOCK'],
    ],
  },
  {
    id: 'relax',
    label: 'Thư giãn',
    desc: 'Đèn ấm 45% · Rèm hé 40% · Gió nhẹ',
    accent: 'amber',
    actions: [
      ['livingroom/light', 'SET_BRIGHTNESS', 45],
      ['livingroom/curtain', 'SET_POSITION', 40],
      ['livingroom/fan', 'SET_SPEED', 1],
      ['kitchen/light', 'SET_BRIGHTNESS', 30],
    ],
  },
  {
    id: 'sleep',
    label: 'Đi ngủ',
    desc: 'Tắt đèn · Khóa cửa · Điều hòa 25°C',
    accent: 'sky',
    actions: [
      ['livingroom/light', 'OFF'],
      ['livingroom/fan', 'OFF'],
      ['livingroom/curtain', 'CLOSE'],
      ['kitchen/light', 'OFF'],
      ['hallway/light', 'SET_BRIGHTNESS', 15],
      ['entrance/doorlock', 'LOCK'],
      ['bedroom/ac', 'SET_TEMP', 25],
    ],
  },
  {
    id: 'movie',
    label: 'Xem phim',
    desc: 'Đóng rèm kín · Đèn dịu 20% · Quạt êm',
    accent: 'orange',
    actions: [
      ['livingroom/curtain', 'CLOSE'],
      ['livingroom/light', 'SET_BRIGHTNESS', 20],
      ['livingroom/fan', 'SET_SPEED', 1],
      ['kitchen/light', 'OFF'],
    ],
  },
];

export const DEFAULT_RULES = (houseId) => [
  {
    id: `${houseId}:auto_light_dark`,
    houseId,
    name: 'Tự bật đèn khi trời tối',
    description: 'Khi cảm biến ánh sáng phòng khách < 150 lux → tự động bật Đèn phòng khách',
    enabled: true,
    sensorId: `${houseId}/livingroom/lux`,
    operator: '<',
    threshold: 150,
    unit: 'lux',
    targetNodeId: `${houseId}/livingroom/light`,
    action: 'ON',
    cooldownMs: 10000,
    lastTriggeredAt: 0,
    triggerCount: 0,
    suppressedCount: 0,
  },
  {
    id: `${houseId}:auto_fan_hot`,
    houseId,
    name: 'Tự bật quạt khi trời nóng',
    description: 'Khi nhiệt độ phòng khách > 30°C → tự động bật Quạt trần',
    enabled: true,
    sensorId: `${houseId}/livingroom/temp`,
    operator: '>',
    threshold: 30,
    unit: '°C',
    targetNodeId: `${houseId}/livingroom/fan`,
    action: 'ON',
    cooldownMs: 10000,
    lastTriggeredAt: 0,
    triggerCount: 0,
    suppressedCount: 0,
  },
  {
    id: `${houseId}:auto_light_motion`,
    houseId,
    name: 'Cảm biến chuyển động bật đèn hành lang',
    description: 'Phát hiện người đi qua hành lang khi lux < 220 → bật đèn phòng khách / hành lang',
    enabled: true,
    sensorId: `${houseId}/entrance/motion`,
    operator: '==',
    threshold: 'DETECTED',
    unit: '',
    targetNodeId: `${houseId}/hallway/light`,
    action: 'ON',
    cooldownMs: 10000,
    lastTriggeredAt: 0,
    triggerCount: 0,
    suppressedCount: 0,
  },
];

export const DEFAULT_QOS_POLICY = {
  cmd: { qos: 1, retain: false },
  state: { qos: 1, retain: true },
  sensor: { qos: 0, retain: true },
  status: { qos: 1, retain: true },
};

export function createInitialDevices(houses = HOUSES) {
  const map = {};
  const now = Date.now();
  for (const h of houses) {
    for (const tpl of DEVICE_TEMPLATES) {
      const id = `${h.id}/${tpl.key}`;
      map[id] = {
        ...tpl,
        id,
        houseId: h.id,
        online: true,
        lwtReason: null,
        statusTs: now,
        confirmedValue: { ...tpl.initialValue },
        stateTs: now,
        stateEpoch: 1,
        isStale: false,
        retainedCleared: false,
        pendingCmd: null, // { msg_id, action, value, sentAt, status: 'PENDING'|'TIMEOUT'|'FAILED', retries }
        faults: {
          flapping: false,
          delayMs: 0,
          dropAck: false,
        },
        stats: {
          cmdExecuted: 0,
          duplicateIgnored: 0,
          resubscribes: 0,
        },
      };
    }
  }
  return map;
}

export function createInitialSensors(houses = HOUSES) {
  const map = {};
  const now = Date.now();
  const baseValues = {
    house1: {
      'livingroom/temp': 27.2,
      'livingroom/humidity': 62,
      'livingroom/lux': 320,
      'livingroom/power': 185,
      'entrance/door': 'CLOSED',
      'entrance/motion': 'CLEAR',
    },
    house2: {
      'livingroom/temp': 25.8,
      'livingroom/humidity': 57,
      'livingroom/lux': 410,
      'livingroom/power': 160,
      'entrance/door': 'CLOSED',
      'entrance/motion': 'CLEAR',
    },
  };
  for (const h of houses) {
    for (const st of SENSOR_TEMPLATES) {
      const id = `${h.id}/${st.key}`;
      map[id] = {
        ...st,
        id,
        houseId: h.id,
        value: baseValues[h.id]?.[st.key] ?? '--',
        ts: now,
        seq: 1,
      };
    }
  }
  return map;
}

export function computeDevicePower(dev) {
  if (!dev || !dev.online || !dev.confirmedValue) return 0;
  const v = dev.confirmedValue;
  if (dev.type === 'light' && v.state === 'ON') {
    return Math.round(((dev.powerWatts || 40) * (v.brightness ?? 100)) / 100);
  }
  if (dev.type === 'fan' && v.state === 'ON') {
    return Math.round(((dev.powerWatts || 100) * (v.speed ?? 2)) / 3);
  }
  if (dev.type === 'ac' && v.state === 'ON') {
    const delta = Math.max(1, 30 - (v.targetTemp ?? 25));
    return Math.round(450 + delta * 45);
  }
  if (dev.type === 'doorlock') return dev.powerWatts || 8;
  return 0;
}

export function computeBackoff(attempt) {
  const baseMs = 1000;
  const maxMs = 12000;
  const rawDelayMs = Math.min(maxMs, baseMs * Math.pow(2, attempt - 1));
  const jitterMs = Math.round((Math.random() * 2 - 1) * rawDelayMs * 0.3);
  const delayMs = Math.max(1000, Math.min(maxMs, rawDelayMs + jitterMs));
  return { attempt, rawDelayMs, jitterMs, delayMs };
}
