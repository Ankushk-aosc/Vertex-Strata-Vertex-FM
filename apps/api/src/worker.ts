import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { loadConfig } from './config';
import { createDb, TenantTransaction } from './core/database';
import { InvariantsService } from './core/invariants.service';
import { requestContext } from './core/request-context';

/**
 * Worker entrypoint (same codebase as the API).
 * VX-001 only validates config and stays alive; the outbox relay, BullMQ queues and Clock-based scheduler
 * are implemented in VX-006.
 */
function nextRun(now = new Date()): Date {
  const next = new Date(now);
  next.setUTCHours(2, 0, 0, 0);
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next;
}

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = new Logger('Worker');
  const db = createDb(config.DATABASE_URL);
  const transactions = new TenantTransaction(db);
  const invariants = new InvariantsService(transactions);
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;
  const run = async () => {
    try {
      const tenants = await db.selectFrom('platform.tenants').select('id').where('status', '!=', 'deleted').execute();
      for (const tenant of tenants) {
        await requestContext.run({ principal: { tenantId: tenant.id, actorId: randomUUID(), actorType: 'service' } }, () =>
          transactions.run(async (tx) => {
            const lock = await sql<{ acquired: boolean }>`SELECT pg_try_advisory_xact_lock(hashtextextended(${`vertex-integrity:${tenant.id}:${new Date().toISOString().slice(0, 10)}`}, 0)) AS acquired`.execute(tx);
            if (!lock.rows[0]?.acquired) return;
            const report = await invariants.runAll(tenant.id);
            if (report.passed) logger.log(`tenant ${tenant.id}: ${report.passedChecks}/${report.totalChecks} integrity checks passed`);
            else logger.error(`tenant ${tenant.id}: ${report.failedChecks}/${report.totalChecks} integrity checks failed`);
          }),
        );
      }
    } catch (error) {
      logger.error('nightly integrity check failed', error instanceof Error ? error.stack : String(error));
    }
  };
  const schedule = () => {
    if (stopped) return;
    const next = nextRun();
    logger.log(`next integrity check: ${next.toISOString()}`);
    timer = setTimeout(() => { void run().finally(schedule); }, next.getTime() - Date.now());
  };
  const stop = (signal: string) => {
    logger.log(`received ${signal}, shutting down`);
    stopped = true;
    if (timer) clearTimeout(timer);
    void db.destroy();
  };
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));
  schedule();
}

void main();
