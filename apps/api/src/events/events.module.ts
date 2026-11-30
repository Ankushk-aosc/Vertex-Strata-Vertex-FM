import { Global, Module } from '@nestjs/common';
import { Queue } from 'bullmq';
import type { AppConfig } from '../config';
import { CLOCK, SystemClock } from '../core/clock';
import { APP_CONFIG } from '../core/config.module';
import { AuditService } from './audit.service';
import { InvariantsJob } from './invariants.job';
import { ChangeRecorder, OutboxService } from './outbox.service';
import { EVENTS_QUEUE, OutboxRelay } from './relay';

export const EVENTS_QUEUE_NAME = 'vertex-events';
export const JOBS_QUEUE_NAME = 'vertex-jobs';

/** Parses redis://[user:pass@]host:port into BullMQ connection options. */
/**
 * BullMQ / ioredis connection options from REDIS_URL. `rediss://` turns TLS on (ElastiCache with encryption in
 * transit refuses plain connections); `redis://` stays plain (local compose, CI).
 */
export function redisConnection(url: string) {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    username: u.username ? decodeURIComponent(u.username) : undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    maxRetriesPerRequest: null,
    ...(u.protocol === 'rediss:' ? { tls: { servername: u.hostname } } : {}),
  };
}

/** Audit + outbox for request handlers and jobs (VX-006). Available everywhere; needs no Redis. */
@Global()
@Module({
  providers: [{ provide: CLOCK, useClass: SystemClock }, AuditService, OutboxService, ChangeRecorder, InvariantsJob],
  exports: [CLOCK, AuditService, OutboxService, ChangeRecorder, InvariantsJob],
})
export class EventsModule {}

/** Worker-only pieces that need Redis: the events queue and the outbox relay. */
@Module({
  providers: [
    {
      provide: EVENTS_QUEUE,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => new Queue(EVENTS_QUEUE_NAME, { connection: redisConnection(config.REDIS_URL), defaultJobOptions: { removeOnComplete: 1000, removeOnFail: 5000, attempts: 5, backoff: { type: 'exponential', delay: 1000 } } }),
    },
    OutboxRelay,
  ],
  exports: [EVENTS_QUEUE, OutboxRelay],
})
export class RelayModule {}
