/**
 * Shared approvals engine (VX-010; docs/04-shared-platform/COMMON_SERVICES.md "Approvals", BR-FM-09/10, EV-040, EV-090).
 *
 * A request names its subject (supplier_invoice | quote | variation | budget), the amount and who may decide:
 * approver_scope = { roles: [...], scopeType, scopeId } — a user qualifies when one of their role assignments has one
 * of those roles and covers the scope (tenant-wide assignments cover everything). Deciding needs the subject's
 * permission (strata.invoice.approve / strata.budget.approve / fm.approval.decide), a qualifying assignment and, when
 * that assignment has an approval_limit_cents, an amount within it (403 APPROVAL_LIMIT_EXCEEDED, RBAC-N06).
 * A decided or expired request cannot be decided again (409, API-STATE-02). Pending requests expire after 7 days
 * (BR-FM-10; the expiry job publishes approval.expired, which notifies fm managers; the subject stays where it is).
 * Owning modules register a decision handler per subject type (e.g. FM variations resume or cancel the work order).
 */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { PermissionKey } from '../../auth/rbac/catalog.generated';
import { can } from '../../auth/rbac/rbac';
import { TENANT_WIDE_NONE } from '../../auth/rbac/scope';
import { CLOCK, type Clock } from '../../core/clock';
import { TenantTransaction } from '../../core/database';
import { AppError, Errors } from '../../core/errors';
import { type Principal, type RoleGrant, type Tx, currentContext } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export type SubjectType = 'supplier_invoice' | 'quote' | 'variation' | 'budget' | 'supplier_bank_change';
export type Decision = 'approve' | 'reject';
export interface ApproverScope {
  roles: string[];
  scopeType: 'tenant' | 'scheme' | 'property' | 'client' | 'region';
  scopeId?: string | null;
}

export const EXPIRY_DAYS = 7;

export const SUBJECT_PERMISSION: Record<SubjectType, PermissionKey> = {
  supplier_invoice: 'strata.invoice.approve',
  quote: 'strata.invoice.approve',
  budget: 'strata.budget.approve',
  variation: 'fm.approval.decide',
  supplier_bank_change: 'supplier.manage',
};

/**
 * Subjects whose approval needs a second person and a fresh MFA (SECURITY_ARCHITECTURE.md "Supplier bank details":
 * step-up MFA, dual control): the requester cannot approve it (403 SECOND_APPROVER_REQUIRED) and the approver needs MFA
 * within 15 minutes (403 STEP_UP_MFA_REQUIRED). Rejecting is not restricted.
 */
export const DUAL_CONTROL_SUBJECTS: ReadonlySet<SubjectType> = new Set<SubjectType>(['supplier_bank_change']);

/**
 * Segregation of duties (QA-D11, APISEC-44): whoever created or submitted the subject cannot approve it, even when
 * they also hold an approver role (403 SECOND_APPROVER_REQUIRED). The creator is taken from the audit trail (the
 * subject's *.create event), so no schema change is needed. Rejecting is not restricted.
 * DEFAULT USED, NOT SIGNED OFF: applied to supplier invoices; extend the set if other subjects need it.
 */
export const SEPARATION_OF_DUTIES_SUBJECTS: ReadonlySet<SubjectType> = new Set<SubjectType>(['supplier_invoice']);

export type DecisionHandler = (request: Row, decision: Decision) => Promise<void>;

export const approvalDto = (r: Row, currency = 'AUD') => ({
  id: r.id,
  subjectType: r.subject_type,
  subjectId: r.subject_id,
  title: r.title,
  amount: { amountCents: Number(r.amount_cents), currency },
  approverScope: r.approver_scope,
  status: r.status,
  requestedBy: r.requested_by,
  decidedBy: r.decided_by,
  decidedAt: r.decided_at instanceof Date ? r.decided_at.toISOString() : r.decided_at,
  comment: r.comment,
  expiresAt: r.expires_at instanceof Date ? r.expires_at.toISOString() : r.expires_at,
  createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  context: r.context,
});

/**
 * A committee member approves for its own scheme's committee only (RBAC.md strata.invoice.approve "scheme, routed";
 * BRD SF-14 follow-up). With a tenant-wide assignment (the default for portal users) that is the schemes where the user
 * holds a current committee membership through their contact, not every scheme in the tenant.
 */
export const COMMITTEE_ROLE = 'committee_member';

/** Schemes where the user currently sits on the committee (current membership through a contact linked to the user). */
const committeeSchemesSql = (userId: string | ReturnType<typeof sql.ref>) => sql`(
  SELECT cm.scheme_id FROM strata.committee_memberships cm JOIN platform.contacts c ON c.id = cm.contact_id
  WHERE c.user_id = ${userId} AND c.deleted_at IS NULL AND cm.valid_from <= current_date AND (cm.valid_to IS NULL OR cm.valid_to >= current_date))`;

/**
 * Does the assignment cover the approver scope? Tenant-wide assignments cover every scope, except a tenant-wide
 * committee member: it covers a scheme's request only when it is on that scheme's committee (`committeeSchemes`).
 */
function covers(a: RoleGrant, s: ApproverScope, committeeSchemes: ReadonlySet<string>) {
  if (!s.roles.includes(a.role)) return false;
  if (a.scopeType === 'tenant') {
    if (a.role === TENANT_WIDE_NONE) return false; // a tenant-wide fm_client is no client's approver (INFERRED)
    if (a.role !== COMMITTEE_ROLE) return true;
    return s.scopeType === 'scheme' && Boolean(s.scopeId) && committeeSchemes.has(s.scopeId!);
  }
  return s.scopeType !== 'tenant' && a.scopeType === s.scopeType && a.scopeId === s.scopeId;
}

export function qualifying(principal: Principal | undefined, s: ApproverScope, committeeSchemes: ReadonlySet<string> = new Set()) {
  return (principal?.roles ?? []).filter((a) => covers(a, s, committeeSchemes));
}

@Injectable()
export class ApprovalsService {
  private readonly handlers = new Map<SubjectType, DecisionHandler>();

  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  registerHandler(subject: SubjectType, handler: DecisionHandler) {
    this.handlers.set(subject, handler);
  }

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private get principal() {
    return currentContext()?.principal;
  }

  /** The caller's committee schemes, loaded only when it holds a tenant-wide committee_member assignment. */
  private async committeeSchemes(): Promise<Set<string>> {
    const p = this.principal;
    if (!p?.actorId || !(p.roles ?? []).some((g) => g.role === COMMITTEE_ROLE && g.scopeType === 'tenant')) return new Set();
    const rows = await sql<{ scheme_id: string }>`SELECT scheme_id FROM ${committeeSchemesSql(p.actorId)} AS x`.execute(this.tx);
    return new Set(rows.rows.map((r) => r.scheme_id));
  }

  /** True when the caller submitted the request or created its subject (audit trail *.create event). */
  private async isOwnWork(r: Row): Promise<boolean> {
    const actor = this.principal?.actorId;
    if (!actor) return false;
    if (r.requested_by === actor) return true;
    const created = await this.tx
      .selectFrom('platform.audit_events')
      .select('id')
      .where('entity_type', '=', String(r.subject_type))
      .where('entity_id', '=', String(r.subject_id))
      .where('action', 'like', '%.create')
      .where('actor_id', '=', actor)
      .executeTakeFirst();
    return Boolean(created);
  }

  private async currency() {
    const t = await this.tx.selectFrom('platform.tenants').select('currency').where('id', '=', this.tenantTx.currentTenantId()).executeTakeFirst();
    return ((t?.currency as string) ?? 'AUD').trim();
  }

  /** Users holding a role in the scope (for the approval.requested notification). */
  private async approverUserIds(s: ApproverScope) {
    const rows = await this.tx
      .selectFrom('platform.role_assignments as r')
      .innerJoin('platform.memberships as m', 'm.id', 'r.membership_id')
      .select('m.user_id')
      .distinct()
      .where('r.role', 'in', s.roles)
      .where('m.status', '=', 'active')
      .where((eb) => eb.or([eb('r.scope_type', '=', 'tenant'), ...(s.scopeType !== 'tenant' ? [eb.and([eb('r.scope_type', '=', s.scopeType), eb('r.scope_id', '=', s.scopeId!)])] : [])]))
      // A tenant-wide committee member is notified only about its own committee's scheme (SF-14 follow-up).
      .where(
        s.scopeType === 'scheme' && s.scopeId
          ? sql<boolean>`NOT (r.role = ${COMMITTEE_ROLE} AND r.scope_type = 'tenant') OR ${s.scopeId}::uuid IN ${committeeSchemesSql(sql.ref('m.user_id'))}`
          : sql<boolean>`NOT (r.role = ${COMMITTEE_ROLE} AND r.scope_type = 'tenant')`,
      )
      .where(sql<boolean>`NOT (r.role = ${TENANT_WIDE_NONE} AND r.scope_type = 'tenant')`)
      .execute();
    return rows.map((r) => r.user_id as string);
  }

  /** Creates a pending request (called by owning services inside their transaction). */
  async request(input: { subjectType: SubjectType; subjectId: string; amountCents: number; title: string; approverScope: ApproverScope; context?: Row; expiresInDays?: number }) {
    const pending = await this.tx.selectFrom('common.approval_requests').select('id').where('subject_type', '=', input.subjectType).where('subject_id', '=', input.subjectId).where('status', '=', 'pending').executeTakeFirst();
    if (pending) throw new AppError(409, 'APPROVAL_ALREADY_PENDING', { detail: 'This item already has a pending approval request' });
    const id = randomUUID();
    const now = this.clock.now();
    const row = await this.tx
      .insertInto('common.approval_requests')
      .values({
        id,
        tenant_id: this.tenantTx.currentTenantId(),
        subject_type: input.subjectType,
        subject_id: input.subjectId,
        amount_cents: input.amountCents,
        approver_scope: JSON.stringify(input.approverScope),
        requested_by: this.principal?.actorId ?? null,
        expires_at: new Date(now.getTime() + (input.expiresInDays ?? EXPIRY_DAYS) * 86_400_000),
        title: input.title,
        context: JSON.stringify(input.context ?? {}),
        created_at: now,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    const currency = await this.currency();
    const dto = approvalDto(row, currency);
    await this.changes.record(this.tx, { action: 'approval.requested', entityType: 'approval_request', entityId: id, after: dto }, {
      type: 'approval.requested',
      subject: { type: 'approval_request', id },
      data: { approvalId: id, subjectType: input.subjectType, subjectId: input.subjectId, title: input.title, amount: `${(input.amountCents / 100).toFixed(2)} ${currency}`, approverUserIds: await this.approverUserIds(input.approverScope) },
    });
    return dto;
  }

  /** Requests the caller can see: those they may decide, plus those they asked for. */
  visibleQuery() {
    const p = this.principal;
    return this.tx.selectFrom('common.approval_requests as a').selectAll('a').where((eb) => {
      const ors = [sql<boolean>`false`];
      if (p?.actorId) ors.push(sql<boolean>`a.requested_by = ${p.actorId}::uuid`);
      for (const g of p?.roles ?? []) {
        const roleMatch = sql<boolean>`a.approver_scope->'roles' ? ${g.role}`;
        if (g.scopeType === 'tenant' && g.role === COMMITTEE_ROLE && p?.actorId)
          ors.push(sql<boolean>`(${roleMatch} AND a.approver_scope->>'scopeType' = 'scheme' AND (a.approver_scope->>'scopeId')::uuid IN ${committeeSchemesSql(p.actorId)})`);
        else if (g.scopeType === 'tenant' && g.role !== TENANT_WIDE_NONE) ors.push(roleMatch);
        else ors.push(sql<boolean>`(${roleMatch} AND a.approver_scope->>'scopeType' = ${g.scopeType} AND a.approver_scope->>'scopeId' = ${g.scopeId ?? ''})`);
      }
      return eb.or(ors);
    });
  }

  async list(opts: { status?: string; mine?: boolean }) {
    let q = this.visibleQuery();
    if (opts.status) q = q.where('a.status', '=', opts.status);
    const rows = await q.orderBy('a.created_at', 'desc').limit(200).execute();
    const currency = await this.currency();
    const committee = await this.committeeSchemes();
    const out = rows.filter((r) => !opts.mine || qualifying(this.principal, r.approver_scope as ApproverScope, committee).length > 0);
    return out.map((r) => approvalDto(r, currency));
  }

  async get(id: string) {
    const r = await this.visibleQuery().where('a.id', '=', id).executeTakeFirst();
    if (!r) throw Errors.notFound();
    return r as Row;
  }

  async decide(id: string, decision: Decision, comment?: string) {
    const r = await this.get(id);
    const now = this.clock.now();
    if (r.status === 'pending' && r.expires_at && new Date(r.expires_at) < now) {
      await this.expireOne(r);
      throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: 'The approval request has expired' });
    }
    if (r.status !== 'pending') throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: `The approval request is already ${r.status}` });
    if (decision === 'approve' && DUAL_CONTROL_SUBJECTS.has(r.subject_type as SubjectType)) {
      if (r.requested_by && r.requested_by === this.principal?.actorId) {
        throw new AppError(403, 'SECOND_APPROVER_REQUIRED', { detail: 'another user must approve a change you requested' });
      }
      if (!this.principal?.mfaVerified) {
        throw new AppError(403, 'STEP_UP_MFA_REQUIRED', { detail: 'Confirm it is you with your authenticator app (two-step verification) to approve this' });
      }
    }
    if (decision === 'approve' && SEPARATION_OF_DUTIES_SUBJECTS.has(r.subject_type as SubjectType) && (await this.isOwnWork(r))) {
      throw new AppError(403, 'SECOND_APPROVER_REQUIRED', { detail: 'You created or submitted this; another approver must decide it' });
    }
    const scope = r.approver_scope as ApproverScope;
    const permission = SUBJECT_PERMISSION[r.subject_type as SubjectType];
    const grants = qualifying(this.principal, scope, await this.committeeSchemes());
    if (!grants.length || !can(this.principal, permission, undefined, true).allowed) throw Errors.forbidden('You are not an approver for this request');
    if (decision === 'approve') {
      const limits = grants.map((g) => g.approvalLimitCents);
      const unlimited = limits.some((l) => l == null);
      const best = Math.max(...limits.filter((l): l is number => l != null), 0);
      if (!unlimited && Number(r.amount_cents) > best) {
        throw new AppError(403, 'APPROVAL_LIMIT_EXCEEDED', { detail: `The amount exceeds your approval limit`, extensions: { limitCents: best, amountCents: Number(r.amount_cents) } });
      }
    }
    const status = decision === 'approve' ? 'approved' : 'rejected';
    const row = await this.tx.updateTable('common.approval_requests').set({ status, decided_by: this.principal?.actorId ?? null, decided_at: now, comment: comment ?? null }).where('id', '=', id).where('status', '=', 'pending').returningAll().executeTakeFirst();
    if (!row) throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: 'The approval request was decided by someone else' });
    await this.handlers.get(r.subject_type as SubjectType)?.(row, decision);
    const dto = approvalDto(row, await this.currency());
    await this.changes.record(this.tx, { action: `approval.${status}`, entityType: 'approval_request', entityId: id, before: approvalDto(r), after: dto }, {
      type: 'approval.decided',
      subject: { type: 'approval_request', id },
      data: { approvalId: id, subjectType: r.subject_type, subjectId: r.subject_id, title: r.title, decision: status, comment: comment ?? null, requestedBy: r.requested_by },
    });
    return dto;
  }

  private async expireOne(r: Row) {
    await this.tx.updateTable('common.approval_requests').set({ status: 'expired' }).where('id', '=', r.id).where('status', '=', 'pending').execute();
    await this.changes.record(this.tx, { action: 'approval.expired', entityType: 'approval_request', entityId: r.id, after: { status: 'expired' } }, { type: 'approval.expired', subject: { type: 'approval_request', id: r.id }, data: { approvalId: r.id, subjectType: r.subject_type, subjectId: r.subject_id, title: r.title, requestedBy: r.requested_by } });
  }

  /** Expiry job body (BR-FM-10): pending requests past expires_at become expired. Runs in the tenant's transaction. */
  async expireDue(now = this.clock.now()) {
    const due = await this.tx.selectFrom('common.approval_requests').selectAll().where('status', '=', 'pending').where('expires_at', '<', now).execute();
    for (const r of due) await this.expireOne(r as Row);
    return due.length;
  }
}
