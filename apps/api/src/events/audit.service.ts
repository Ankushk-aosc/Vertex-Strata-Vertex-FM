import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { CLOCK, type Clock } from '../core/clock';
import { TenantTransaction } from '../core/database';
import { canonicalJson } from '../core/idempotency';
import { scrub } from '../core/logging';
import { currentContext, type Tx } from '../core/request-context';

/**
 * Append-only, hash-chained audit trail (FR-SH-09, NFR-09; docs/04-shared-platform/COMMON_SERVICES.md, Audit).
 * Events are written inside the caller's tenant transaction, so they commit or roll back with the change they describe.
 * hash = sha256(prev_hash || canonical_json(event)), per tenant. Sensitive fields (passwords, tokens, bank numbers…)
 * are scrubbed from before/after before hashing and storage.
 */

export type ActorType = 'user' | 'system' | 'api_client' | 'ai';

export interface AuditInput {
  action: string;
  entityType?: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  /** Defaults to the request principal (user) or "system" outside a request. */
  actorType?: ActorType;
  actorId?: string;
  onBehalfOf?: string;
  ip?: string;
  userAgent?: string;
}

export interface AuditRow {
  id: string;
  tenant_id: string;
  occurred_at: Date;
  actor_type: string;
  actor_id: string | null;
  on_behalf_of: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
  user_agent: string | null;
  trace_id: string | null;
  prev_hash: string | null;
  hash: string;
}

/** The exact fields covered by the hash, in a stable shape (also used by the verifier). */
export function hashInput(r: Omit<AuditRow, 'hash' | 'prev_hash'>): string {
  return canonicalJson({
    id: r.id,
    tenantId: r.tenant_id,
    occurredAt: new Date(r.occurred_at).toISOString(),
    actorType: r.actor_type,
    actorId: r.actor_id,
    onBehalfOf: r.on_behalf_of,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    before: r.before ?? null,
    after: r.after ?? null,
    ip: r.ip,
    userAgent: r.user_agent,
    traceId: r.trace_id,
  });
}

export const chainHash = (prev: string | null, input: string) => createHash('sha256').update((prev ?? '') + input).digest('hex');

export interface ChainCheck {
  ok: boolean;
  events: number;
  problem?: string;
}

@Injectable()
export class AuditService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Appends one event in the open tenant transaction. */
  async record(tx: Tx, input: AuditInput): Promise<AuditRow> {
    const tenantId = this.tenantTx.currentTenantId();
    const ctx = currentContext();
    await sql`INSERT INTO platform.audit_chain_heads (tenant_id) VALUES (${tenantId}) ON CONFLICT (tenant_id) DO NOTHING`.execute(tx);
    const head = (await sql<{ last_hash: string }>`
      SELECT last_hash FROM platform.audit_chain_heads WHERE tenant_id = ${tenantId} FOR UPDATE`.execute(tx)).rows[0];
    const prev = head?.last_hash ? head.last_hash : null;

    const row: Omit<AuditRow, 'hash' | 'prev_hash'> = {
      id: randomUUID(),
      tenant_id: tenantId,
      occurred_at: this.clock.now(),
      actor_type: input.actorType ?? (ctx?.principal ? (ctx.principal.actorType === 'service' ? 'api_client' : 'user') : 'system'),
      actor_id: input.actorId ?? ctx?.principal?.actorId ?? null,
      on_behalf_of: input.onBehalfOf ?? null,
      action: input.action,
      entity_type: input.entityType ?? null,
      entity_id: input.entityId ?? null,
      before: input.before === undefined ? null : JSON.parse(JSON.stringify(scrub(input.before))),
      after: input.after === undefined ? null : JSON.parse(JSON.stringify(scrub(input.after))),
      ip: input.ip ?? null,
      user_agent: input.userAgent ?? null,
      trace_id: ctx?.traceId ?? null,
    };
    const hash = chainHash(prev, hashInput(row));
    await sql`
      INSERT INTO platform.audit_events
        (id, tenant_id, occurred_at, actor_type, actor_id, on_behalf_of, action, entity_type, entity_id, before, after, ip, user_agent, trace_id, prev_hash, hash)
      VALUES (${row.id}, ${tenantId}, ${row.occurred_at}, ${row.actor_type}, ${row.actor_id}, ${row.on_behalf_of}, ${row.action},
        ${row.entity_type}, ${row.entity_id}, ${json(row.before)}::jsonb, ${json(row.after)}::jsonb, ${row.ip}::inet, ${row.user_agent},
        ${row.trace_id}, ${prev}, ${hash})`.execute(tx);
    await sql`
      UPDATE platform.audit_chain_heads SET last_hash = ${hash}, event_count = event_count + 1, updated_at = now()
      WHERE tenant_id = ${tenantId}`.execute(tx);
    return { ...row, prev_hash: prev, hash };
  }

  /**
   * Verifies a tenant's chain (INV-03): starting at the genesis event, every hash recomputes, each event links to exactly
   * one successor, and the walk reaches the head after exactly event_count events.
   */
  async verifyChain(tenantId: string): Promise<ChainCheck> {
    return this.tenantTx.run(
      async (tx) => {
        const rows = (await sql<AuditRow>`SELECT * FROM platform.audit_events WHERE tenant_id = ${tenantId}`.execute(tx)).rows;
        const head = (await sql<{ last_hash: string; event_count: string }>`
          SELECT last_hash, event_count FROM platform.audit_chain_heads WHERE tenant_id = ${tenantId}`.execute(tx)).rows[0];
        if (!head) return rows.length === 0 ? { ok: true, events: 0 } : { ok: false, events: rows.length, problem: 'events without a chain head' };
        const byPrev = new Map<string, AuditRow[]>();
        for (const r of rows) {
          const k = r.prev_hash ?? '';
          byPrev.set(k, [...(byPrev.get(k) ?? []), r]);
        }
        let prev = '';
        let walked = 0;
        for (;;) {
          const next = byPrev.get(prev) ?? [];
          if (next.length === 0) break;
          if (next.length > 1) return { ok: false, events: walked, problem: `fork after ${prev || 'genesis'}` };
          const r = next[0]!;
          const expected = chainHash(r.prev_hash, hashInput(r));
          if (expected !== r.hash) return { ok: false, events: walked, problem: `hash mismatch at ${r.id}` };
          prev = r.hash;
          walked += 1;
        }
        if (walked !== rows.length) return { ok: false, events: walked, problem: `${rows.length - walked} event(s) not on the chain` };
        if (walked !== Number(head.event_count) || prev !== head.last_hash) return { ok: false, events: walked, problem: 'chain does not end at the head' };
        return { ok: true, events: walked };
      },
      { tenantId },
    );
  }
}

const json = (v: unknown) => (v === null || v === undefined ? null : JSON.stringify(v));
