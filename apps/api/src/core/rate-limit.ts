import Redis from 'ioredis';

/**
 * Fixed-window rate limiter (VX-012, API-RL-01: 200 req / 10 s → 429 with Retry-After).
 *
 * SF-11: the counters live in Redis (SECURITY_ARCHITECTURE.md "Rate limits per user/IP/client (Redis …)"), so every
 * API instance and every restart share one budget per client. While Redis cannot be reached the limiter keeps
 * counting in process memory (a per-instance limit, as before) rather than refusing or slowing traffic; it says so
 * once per outage in the log.
 */
export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

export class RateLimiter {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
  ) {}

  check(key: string, nowMs = Date.now()): RateLimitDecision {
    const existing = this.buckets.get(key);
    if (!existing || nowMs >= existing.resetAt) {
      this.buckets.set(key, { count: 1, resetAt: nowMs + this.windowMs });
      if (this.buckets.size > 10_000) this.prune(nowMs);
      return { allowed: true, limit: this.maxRequests, remaining: Math.max(0, this.maxRequests - 1), retryAfterSeconds: 0 };
    }
    existing.count += 1;
    if (existing.count > this.maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000));
      return { allowed: false, limit: this.maxRequests, remaining: 0, retryAfterSeconds };
    }
    return { allowed: true, limit: this.maxRequests, remaining: this.maxRequests - existing.count, retryAfterSeconds: 0 };
  }

  private prune(nowMs: number) {
    for (const [k, v] of this.buckets) {
      if (nowMs >= v.resetAt) this.buckets.delete(k);
    }
  }
}

export interface RateLimitStore {
  check(key: string): Promise<RateLimitDecision>;
  close(): Promise<void>;
}

/** INCR the window counter, starting its expiry on the first hit; returns [count, ms left in the window]. */
const WINDOW_SCRIPT = `
local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]); ttl = tonumber(ARGV[1]) end
return {c, ttl}
`;

const KEY_PREFIX = 'vertex:rl:';

export class RedisRateLimiter implements RateLimitStore {
  private readonly redis: Redis;
  private readonly fallback: RateLimiter;
  private degraded = false;

  constructor(
    redisUrl: string,
    private readonly maxRequests: number,
    private readonly windowMs: number,
    private readonly log: { warn(obj: object, msg: string): void; info(obj: object, msg: string): void },
  ) {
    this.fallback = new RateLimiter(maxRequests, windowMs);
    this.redis = new Redis(redisUrl, {
      // Never queue or retry a request's check: if Redis is not ready, count locally now.
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      commandTimeout: 250,
      retryStrategy: (attempt) => Math.min(attempt * 200, 5000),
    });
    this.redis.on('error', (err: Error) => this.markDegraded(err.message));
    this.redis.on('ready', () => {
      if (this.degraded) this.log.info({}, 'rate_limit.redis_restored: counting in Redis again');
      this.degraded = false;
    });
  }

  /**
   * Waits (bounded) for the first connection, so a starting instance counts in Redis from its first request. Stops
   * waiting at the first connection error: a Redis that refuses connections is down, and start-up should not stall.
   */
  async ready(timeoutMs = 5000): Promise<void> {
    if (this.redis.status === 'ready') return;
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.redis.off('ready', done);
        this.redis.off('end', done);
        this.redis.off('error', done);
        resolve();
      };
      const timer = setTimeout(done, timeoutMs);
      this.redis.once('ready', done);
      this.redis.once('end', done);
      this.redis.once('error', done);
    });
    if ((this.redis.status as string) !== 'ready') this.markDegraded(`not connected at start-up (waited up to ${timeoutMs} ms)`);
  }

  async check(key: string, nowMs = Date.now()): Promise<RateLimitDecision> {
    if (this.redis.status !== 'ready') return this.fallback.check(key, nowMs);
    try {
      const [count, ttl] = (await this.redis.eval(WINDOW_SCRIPT, 1, KEY_PREFIX + key, String(this.windowMs))) as [number, number];
      if (count > this.maxRequests) {
        return { allowed: false, limit: this.maxRequests, remaining: 0, retryAfterSeconds: Math.max(1, Math.ceil(ttl / 1000)) };
      }
      return { allowed: true, limit: this.maxRequests, remaining: this.maxRequests - count, retryAfterSeconds: 0 };
    } catch (err) {
      this.markDegraded((err as Error).message);
      return this.fallback.check(key, nowMs);
    }
  }

  async close() {
    this.redis.disconnect();
  }

  private markDegraded(reason: string) {
    if (this.degraded) return;
    this.degraded = true;
    this.log.warn({ reason }, 'rate_limit.redis_unavailable: counting per instance until Redis is back');
  }
}
