import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { TenantTransaction } from '../core/database';
import { currentContext } from '../core/request-context';

export const STRATA_CHANGES = Symbol('STRATA_CHANGES');

type Subject = 'scheme' | 'building' | 'lot' | 'contact' | 'occupancy' | 'ownership' | 'journal_entry';
type ChangeData = { schemeId?: string; lotId?: string; version?: number; month?: string };

export interface StrataChanges {
  record(action: string, entityType: Subject, entityId: string, data?: ChangeData): Promise<void>;
}

function eventId() {
  const bytes = randomBytes(16);
  bytes.writeUIntBE(Date.now(), 0, 6);
  bytes[6] = (bytes.readUInt8(6) & 0x0f) | 0x70;
  bytes[8] = (bytes.readUInt8(8) & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

/** Record the tenant's append-only audit entry and outbox envelope in the current business transaction. */
@Injectable()
export class StrataChangeWriter implements StrataChanges {
  constructor(private readonly transactions: TenantTransaction) {}

  async record(action: string, entityType: Subject, entityId: string, data: ChangeData = {}): Promise<void> {
    const tx = this.transactions.current();
    const tenantId = this.transactions.currentTenantId();
    const context = currentContext();
    const principal = context?.principal;
    if (!principal || principal.tenantId !== tenantId) throw new Error('Strata change requires a tenant principal');

    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`vertex-audit:${tenantId}`}, 0))`.execute(tx);
    const { rows } = await sql<{ previousHash: string | null; occurredAt: string }>`
      SELECT head.hash AS "previousHash",
        to_char(greatest(clock_timestamp(), head.occurred_at + interval '1 microsecond') AT TIME ZONE 'UTC',
          'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "occurredAt"
      FROM (SELECT 1) AS anchor
      LEFT JOIN LATERAL (
        SELECT hash, occurred_at FROM platform.audit_events WHERE tenant_id = ${tenantId}
        ORDER BY occurred_at DESC, id DESC LIMIT 1
      ) AS head ON true
    `.execute(tx);
    const head = rows[0];
    if (!head) throw new Error('Could not determine audit chain head');

    const actor = { type: principal.actorType === 'service' ? 'system' : 'user', id: principal.actorId };
    const id = eventId();
    const traceId = context?.traceId ?? null;
    const auditEvent = {
      id, tenant_id: tenantId, occurred_at: head.occurredAt, actor_type: actor.type, actor_id: actor.id,
      action, entity_type: entityType, entity_id: entityId, trace_id: traceId,
    };
    // Canonical key order for scalar event metadata. Contact and bank values stay out of the chain.
    const canonical = JSON.stringify(auditEvent, Object.keys(auditEvent).sort());
    const hash = createHash('sha256').update(head.previousHash ?? '').update(canonical).digest('hex');
    await tx.insertInto('platform.audit_events').values({
      ...auditEvent, prev_hash: head.previousHash, hash,
    }).execute();
    await tx.insertInto('platform.outbox_events').values({
      id, tenant_id: tenantId, type: action, version: 1, subject_type: entityType, subject_id: entityId,
      trace_id: traceId, created_at: head.occurredAt,
      payload: {
        id, type: action, version: 1, tenant_id: tenantId, occurred_at: head.occurredAt,
        actor, subject: { type: entityType, id: entityId }, data, trace_id: traceId,
      },
    }).execute();
  }
}
