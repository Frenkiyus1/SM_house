'use strict';

const PREFIX = 'smarthouse';

const HOUSES = [
  {
    id: 'house1',
    name: 'Nhà 1 — Villa Thảo Điền',
    shortName: 'Nhà 1',
    address: '12 Nguyễn Văn Hưởng, TP. Thủ Đức',
    accent: '#38bdf8',
  },
  {
    id: 'house2',
    name: 'Nhà 2 — Villa Phú Mỹ Hưng',
    shortName: 'Nhà 2',
    address: '88 Nguyễn Đức Cảnh, Quận 7',
    accent: '#a855f7',
  },
];

const DEVICE_TEMPLATES = [
  {
    key: 'livingroom/light',
    room: 'livingroom',
    roomLabel: 'Phòng khách',
    device: 'light',
    label: 'Đèn phòng khách',
    type: 'light',
    powerWatts: 45,
    initialValue: { state: 'ON', brightness: 75 },
  },
  {
    key: 'livingroom/fan',
    room: 'livingroom',
    roomLabel: 'Phòng khách',
    device: 'fan',
    label: 'Quạt trần phòng khách',
    type: 'fan',
    powerWatts: 120,
    initialValue: { state: 'OFF', speed: 2 },
  },
  {
    key: 'livingroom/curtain',
    room: 'livingroom',
    roomLabel: 'Phòng khách',
    device: 'curtain',
    label: 'Rèm cửa tự động',
    type: 'curtain',
    powerWatts: 25,
    initialValue: { state: 'OPEN', position: 80 },
  },
  {
    key: 'bedroom/ac',
    room: 'bedroom',
    roomLabel: 'Phòng ngủ',
    device: 'ac',
    label: 'Điều hòa phòng ngủ',
    type: 'ac',
    powerWatts: 850,
    initialValue: { state: 'OFF', targetTemp: 25 },
  },
  {
    key: 'kitchen/light',
    room: 'kitchen',
    roomLabel: 'Nhà bếp',
    device: 'light',
    label: 'Đèn đảo bếp',
    type: 'light',
    powerWatts: 36,
    initialValue: { state: 'OFF', brightness: 90 },
  },
  {
    key: 'entrance/doorlock',
    room: 'entrance',
    roomLabel: 'Hành lang & Cửa chính',
    device: 'doorlock',
    label: 'Khóa cửa thông minh',
    type: 'doorlock',
    powerWatts: 8,
    initialValue: { state: 'LOCKED' },
  },
  {
    key: 'hallway/light',
    room: 'hallway',
    roomLabel: 'Hành lang',
    device: 'light',
    label: 'Đèn cảm ứng hành lang',
    type: 'light',
    powerWatts: 18,
    initialValue: { state: 'OFF', brightness: 60 },
  },
];

const SENSOR_TEMPLATES = [
  { key: 'livingroom/temp', room: 'livingroom', metric: 'temp', label: 'Nhiệt độ phòng khách', unit: '°C', ownerKey: 'livingroom/fan' },
  { key: 'livingroom/humidity', room: 'livingroom', metric: 'humidity', label: 'Độ ẩm phòng khách', unit: '%', ownerKey: 'livingroom/fan' },
  { key: 'livingroom/lux', room: 'livingroom', metric: 'lux', label: 'Ánh sáng (Lux)', unit: 'lux', ownerKey: 'livingroom/light' },
  { key: 'livingroom/power', room: 'livingroom', metric: 'power', label: 'Công suất tiêu thụ', unit: 'W', ownerKey: 'livingroom/light' },
  { key: 'entrance/door', room: 'entrance', metric: 'door', label: 'Cảm biến cửa chính', unit: '', ownerKey: 'entrance/doorlock' },
  { key: 'entrance/motion', room: 'entrance', metric: 'motion', label: 'Cảm biến chuyển động', unit: '', ownerKey: 'entrance/doorlock' },
  { key: 'bedroom/temp', room: 'bedroom', metric: 'temp', label: 'Nhiệt độ phòng ngủ', unit: '°C', ownerKey: 'bedroom/ac' },
];

// Full expanded device & sensor lists across all houses
const DEVICES = [];
const SENSORS = [];

for (const house of HOUSES) {
  for (const tpl of DEVICE_TEMPLATES) {
    DEVICES.push({
      ...tpl,
      id: `${house.id}/${tpl.key}`,
      houseId: house.id,
      houseName: house.shortName,
      initialValue: JSON.parse(JSON.stringify(tpl.initialValue)),
    });
  }
  for (const stpl of SENSOR_TEMPLATES) {
    SENSORS.push({
      ...stpl,
      id: `${house.id}/${stpl.key}`,
      houseId: house.id,
      ownerNode: `${house.id}/${stpl.ownerKey}`,
    });
  }
}

const topics = {
  cmd: (houseId, room, device) => `${PREFIX}/${houseId}/${room}/${device}/cmd`,
  state: (houseId, room, device) => `${PREFIX}/${houseId}/${room}/${device}/state`,
  status: (houseId, room, device) => `${PREFIX}/${houseId}/${room}/${device}/status`,
  sensor: (houseId, room, metric) => `${PREFIX}/${houseId}/${room}/sensors/${metric}`,
  houseWildcard: (houseId) => `${PREFIX}/${houseId}/#`,
  sysEvents: () => `${PREFIX}/_sys/events`,
  sysEpoch: () => `${PREFIX}/_sys/epoch`,
  sysQos: () => `${PREFIX}/_sys/qos`,
  allWildcard: () => `${PREFIX}/#`,
};

const DEFAULT_QOS_POLICY = {
  cmd: { qos: 1, retain: false },
  state: { qos: 1, retain: true },
  status: { qos: 1, retain: true },
  sensor: { qos: 0, retain: true },
  sysEvents: { qos: 0, retain: false },
  sysEpoch: { qos: 1, retain: true },
  sysQos: { qos: 1, retain: true },
};

function parseTopic(topic) {
  const parts = String(topic || '').split('/');
  if (parts[0] !== PREFIX) return null;
  if (parts[1] === '_sys') {
    return { kind: 'sys', channel: parts[2] };
  }
  const houseId = parts[1];
  if (!HOUSES.some((h) => h.id === houseId)) return { kind: 'unknown', parts };
  if (parts[3] === 'sensors' && parts[4]) {
    return {
      kind: 'sensor',
      houseId,
      room: parts[2],
      metric: parts[4],
      key: `${parts[2]}/${parts[4]}`,
      id: `${houseId}/${parts[2]}/${parts[4]}`,
    };
  }
  if (parts.length === 5 && ['cmd', 'state', 'status'].includes(parts[4])) {
    return {
      kind: parts[4],
      houseId,
      room: parts[2],
      device: parts[3],
      key: `${parts[2]}/${parts[3]}`,
      id: `${houseId}/${parts[2]}/${parts[3]}`,
    };
  }
  return { kind: 'unknown', parts };
}

module.exports = {
  PREFIX,
  HOUSES,
  DEVICE_TEMPLATES,
  SENSOR_TEMPLATES,
  DEVICES,
  SENSORS,
  topics,
  QOS_POLICY: DEFAULT_QOS_POLICY,
  DEFAULT_QOS_POLICY,
  parseTopic,
};
