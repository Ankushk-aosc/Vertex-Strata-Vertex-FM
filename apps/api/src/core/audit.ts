import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { sql } from 'kysely';
import { CLOCK, type Clock, SystemClock } from './clock';
import { TenantTransaction } from './database';
import { canonicalJson } from './idempotency';
import { scrub } from './logging';
import { currentContext, type Tx } from './request-context';

export type ActorType = 'user' | 'system' | 'api_client' | 'ai';

export interface AuditEventInput {
  action: string;
  tenantId?: string;
  actorType?: ActorType;
  actorId?: string;
  onBehalfOf?: string;
  entityType?: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  ip?: string;
  userAgent?: string;
  traceId?: string;
  occurredAt?: Date;
}

export interface AuditEventRecord {
  id: string;
  tenant_id: string;
  occurred_at: string;
  actor_type: ActorType;
  actor_id: string | null;
  on_behalf_of: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  before: unknown | null;
  after: unknown | null;
  ip: string | null;
  user_agent: string | null;
  trace_id: string | null;
  prev_hash: string | null;
  hash: string;
}

export interface ChainVerificationResult {
  valid: boolean;
  count: number;
  error?: string;
  failedEventId?: string;
}

export const GENESIS_PREV_HASH = '0'.repeat(64);

export function buildCanonicalPayload(
  prevHash: string | null,
  canonicalEvent: Record<string, unknown>,
): string {
  const prefix = prevHash ?? GENESIS_PREV_HASH;
  return prefix + canonicalJson(canonicalEvent);
}

export function computeAuditHash(
  prevHash: string | null,
  canonicalEvent: Record<string, unknown>,
): string {
  return createHash('sha256').update(buildCanonicalPayload(prevHash, canonicalEvent)).digest('hex');
}

function resolveActorType(input?: string, principalType?: string): ActorType {
  if (input === 'user' || input === 'system' || input === 'api_client' || input === 'ai') return input;
  if (principalType === 'user') return 'user';
  if (principalType === 'portal_user') return 'user';
  if (principalType === 'service') return 'api_client';
  return 'system';
}

@Injectable()
export class AuditService {
  private readonly clock: Clock;

  constructor(
    private readonly txHelper: TenantTransaction,
    @Optional() @Inject(CLOCK) clock?: Clock,
  ) {
    this.clock = clock ?? new SystemClock();
  }

  /**
   * Records an audit event with SHA-256 hash chaining within the open tenant transaction.
   * Field redaction is applied to `before` and `after` payloads to ensure credentials/tokens/secrets are never stored.
   */
  async record(tx: Tx, input: AuditEventInput): Promise<AuditEventRecord> {
    const store = currentContext();
    const tenantId = input.tenantId ?? store?.txTenantId ?? store?.principal?.tenantId ?? this.txHelper.currentTenantId();
    const actorType = resolveActorType(input.actorType, store?.principal?.actorType);
    const actorId = input.actorId ?? store?.principal?.actorId ?? null;
    const traceId = input.traceId ?? store?.traceId ?? null;
    const occurredAt = input.occurredAt ?? this.clock.now();
    const occurredAtIso = occurredAt.toISOString();

    // Fetch the latest hash for this tenant to link the chain
    const latest = await sql<{ hash: string }>`
      SELECT hash FROM platform.audit_events
      WHERE tenant_id = ${tenantId}::uuid
      ORDER BY occurred_at DESC, id DESC
      LIMIT 1
    `.execute(tx);

    const firstRow = latest.rows[0];
    const prevHash = firstRow ? firstRow.hash : null;

    // Apply deep sensitive-field redaction (SEC-14, COMMON_SERVICES.md)
    const scrubbedBefore = input.before !== undefined && input.before !== null ? scrub(input.before) : null;
    const scrubbedAfter = input.after !== undefined && input.after !== null ? scrub(input.after) : null;

    const canonicalEvent: Record<string, unknown> = {
      tenant_id: tenantId,
      actor_type: actorType,
      actor_id: actorId,
      on_behalf_of: input.onBehalfOf ?? null,
      action: input.action,
      entity_type: input.entityType ?? null,
      entity_id: input.entityId ?? null,
      before: scrubbedBefore,
      after: scrubbedAfter,
      occurred_at: occurredAtIso,
    };

    const hash = computeAuditHash(prevHash, canonicalEvent);
    const id = randomUUID();

    const beforeJson = scrubbedBefore !== null ? JSON.stringify(scrubbedBefore) : null;
    const afterJson = scrubbedAfter !== null ? JSON.stringify(scrubbedAfter) : null;

    await sql`
      INSERT INTO platform.audit_events (
        id, tenant_id, occurred_at, actor_type, actor_id, on_behalf_of, action,
        entity_type, entity_id, before, after, ip, user_agent, trace_id, prev_hash, hash
      ) VALUES (
        ${id}::uuid,
        ${tenantId}::uuid,
        ${occurredAtIso}::timestamptz,
        ${actorType},
        ${actorId},
        ${input.onBehalfOf ? sql`${input.onBehalfOf}::uuid` : null},
        ${input.action},
        ${input.entityType ?? null},
        ${input.entityId ? sql`${input.entityId}::uuid` : null},
        ${beforeJson ? sql`${beforeJson}::jsonb` : null},
        ${afterJson ? sql`${afterJson}::jsonb` : null},
        ${input.ip ? sql`${input.ip}::inet` : null},
        ${input.userAgent ?? null},
        ${traceId},
        ${prevHash},
        ${hash}
      )
    `.execute(tx);

    return {
      id,
      tenant_id: tenantId,
      occurred_at: occurredAtIso,
      actor_type: actorType,
      actor_id: actorId,
      on_behalf_of: input.onBehalfOf ?? null,
      action: input.action,
      entity_type: input.entityType ?? null,
      entity_id: input.entityId ?? null,
      before: scrubbedBefore,
      after: scrubbedAfter,
      ip: input.ip ?? null,
      user_agent: input.userAgent ?? null,
      trace_id: traceId,
      prev_hash: prevHash,
      hash,
    };
  }

  /**
   * Cryptographic chain verifier (FT-SH-07).
   * Validates each event's hash = sha256(prev_hash || canonical_json(event)).
   */
  async verifyChain(tx: Tx, tenantId: string): Promise<ChainVerificationResult> {
    const result = await sql<AuditEventRecord>`
      SELECT
        id, tenant_id, occurred_at, actor_type, actor_id, on_behalf_of, action,
        entity_type, entity_id, before, after, ip, user_agent, trace_id, prev_hash, hash
      FROM platform.audit_events
      WHERE tenant_id = ${tenantId}::uuid
      ORDER BY occurred_at ASC, id ASC
    `.execute(tx);

    const events = result.rows;
    let expectedPrevHash: string | null = null;

    for (const [i, event] of events.entries()) {
      // Check linkage with prior event
      if (event.prev_hash !== expectedPrevHash) {
        return {
          valid: false,
          count: i,
          error: `Broken chain link at event ${event.id}: expected prev_hash ${expectedPrevHash}, found ${event.prev_hash}`,
          failedEventId: event.id,
        };
      }

      // Reconstruct canonical event representation
      const occurredAtIso = new Date(event.occurred_at).toISOString();
      const canonicalEvent: Record<string, unknown> = {
        tenant_id: event.tenant_id,
        actor_type: event.actor_type,
        actor_id: event.actor_id,
        on_behalf_of: event.on_behalf_of,
        action: event.action,
        entity_type: event.entity_type,
        entity_id: event.entity_id,
        before: event.before,
        after: event.after,
        occurred_at: occurredAtIso,
      };

      const computed = computeAuditHash(event.prev_hash, canonicalEvent);
      if (computed !== event.hash) {
        return {
          valid: false,
          count: i,
          error: `Hash mismatch at event ${event.id}: computed ${computed}, found ${event.hash}`,
          failedEventId: event.id,
        };
      }

      expectedPrevHash = event.hash;
    }

    return { valid: true, count: events.length };
  }
}
