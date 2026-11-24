import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { TenantTransaction } from './database';
import { currentContext, type Tx } from './request-context';

export interface OutboxEventInput {
  type: string;
  payload: Record<string, unknown>;
  tenantId?: string;
  version?: number;
  subjectType?: string;
  subjectId?: string;
  traceId?: string;
  createdAt?: Date;
}

export interface OutboxEventRecord {
  id: string;
  tenant_id: string | null;
  type: string;
  version: number;
  subject_type: string | null;
  subject_id: string | null;
  payload: Record<string, unknown>;
  trace_id: string | null;
  created_at: string;
  published_at: string | null;
}

@Injectable()
export class OutboxService {
  constructor(private readonly txHelper: TenantTransaction) {}

  /**
   * Inserts an outbox event into `platform.outbox_events` within the active transaction.
   * Atomicity guarantees: if the business transaction commits, the event is saved; if it rolls back, the event is discarded.
   */
  async insert(tx: Tx, input: OutboxEventInput): Promise<string> {
    const store = currentContext();
    const tenantId = input.tenantId ?? store?.txTenantId ?? store?.principal?.tenantId ?? null;
    const traceId = input.traceId ?? store?.traceId ?? null;
    const id = randomUUID();
    const version = input.version ?? 1;
    const createdAt = input.createdAt ? input.createdAt.toISOString() : null;

    const payloadJson = JSON.stringify(input.payload);

    await sql`
      INSERT INTO platform.outbox_events (
        id, tenant_id, type, version, subject_type, subject_id, payload, trace_id, created_at
      ) VALUES (
        ${id}::uuid,
        ${tenantId ? sql`${tenantId}::uuid` : null},
        ${input.type},
        ${version},
        ${input.subjectType ?? null},
        ${input.subjectId ? sql`${input.subjectId}::uuid` : null},
        ${payloadJson}::jsonb,
        ${traceId},
        ${createdAt ? sql`${createdAt}::timestamptz` : sql`now()`}
      )
    `.execute(tx);

    return id;
  }
}

@Injectable()
export class ProcessedEventsService {
  /**
   * Checks whether a consumer has already processed an event (FAILREC-04 deduplication).
   */
  async isProcessed(tx: Tx, consumer: string, eventId: string): Promise<boolean> {
    const res = await sql<{ exists: number }>`
      SELECT 1 AS exists FROM platform.processed_events
      WHERE consumer = ${consumer} AND event_id = ${eventId}::uuid
      LIMIT 1
    `.execute(tx);

    return res.rows.length > 0;
  }

  /**
   * Records that an event has been processed by a consumer.
   * Uses ON CONFLICT DO NOTHING for safe concurrent idempotency.
   */
  async markProcessed(tx: Tx, consumer: string, eventId: string, processedAt?: Date): Promise<void> {
    const ts = processedAt ? processedAt.toISOString() : null;
    await sql`
      INSERT INTO platform.processed_events (consumer, event_id, processed_at)
      VALUES (${consumer}, ${eventId}::uuid, ${ts ? sql`${ts}::timestamptz` : sql`now()`})
      ON CONFLICT (consumer, event_id) DO NOTHING
    `.execute(tx);
  }
}
