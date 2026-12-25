'use strict';

/**
 * O(1) LRU Cache with per-entry TTL for MQTT command idempotency / deduplication.
 */
class LRUCacheTTL {
  constructor(options = {}) {
    this.maxSize = options.maxSize ?? 500;
    this.ttlMs = options.ttlMs ?? 60_000; // 60 seconds default TTL
    this.map = new Map();
    this.hits = 0;
    this.misses = 0;
    this.evictions = 0;
  }

  _isExpired(entry, now) {
    return now > entry.expiresAt;
  }

  has(key) {
    return this.get(key) !== undefined;
  }

  get(key) {
    const entry = this.map.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    const now = Date.now();
    if (this._isExpired(entry, now)) {
      this.map.delete(key);
      this.misses += 1;
      return undefined;
    }
    // Refresh recency (move to end of Map)
    this.map.delete(key);
    this.map.set(key, entry);
    this.hits += 1;
    return entry.value;
  }

  set(key, value, customTtlMs) {
    const now = Date.now();
    const ttl = customTtlMs ?? this.ttlMs;
    if (this.map.has(key)) {
      this.map.delete(key);
    }
    this.map.set(key, {
      value,
      createdAt: now,
      expiresAt: now + ttl,
    });
    if (this.map.size > this.maxSize) {
      // Evict least recently used (first entry in Map)
      const oldestKey = this.map.keys().next().value;
      this.map.delete(oldestKey);
      this.evictions += 1;
    }
  }

  pruneExpired() {
    const now = Date.now();
    let removed = 0;
    for (const [k, entry] of this.map.entries()) {
      if (this._isExpired(entry, now)) {
        this.map.delete(k);
        removed += 1;
      }
    }
    return removed;
  }

  clear() {
    this.map.clear();
  }

  stats() {
    this.pruneExpired();
    return {
      size: this.map.size,
      maxSize: this.maxSize,
      ttlMs: this.ttlMs,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
    };
  }
}

module.exports = { LRUCacheTTL };
