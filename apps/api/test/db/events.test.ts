/**
 * VX-006 acceptance against real Postgres (as app_user) and Redis: audit + outbox atomicity, the audit hash chain,
 * the outbox relay to BullMQ and idempotent consumers (FT-SH-07, FAILREC-04).
 */
import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { INestApplicationContext } from '@nestjs/common';
import { Queue } from 'bullmq';
import { sql } from 'kysely';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ConfigModule } from '../../src/core/config.module';
import { CoreModule } from '../../src/core/core.module';
import { DB, TenantTransaction } from '../../src/core/database';
import type { Db, Tx } from '../../src/core/request-context';
import { AuditService } from '../../src/events/audit.service';
import { IdempotentConsumer } from '../../src/events/consumer';
import { EventsModule, redisConnection } from '../../src/events/events.module';
import { ChangeRecorder } from '../../src/events/outbox.service';
import { type EventEnvelope, OutboxRelay } from '../../src/events/relay';
import { asTenant, createActiveTenant } from '../support/test-issuer';
import { connectAsApp } from './helpers';

@Module({ imports: [ConfigModule, CoreModule, EventsModule] })
class EventsTestModule {}

const MIGRATOR_URL = process.env.DATABASE_MIGRATOR_URL || 'postgres://migrator:dev-only-migrator-password@localhost:5432/vertex';
let ctx: INestApplicationContext;
let db: pg.Client;
let tenantTx: TenantTransaction;
let recorder: ChangeRecorder;
let audit: AuditService;
let queue: Queue;
let relay: OutboxRelay;
let tenant: string;

class CountingConsumer extends IdempotentConsumer {
  readonly types = ['test.thing.changed'];
  handled: string[] = [];
  constructor(t: TenantTransaction) {
    super(`test-counter-${randomUUID()}`, t);
  }
  protected async handle(_tx: Tx, event: EventEnvelope) {
    this.handled.push(event.id);
  }
}

const change = (tx: Tx, n: number) =>
  recorder.record(
    tx,
    { action: 'test.thing.changed', entityType: 'thing', entityId: randomUUID(), before: { n: n - 1 }, after: { n, password: 'secret-should-not-be-stored' } },
    { type: 'test.thing.changed', data: { n } },
  );

beforeAll(async () => {
  db = await connectAsApp();
  tenant = await createActiveTenant(db, 'Events test');
  ctx = await NestFactory.createApplicationContext(EventsTestModule, { logger: false });
  tenantTx = ctx.get(TenantTransaction);
  recorder = ctx.get(ChangeRecorder);
  audit = ctx.get(AuditService);
  queue = new Queue(`vertex-events-test-${randomUUID()}`, { connection: redisConnection(process.env.REDIS_URL || 'redis://localhost:6379') });
  relay = new OutboxRelay(ctx.get<Db>(DB), tenantTx, queue);
});

afterAll(async () => {
  await queue?.obliterate({ force: true }).catch(() => undefined);
  await queue?.close();
  await ctx?.close();
  for (const t of ['platform.outbox_events', 'platform.audit_chain_heads']) await asTenant(db, tenant, `DELETE FROM ${t}`).catch(() => undefined);
  // audit_events is append-only for app_user; tests leave their audit rows (synthetic tenant) behind.
  await db?.end();
});

describe('audit + outbox in one transaction', () => {
  it('commits both together, and a rollback removes both (AC1)', async () => {
    const committed = await tenantTx.run((tx) => change(tx, 1), { tenantId: tenant });
    const rolledBack = await tenantTx
      .run(async (tx) => {
        const ids = await change(tx, 2);
        throw Object.assign(new Error('business rule failed'), { ids });
      }, { tenantId: tenant })
      .catch((e: { ids: { auditId: string; eventId: string } }) => e.ids);
    const count = async (table: string, id: string) =>
      (await asTenant(db, tenant, `SELECT count(*)::int AS n FROM ${table} WHERE id = $1`, [id])).rows[0].n;
    expect(await count('platform.audit_events', committed.auditId)).toBe(1);
    expect(await count('platform.outbox_events', committed.eventId)).toBe(1);
    expect(await count('platform.audit_events', rolledBack.auditId)).toBe(0);
    expect(await count('platform.outbox_events', rolledBack.eventId)).toBe(0);
  });

  it('scrubs secrets from before/after (FT-SH-07 before/after kept)', async () => {
    const { auditId } = await tenantTx.run((tx) => change(tx, 3), { tenantId: tenant });
    const row = (await asTenant(db, tenant, 'SELECT before, after FROM platform.audit_events WHERE id = $1', [auditId])).rows[0];
    expect(row.before).toEqual({ n: 2 });
    expect(row.after).toEqual({ n: 3, password: '[REDACTED]' });
  });
});

describe('audit hash chain', () => {
  it('verifies for a seeded tenant, including appends from 10 concurrent transactions (AC4)', async () => {
    await Promise.all(Array.from({ length: 10 }, (_, i) => tenantTx.run((tx) => change(tx, 10 + i), { tenantId: tenant })));
    const check = await audit.verifyChain(tenant);
    expect(check).toMatchObject({ ok: true });
    expect(check.events).toBeGreaterThanOrEqual(12);
  });

  it('detects a tampered event (edited by the table owner, outside the app)', async () => {
    const other = await createActiveTenant(db, 'Events tamper test');
    for (let i = 0; i < 3; i++) await tenantTx.run((tx) => change(tx, i), { tenantId: other });
    expect((await audit.verifyChain(other)).ok).toBe(true);
    const owner = new pg.Client({ connectionString: MIGRATOR_URL });
    await owner.connect();
    try {
      await owner.query('BEGIN');
      await owner.query("SELECT set_config('app.tenant_id', $1, true)", [other]);
      await owner.query("UPDATE platform.audit_events SET action = 'tampered' WHERE id = (SELECT id FROM platform.audit_events ORDER BY occurred_at LIMIT 1)");
      await owner.query('COMMIT');
    } finally {
      await owner.end();
    }
    const check = await audit.verifyChain(other);
    expect(check.ok).toBe(false);
    expect(check.problem).toMatch(/hash mismatch/);
  });
});

describe('outbox relay → BullMQ → idempotent consumer', () => {
  it('publishes unpublished events once and marks them published', async () => {
    const before = await queue.count();
    const published = await relay.relayTenant(tenant);
    expect(published).toBeGreaterThan(0);
    expect(await queue.count()).toBe(before + published);
    expect(await relay.relayTenant(tenant)).toBe(0);
  });

  it('FAILREC-04: a relay crash after publish but before mark leads to exactly one processing', async () => {
    const { eventId } = await tenantTx.run((tx) => change(tx, 99), { tenantId: tenant });
    relay.crashAfterPublish = true;
    await expect(relay.relayTenant(tenant)).rejects.toThrow(/simulated relay crash/);
    relay.crashAfterPublish = false;
    const unmarked = (await asTenant(db, tenant, 'SELECT published_at FROM platform.outbox_events WHERE id = $1', [eventId])).rows[0];
    expect(unmarked.published_at).toBeNull();
    expect(await relay.relayTenant(tenant)).toBe(1); // re-published after "restart"
    const job = await queue.getJob(eventId);
    expect(job?.data.id).toBe(eventId); // one job: same jobId was not added twice

    const consumer = new CountingConsumer(tenantTx);
    expect(await consumer.process(job!.data)).toBe(true);
    expect(await consumer.process(job!.data)).toBe(false); // duplicate delivery
    expect(consumer.handled).toEqual([eventId]);
    const marks = await db.query('SELECT count(*)::int AS n FROM platform.processed_events WHERE consumer = $1', [consumer.name]);
    expect(marks.rows[0].n).toBe(1);
  });

  it('a consumer whose handler fails leaves no mark, so a retry processes the event', async () => {
    const { eventId } = await tenantTx.run((tx) => change(tx, 100), { tenantId: tenant });
    await relay.relayTenant(tenant);
    const envelope = (await queue.getJob(eventId))!.data;
    let fail = true;
    class Flaky extends CountingConsumer {
      protected override async handle(tx: Tx, e: EventEnvelope) {
        if (fail) throw new Error('downstream unavailable');
        await super.handle(tx, e);
      }
    }
    const c = new Flaky(tenantTx);
    await expect(c.process(envelope)).rejects.toThrow(/downstream/);
    fail = false;
    expect(await c.process(envelope)).toBe(true);
    expect(c.handled).toEqual([eventId]);
  });

  it('only relays rows of the tenant in context (RLS)', async () => {
    const other = await createActiveTenant(db, 'Events relay isolation');
    await tenantTx.run((tx) => change(tx, 1), { tenantId: other });
    const seen = await tenantTx.run(async (tx) => (await sql<{ tenant_id: string }>`SELECT DISTINCT tenant_id FROM platform.outbox_events WHERE published_at IS NULL`.execute(tx)).rows, { tenantId: tenant });
    expect(seen.every((r) => r.tenant_id === tenant)).toBe(true);
  });
});
