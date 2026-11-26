import { randomUUID } from 'node:crypto';
import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { RedisConnection } from 'bullmq';
import type { AppConfig } from '../config';
import { APP_CONFIG } from '../core/config.module';
import { AppError } from '../core/errors';
import { redisConnection } from '../events/events.module';

const TAKE_MESSAGE_SLOT = `
  local time = redis.call('TIME')
  local now = time[1] * 1000 + math.floor(time[2] / 1000)
  local window = tonumber(ARGV[1])
  local retryAfter = 0
  for i, key in ipairs(KEYS) do
    local limit = tonumber(ARGV[i + 1])
    redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
    local excess = redis.call('ZCARD', key) - limit
    if excess >= 0 then
      local expiry = redis.call('ZRANGE', key, excess, excess, 'WITHSCORES')
      retryAfter = math.max(retryAfter, math.ceil((tonumber(expiry[2]) + window - now) / 1000))
    end
  end
  if retryAfter > 0 then return retryAfter end
  for _, key in ipairs(KEYS) do
    redis.call('ZADD', key, now, ARGV[4])
    redis.call('PEXPIRE', key, window)
  end
  return 0
`;

/** AISEC-09. Redis keeps the rolling limit consistent across API instances. */
@Injectable()
export class AiRateLimit implements OnModuleDestroy {
  private connection?: RedisConnection;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  private connect() {
    const connection = new RedisConnection({
      ...redisConnection(this.config.REDIS_URL),
      maxRetriesPerRequest: 1,
      connectTimeout: 2_000,
      commandTimeout: 2_000,
    }, false, false);
    // RedisConnection emits errors separately from its client promise.
    connection.on('error', () => undefined);
    return connection;
  }

  async take(tenantId: string, userId: string) {
    let retryAfter: number;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      this.connection ??= this.connect();
      const redis = await Promise.race([
        this.connection.client,
        new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error('Redis is unavailable')), 2_000); }),
      ]);
      const tenantKey = `vertex:ai:rate:{${tenantId}}`;
      retryAfter = Number(await redis.eval(
        TAKE_MESSAGE_SLOT, 2, `${tenantKey}:user:${userId}`, tenantKey,
        this.config.AI_RATE_LIMIT_WINDOW_SECONDS * 1_000,
        this.config.AI_RATE_LIMIT_USER_REQUESTS,
        this.config.AI_RATE_LIMIT_TENANT_REQUESTS,
        randomUUID(),
      ));
    } catch {
      throw new AppError(503, 'DEPENDENCY_UNAVAILABLE', { detail: 'AI request limits are unavailable' });
    } finally {
      clearTimeout(timeout);
    }
    if (retryAfter > 0) throw new AppError(429, 'RATE_LIMITED', { retryAfter });
  }

  async onModuleDestroy() {
    await this.connection?.close();
  }
}
