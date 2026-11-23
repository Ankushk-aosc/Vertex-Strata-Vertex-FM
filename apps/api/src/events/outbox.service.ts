import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { TenantTransaction } from '../core/database';
import { currentContext, type Tx } from '../core/request-context';
import { type AuditInput, AuditService } from './audit.service';

/**
 * Transactional outbox (ADR-005; docs/05-architecture/EVENTS.md). Events are inserted in the same transaction as the
 * state change; the relay publishes them later. Envelope: {id, type, version, tenant_id, occurred_at, subject, data, trace_id}.
 */
export interface DomainEvent {
  /** e.g. "strata.scheme.created" (EVENTS.md). */
  type: string;
  version?: number;
  subject?: { type: string; id: string };
  data: Record<string, unknown>;
}

export interface OutboxRow {
  id: string;
  tenant_id: string;
  type: string;
  version: number;
  subject_type: string | null;
  subject_id: string | null;
  payload: Record<string, unknown>;
  trace_id: string | null;
  created_at: Date;
}

@Injectable()
export class OutboxService {
  constructor(private readonly tenantTx: TenantTransaction) {}

  async publish(tx: Tx, event: DomainEvent): Promise<string> {
    const id = randomUUID();
    await sql`
      INSERT INTO platform.outbox_events (id, tenant_id, type, version, subject_type, subject_id, payload, trace_id)
      VALUES (${id}, ${this.tenantTx.currentTenantId()}, ${event.type}, ${event.version ?? 1}, ${event.subject?.type ?? null},
        ${event.subject?.id ?? null}, ${JSON.stringify(event.data)}::jsonb, ${currentContext()?.traceId ?? null})`.execute(tx);
    return id;
  }
}

/**
 * The one call domain services make for a state change: audit event + outbox event, same transaction (VX-006 AC1).
 */
@Injectable()
export class ChangeRecorder {
  constructor(
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async record(tx: Tx, audit: AuditInput, event: DomainEvent): Promise<{ auditId: string; eventId: string }> {
    const a = await this.audit.record(tx, audit);
    const eventId = await this.outbox.publish(tx, event);
    return { auditId: a.id, eventId };
  }
}
