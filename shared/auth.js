'use strict';

const crypto = require('crypto');

/**
 * Built-in accounts:
 * - 3 homeowner user accounts for Nhà 1 (house1)
 * - 3 homeowner user accounts for Nhà 2 (house2)
 * - 1 system maintenance engineer account with full access to both houses + QoS & Fault maintenance
 */
const USERS = [
  // Nhà 1 — Villa Thảo Điền (3 users)
  {
    username: 'nha1_bo',
    passwordHash: hashPassword('123456'),
    demoPasswordHint: '123456',
    displayName: 'Anh Minh (Chủ nhà 1)',
    role: 'user',
    roleLabel: 'Khách hàng · Nhà 1',
    houseId: 'house1',
    allowedHouses: ['house1'],
    avatar: '👨',
  },
  {
    username: 'nha1_me',
    passwordHash: hashPassword('123456'),
    demoPasswordHint: '123456',
    displayName: 'Chị Lan (Thành viên Nhà 1)',
    role: 'user',
    roleLabel: 'Khách hàng · Nhà 1',
    houseId: 'house1',
    allowedHouses: ['house1'],
    avatar: '👩',
  },
  {
    username: 'nha1_con',
    passwordHash: hashPassword('123456'),
    demoPasswordHint: '123456',
    displayName: 'Bé Nam (Thành viên Nhà 1)',
    role: 'user',
    roleLabel: 'Khách hàng · Nhà 1',
    houseId: 'house1',
    allowedHouses: ['house1'],
    avatar: '🧑',
  },

  // Nhà 2 — Villa Phú Mỹ Hưng (3 users)
  {
    username: 'nha2_bo',
    passwordHash: hashPassword('123456'),
    demoPasswordHint: '123456',
    displayName: 'Anh Hùng (Chủ nhà 2)',
    role: 'user',
    roleLabel: 'Khách hàng · Nhà 2',
    houseId: 'house2',
    allowedHouses: ['house2'],
    avatar: '👨',
  },
  {
    username: 'nha2_me',
    passwordHash: hashPassword('123456'),
    demoPasswordHint: '123456',
    displayName: 'Chị Hương (Thành viên Nhà 2)',
    role: 'user',
    roleLabel: 'Khách hàng · Nhà 2',
    houseId: 'house2',
    allowedHouses: ['house2'],
    avatar: '👩',
  },
  {
    username: 'nha2_con',
    passwordHash: hashPassword('123456'),
    demoPasswordHint: '123456',
    displayName: 'Bé An (Thành viên Nhà 2)',
    role: 'user',
    roleLabel: 'Khách hàng · Nhà 2',
    houseId: 'house2',
    allowedHouses: ['house2'],
    avatar: '🧑',
  },

  // 1 Maintenance Engineer (both houses + QoS + telemetry + fault injection)
  {
    username: 'kysu',
    passwordHash: hashPassword('admin123'),
    demoPasswordHint: 'admin123',
    displayName: 'Kỹ sư Bảo trì Hệ thống',
    role: 'engineer',
    roleLabel: 'Kỹ sư · Bảo trì 2 nhà',
    houseId: 'house1', // default selected house; can freely switch to house2
    allowedHouses: ['house1', 'house2'],
    avatar: '🛠️',
  },
];

function hashPassword(plain) {
  return crypto.createHash('sha256').update(`smarthouse_salt_v1:${plain}`).digest('hex');
}

function sanitizeUser(u) {
  return {
    username: u.username,
    displayName: u.displayName,
    role: u.role,
    roleLabel: u.roleLabel,
    houseId: u.houseId,
    allowedHouses: u.allowedHouses,
    avatar: u.avatar,
  };
}

class SessionManager {
  constructor() {
    this.sessions = new Map(); // token -> { user, createdAt, expiresAt }
    this.ttlMs = 12 * 60 * 60 * 1000; // 12h
  }

  login(username, password) {
    const cleanUser = String(username || '').trim().toLowerCase();
    const record = USERS.find((u) => u.username === cleanUser);
    if (!record) return null;
    if (record.passwordHash !== hashPassword(String(password || ''))) return null;

    const token = crypto.randomBytes(24).toString('hex');
    const safeUser = sanitizeUser(record);
    this.sessions.set(token, {
      user: safeUser,
      createdAt: Date.now(),
      expiresAt: Date.now() + this.ttlMs,
    });
    return { token, user: safeUser };
  }

  verify(token) {
    if (!token) return null;
    const entry = this.sessions.get(token);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.sessions.delete(token);
      return null;
    }
    return entry.user;
  }

  logout(token) {
    if (token) this.sessions.delete(token);
  }

  getDemoAccountsPublicList() {
    return USERS.map((u) => ({
      username: u.username,
      password: u.demoPasswordHint,
      displayName: u.displayName,
      role: u.role,
      roleLabel: u.roleLabel,
      houseId: u.houseId,
      avatar: u.avatar,
    }));
  }
}

module.exports = { USERS, SessionManager, sanitizeUser };
