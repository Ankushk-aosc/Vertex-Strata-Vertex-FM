import 'reflect-metadata';
import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Queue, Worker } from 'bullmq';
import type { AppConfig } from './config';
import { CLOCK, type Clock } from './core/clock';
import { ConfigModule, APP_CONFIG } from './core/config.module';
import { CoreModule } from './core/core.module';
import type { IdempotentConsumer } from './events/consumer';
import { EVENTS_QUEUE_NAME, EventsModule, JOBS_QUEUE_NAME, RelayModule, redisConnection } from './events/events.module';
import type { EventEnvelope } from './events/relay';
import { OutboxRelay } from './events/relay';
import { type JobSpec, Scheduler } from './events/scheduler';
import { DocumentScanConsumer } from './platform/documents/document-scan.consumer';
import { DocumentsModule } from './platform/documents/documents.controller';

/**
 * Worker entrypoint (same codebase as the API, ADR-001):
 *  - outbox relay every 2 s → BullMQ queue "vertex-events";
 *  - event worker dispatching to idempotent consumers (registered by later work items);
 *  - Clock-driven scheduler every 15 s → BullMQ queue "vertex-jobs", job id = "<job>:<bucket>" so a period never runs twice.
 * Domain jobs (levy-run, arrears, ppm-generate, sla-monitor, …) and consumers are added by VX-009, VX-023, VX-025, VX-043, VX-044.
 */
export const SCHEDULED_JOBS: JobSpec[] = [];
export const CONSUMERS: IdempotentConsumer[] = [];

@Module({ imports: [ConfigModule, CoreModule, EventsModule, RelayModule, DocumentsModule] })
class WorkerModule {}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: false });
  const logger = new Logger('Worker');
  const config = app.get<AppConfig>(APP_CONFIG);
  const relay = app.get(OutboxRelay);
  // Consumers that need injected services (VX-008 onwards).
  CONSUMERS.push(app.get(DocumentScanConsumer));
  const clock = app.get<Clock>(CLOCK);
  const connection = redisConnection(config.REDIS_URL);
  const jobs = new Queue(JOBS_QUEUE_NAME, { connection });
  const scheduler = new Scheduler(clock, SCHEDULED_JOBS);

  const events = new Worker<EventEnvelope>(
    EVENTS_QUEUE_NAME,
    async (job) => {
      for (const c of CONSUMERS) await c.process(job.data);
    },
    { connection, concurrency: 5 },
  );

  let busy = false;
  const relayTimer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const n = await relay.runOnce();
      if (n) logger.log(`relayed ${n} event(s)`);
    } catch (err) {
      logger.error(err instanceof Error ? err : String(err));
    } finally {
      busy = false;
    }
  }, 2_000);
  const scheduleTimer = setInterval(async () => {
    for (const f of scheduler.tick()) await jobs.add(f.job, { bucket: f.bucket, at: f.at.toISOString() }, { jobId: f.key });
  }, 15_000);

  logger.log(`vertex-worker started (${config.NODE_ENV}): ${SCHEDULED_JOBS.length} scheduled job(s), ${CONSUMERS.length} consumer(s)`);
  const stop = async (signal: string) => {
    logger.log(`received ${signal}, shutting down`);
    clearInterval(relayTimer);
    clearInterval(scheduleTimer);
    await events.close();
    await jobs.close();
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void stop('SIGINT'));
  process.on('SIGTERM', () => void stop('SIGTERM'));
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
