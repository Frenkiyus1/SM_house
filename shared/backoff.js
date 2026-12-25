'use strict';

/**
 * Exponential Backoff with Jitter (prevents reconnect storms / thundering herd).
 */
class ExponentialBackoff {
  constructor(options = {}) {
    this.baseMs = options.baseMs ?? 1000;
    this.factor = options.factor ?? 2;
    this.maxMs = options.maxMs ?? 15000;
    this.jitterRatio = options.jitterRatio ?? 0.35; // +/- 35% jitter around exponential delay
    this.attempt = 0;
  }

  next() {
    this.attempt += 1;
    const rawDelayMs = Math.min(this.maxMs, this.baseMs * Math.pow(this.factor, this.attempt - 1));
    const maxJitter = rawDelayMs * this.jitterRatio;
    const jitterMs = Math.round((Math.random() * 2 - 1) * maxJitter);
    const delayMs = Math.max(250, Math.min(this.maxMs, Math.round(rawDelayMs + jitterMs)));
    return {
      attempt: this.attempt,
      rawDelayMs: Math.round(rawDelayMs),
      jitterMs,
      delayMs,
    };
  }

  reset() {
    this.attempt = 0;
  }
}

module.exports = { ExponentialBackoff };
