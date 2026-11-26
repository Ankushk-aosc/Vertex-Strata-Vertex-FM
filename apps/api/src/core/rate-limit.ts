/**
 * Sliding/fixed-window rate limiter (VX-012, API-RL-01: 200 req / 10 s → 429 with Retry-After).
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
