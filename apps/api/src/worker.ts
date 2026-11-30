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
import { INVARIANTS_JOB, InvariantsJob } from './events/invariants.job';
import { DocumentScanConsumer } from './platform/documents/document-scan.consumer';
import { DocumentsModule } from './platform/documents/documents.controller';
import { APPROVAL_EXPIRY_JOB, ApprovalExpiryJob, ApprovalsModule } from './common/approvals/approvals.controller';
import { FmModule } from './fm/fm.module';
import { PPM_GENERATOR_JOB, PpmGeneratorJob } from './fm/ppm/ppm.service';
import { ARREARS_JOB, ArrearsEscalationJob } from './strata/arrears/arrears.service';
import { INSURANCE_REMINDERS_JOB, InsuranceRemindersJob } from './strata/insurance/insurance.service';
import { FinanceModule, LEVY_RUN_JOB, LevyRunJob } from './strata/finance/finance.controller';
import { StrataModule } from './strata/strata.module';
import { InviteEmailConsumer } from './platform/notifications/invite-email.consumer';
import { NotificationsConsumer } from './platform/notifications/notifications.consumer';
import { NotificationsModule } from './platform/notifications/notifications.controller';
import { ResidentAppWebhookConsumer } from './fm/work/resident-webhook.consumer';
import { SLA_MONITOR_JOB, SlaMonitorJob } from './fm/work/sla-monitor.job';

/**
 * Worker entrypoint (same codebase as the API, ADR-001):
 *  - outbox relay every 2 s → BullMQ queue "vertex-events";
 *  - event worker dispatching to idempotent consumers (registered by later work items);
 *  - Clock-driven scheduler every 15 s → BullMQ queue "vertex-jobs", job id = "<job>:<bucket>" so a period never runs twice.
 * Domain jobs (levy-run, arrears, ppm-generate, sla-monitor, …) and consumers are added by VX-009, VX-023, VX-025, VX-043, VX-044.
 */
export const SCHEDULED_JOBS: JobSpec[] = [
  { name: SLA_MONITOR_JOB, schedule: { everyMinutes: 5 } },
  { name: APPROVAL_EXPIRY_JOB, schedule: { everyMinutes: 60 } },
  { name: LEVY_RUN_JOB, schedule: { dailyAt: '02:00', timeZone: 'Australia/Brisbane' } },
  { name: ARREARS_JOB, schedule: { dailyAt: '02:30', timeZone: 'Australia/Brisbane' } },
  { name: PPM_GENERATOR_JOB, schedule: { dailyAt: '03:00', timeZone: 'Australia/Brisbane' } },
  { name: INVARIANTS_JOB, schedule: { dailyAt: '03:30', timeZone: 'Australia/Brisbane' } },
  { name: INSURANCE_REMINDERS_JOB, schedule: { dailyAt: '04:00', timeZone: 'Australia/Brisbane' } },
];
/** Handlers for scheduled jobs, by job name (filled in main() from the DI container). */
export const JOB_HANDLERS = new Map<string, (at: Date) => Promise<unknown>>();
export const CONSUMERS: IdempotentConsumer[] = [];

@Module({ imports: [ConfigModule, CoreModule, EventsModule, RelayModule, DocumentsModule, FmModule, NotificationsModule, ApprovalsModule, StrataModule, FinanceModule] })
class WorkerModule {}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: false });
  const logger = new Logger('Worker');
  const config = app.get<AppConfig>(APP_CONFIG);
  const relay = app.get(OutboxRelay);
  // Consumers that need injected services (VX-008 onwards).
  CONSUMERS.push(app.get(DocumentScanConsumer), app.get(NotificationsConsumer), app.get(InviteEmailConsumer), app.get(ResidentAppWebhookConsumer));
  const sla = app.get(SlaMonitorJob);
  JOB_HANDLERS.set(sla.name, (at) => sla.run(at));
  const expiry = app.get(ApprovalExpiryJob);
  JOB_HANDLERS.set(expiry.name, (at) => expiry.run(at));
  const levies = app.get(LevyRunJob);
  JOB_HANDLERS.set(levies.name, () => levies.run());
  const arrears = app.get(ArrearsEscalationJob);
  JOB_HANDLERS.set(arrears.name, () => arrears.run());
  const ppm = app.get(PpmGeneratorJob);
  JOB_HANDLERS.set(ppm.name, () => ppm.run());
  const invariants = app.get(InvariantsJob);
  JOB_HANDLERS.set(invariants.name, () => invariants.run());
  const insurance = app.get(InsuranceRemindersJob);
  JOB_HANDLERS.set(insurance.name, (at) => insurance.run(at));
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
  // Scheduled jobs: one BullMQ job per period (job id "<name>:<bucket>"); failures retry per BullMQ defaults.
  const jobWorker = new Worker<{ bucket: string; at: string }>(
    JOBS_QUEUE_NAME,
    async (job) => {
      const handler = JOB_HANDLERS.get(job.name);
      if (!handler) throw new Error(`no handler for scheduled job ${job.name}`);
      const result = await handler(new Date(job.data.at));
      logger.log(`job ${job.name} (${job.data.bucket}) done: ${JSON.stringify(result)}`);
    },
    { connection, concurrency: 1 },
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
    await jobWorker.close();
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
