'use strict';

const { HOUSES } = require('../shared/topics');

/**
 * Multi-House Automation Rule Engine with Anti-Spam Cooldown (>= 10s default).
 * Each house maintains independent rules, thresholds, cooldown timers & counters.
 */
class AutomationRuleEngine {
  constructor(options) {
    this.publishCommand = options.publishCommand;
    this.getDeviceNode = options.getDeviceNode;
    this.emitSysEvent = options.emitSysEvent;
    this.lastSuppressedEventAt = new Map();
    this.rules = [];

    for (const h of HOUSES) {
      this.rules.push(
        {
          id: `${h.id}:auto_light_dark`,
          houseId: h.id,
          name: 'Tự bật đèn khi trời tối',
          description: `Nếu ánh sáng phòng khách (${h.shortName}) < ngưỡng lux → bật đèn phòng khách`,
          enabled: true,
          sensorId: `${h.id}/livingroom/lux`,
          operator: '<',
          threshold: 150,
          unit: 'lux',
          targetNodeId: `${h.id}/livingroom/light`,
          action: 'ON',
          desiredState: 'ON',
          cooldownMs: 10_000,
          lastTriggeredAt: 0,
          triggerCount: 0,
          suppressedCount: 0,
        },
        {
          id: `${h.id}:auto_fan_hot`,
          houseId: h.id,
          name: 'Tự bật quạt khi phòng nóng',
          description: `Nếu nhiệt độ phòng khách (${h.shortName}) > ngưỡng °C → bật quạt phòng khách`,
          enabled: true,
          sensorId: `${h.id}/livingroom/temp`,
          operator: '>',
          threshold: 30,
          unit: '°C',
          targetNodeId: `${h.id}/livingroom/fan`,
          action: 'ON',
          desiredState: 'ON',
          cooldownMs: 10_000,
          lastTriggeredAt: 0,
          triggerCount: 0,
          suppressedCount: 0,
        },
        {
          id: `${h.id}:auto_light_motion`,
          houseId: h.id,
          name: 'Cảm biến chuyển động bật đèn',
          description: `Nếu phát hiện chuyển động ở cửa (${h.shortName}) khi lux < 220 → bật đèn phòng khách`,
          enabled: true,
          sensorId: `${h.id}/entrance/motion`,
          operator: '==',
          threshold: 'DETECTED',
          unit: '',
          targetNodeId: `${h.id}/livingroom/light`,
          action: 'ON',
          desiredState: 'ON',
          cooldownMs: 10_000,
          lastTriggeredAt: 0,
          triggerCount: 0,
          suppressedCount: 0,
        }
      );
    }
  }

  evaluate(sensorReadings, onlyHouseId = null) {
    const now = Date.now();
    for (const rule of this.rules) {
      if (!rule.enabled) continue;
      if (onlyHouseId && rule.houseId !== onlyHouseId) continue;

      const reading = sensorReadings[rule.sensorId];
      if (reading === undefined || reading === null) continue;

      let conditionMet = false;
      if (rule.operator === '<') conditionMet = Number(reading) < Number(rule.threshold);
      else if (rule.operator === '>') conditionMet = Number(reading) > Number(rule.threshold);
      else if (rule.operator === '==') conditionMet = String(reading) === String(rule.threshold);

      if (conditionMet && rule.id.endsWith(':auto_light_motion')) {
        const lux = Number(sensorReadings[`${rule.houseId}/livingroom/lux`] ?? 500);
        if (lux >= 220) conditionMet = false;
      }

      if (!conditionMet) continue;

      const targetNode = this.getDeviceNode(rule.targetNodeId);
      if (!targetNode || !targetNode.connected || targetNode.killed) continue;
      if (targetNode.value?.state === rule.desiredState) continue;

      const elapsed = now - rule.lastTriggeredAt;
      if (rule.lastTriggeredAt > 0 && elapsed < rule.cooldownMs) {
        rule.suppressedCount += 1;
        const remainSec = ((rule.cooldownMs - elapsed) / 1000).toFixed(1);
        const lastLog = this.lastSuppressedEventAt.get(rule.id) || 0;
        if (now - lastLog >= 2000) {
          this.lastSuppressedEventAt.set(rule.id, now);
          this.emitSysEvent({
            type: 'RULE_COOLDOWN_BLOCKED',
            houseId: rule.houseId,
            deviceId: rule.targetNodeId,
            ruleId: rule.id,
            detail: `[${rule.houseId}] Rule "${rule.name}" blocked by cooldown (${remainSec}s left, blocked=${rule.suppressedCount})`,
          });
        }
        continue;
      }

      rule.lastTriggeredAt = now;
      rule.triggerCount += 1;
      const msgId = `rule-${rule.id.replace(':', '-')}-${now}`;
      this.publishCommand(rule.targetNodeId, {
        msg_id: msgId,
        ts: now,
        action: rule.action,
        source: `rule:${rule.id}`,
      });

      this.emitSysEvent({
        type: 'RULE_TRIGGERED',
        houseId: rule.houseId,
        deviceId: rule.targetNodeId,
        ruleId: rule.id,
        msg_id: msgId,
        detail: `[${rule.houseId}] Rule "${rule.name}" triggered (${rule.sensorId}=${reading}) -> ${rule.targetNodeId} ${rule.action}`,
      });
    }
  }

  updateRule(ruleId, patch) {
    const rule = this.rules.find((r) => r.id === ruleId);
    if (!rule) return null;
    if (typeof patch.enabled === 'boolean') rule.enabled = patch.enabled;
    if (patch.threshold !== undefined && rule.operator !== '==') {
      const n = Number(patch.threshold);
      if (Number.isFinite(n)) rule.threshold = n;
    }
    if (patch.cooldownMs !== undefined) {
      const c = Number(patch.cooldownMs);
      if (Number.isFinite(c)) rule.cooldownMs = Math.max(5000, Math.min(120_000, c));
    }
    return this._formatRule(rule);
  }

  _formatRule(rule) {
    const now = Date.now();
    const cooldownRemainingMs =
      rule.lastTriggeredAt > 0 ? Math.max(0, rule.cooldownMs - (now - rule.lastTriggeredAt)) : 0;
    return {
      ...rule,
      cooldownRemainingMs,
      inCooldown: cooldownRemainingMs > 0,
    };
  }

  getRules(houseId = null) {
    return this.rules
      .filter((r) => !houseId || r.houseId === houseId)
      .map((r) => this._formatRule(r));
  }
}

module.exports = { AutomationRuleEngine };
