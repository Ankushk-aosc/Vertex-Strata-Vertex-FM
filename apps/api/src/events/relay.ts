import { Inject, Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { sql } from 'kysely';
import { DB, TenantTransaction } from '../core/database';
import type { Db } from '../core/request-context';
import type { OutboxRow } from './outbox.service';

export const EVENTS_QUEUE = Symbol('EVENTS_QUEUE');

/** Message placed on the BullMQ queue: the outbox envelope (docs/05-architecture/EVENTS.md). */
export interface EventEnvelope {
  id: string;
  type: string;
  version: number;
  tenant_id: string;
  occurred_at: string;
  subject: { type: string; id: string } | null;
  data: Record<string, unknown>;
  trace_id: string | null;
}

export const toEnvelope = (r: OutboxRow): EventEnvelope => ({
  id: r.id,
  type: r.type,
  version: r.version,
  tenant_id: r.tenant_id,
  occurred_at: new Date(r.created_at).toISOString(),
  subject: r.subject_type && r.subject_id ? { type: r.subject_type, id: r.subject_id } : null,
  data: r.payload,
  trace_id: r.trace_id,
});

/**
 * Outbox relay: publishes unpublished outbox rows to BullMQ, then marks them published.
 * It works tenant by tenant inside each tenant's RLS context, so it needs no BYPASSRLS role. Rows are claimed with
 * FOR UPDATE SKIP LOCKED, so several relays can run. Delivery is at-least-once: if the relay crashes after publishing
 * but before marking, the event is published again and idempotent consumers drop the duplicate (FAILREC-04).
 * Outbox rows with a NULL tenant (system events) are not relayed — no producer writes them yet.
 */
@Injectable()
export class OutboxRelay {
  /** Test hook: throw after publishing, before marking, to simulate a crash. */
  crashAfterPublish = false;

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly tenantTx: TenantTransaction,
    @Inject(EVENTS_QUEUE) private readonly queue: Queue,
  ) {}

  /** One pass over all active tenants. Returns the number of events published. */
  async runOnce(batchSize = 100): Promise<number> {
    const tenants = (await sql<{ id: string }>`SELECT id FROM platform.tenants WHERE status = 'active' ORDER BY id`.execute(this.db)).rows;
    let published = 0;
    for (const { id } of tenants) published += await this.relayTenant(id, batchSize);
    return published;
  }

  async relayTenant(tenantId: string, batchSize = 100): Promise<number> {
    return this.tenantTx.run(
      async (tx) => {
        const rows = (await sql<OutboxRow>`
          SELECT * FROM platform.outbox_events WHERE published_at IS NULL
          ORDER BY created_at, id LIMIT ${batchSize} FOR UPDATE SKIP LOCKED`.execute(tx)).rows;
        if (rows.length === 0) return 0;
        // jobId = event id: BullMQ ignores a re-add while the job still exists; consumers dedupe after that.
        await this.queue.addBulk(rows.map((r) => ({ name: r.type, data: toEnvelope(r), opts: { jobId: r.id } })));
        if (this.crashAfterPublish) throw new Error('simulated relay crash after publish');
        await sql`UPDATE platform.outbox_events SET published_at = now() WHERE id = ANY(${rows.map((r) => r.id)}::uuid[])`.execute(tx);
        return rows.length;
      },
      { tenantId },
    );
  }
}
