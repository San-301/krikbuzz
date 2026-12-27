import { randomUUID } from 'node:crypto';
import type { createClient } from 'redis';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

export interface RateLimiter {
  consume: (key: string, limit: number, windowMs: number) => Promise<RateLimitResult>;
  close?: () => void;
}

export class MemoryRateLimiter implements RateLimiter {
  private hits = new Map<string, number[]>();
  private timer: NodeJS.Timeout | null = null;

  constructor() {
    this.timer = setInterval(() => this.cleanup(), 60_000);
    this.timer.unref?.();
  }

  private cleanup(): void {
    const cutoff = Date.now() - 10 * 60_000;
    for (const [key, timestamps] of this.hits) {
      const kept = timestamps.filter((t) => t > cutoff);
      if (kept.length === 0) this.hits.delete(key);
      else this.hits.set(key, kept);
    }
  }

  consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = (this.hits.get(key) || []).filter((t) => t > cutoff);
    if (timestamps.length >= limit) {
      this.hits.set(key, timestamps);
      const oldest = timestamps[0] ?? now;
      return Promise.resolve({
        allowed: false,
        remaining: 0,
        retryAfterMs: Math.max(1, oldest + windowMs - now),
      });
    }
    timestamps.push(now);
    this.hits.set(key, timestamps);
    return Promise.resolve({ allowed: true, remaining: limit - timestamps.length, retryAfterMs: 0 });
  }

  close(): void {
    if (this.timer) clearInterval(this.timer);
    this.hits.clear();
  }
}

const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]
redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
local count = redis.call('ZCARD', key)
if count >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retry = 1
  if oldest[2] then retry = tonumber(oldest[2]) + window - now end
  if retry < 1 then retry = 1 end
  return {0, retry}
end
redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window)
return {1, 0}
`;

/** Sliding-window limiter shared by all instances. Falls back to memory if Redis calls fail. */
export class RedisRateLimiter implements RateLimiter {
  private fallback = new MemoryRateLimiter();

  constructor(private client: ReturnType<typeof createClient>, private prefix = 'krikbuzz') {}

  async consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    try {
      const now = Date.now();
      const raw = await this.client.eval(SLIDING_WINDOW_LUA, {
        keys: [`${this.prefix}:ratelimit:${key}`],
        arguments: [String(now), String(windowMs), String(limit), `${now}-${randomUUID()}`],
      });
      const tuple = raw as unknown as [number, number];
      const allowed = Number(tuple[0]) === 1;
      const retryAfterMs = Number(tuple[1] || 0);
      return { allowed, remaining: allowed ? Math.max(0, limit - 1) : 0, retryAfterMs };
    } catch (err) {
      console.error('[ratelimit] Redis failed; using local fallback:', err instanceof Error ? err.message : err);
      return this.fallback.consume(key, limit, windowMs);
    }
  }

  close(): void {
    this.fallback.close();
  }
}
