/**
 * Shared supplier register and compliance (VX-042; SUPPLIERS_AND_COMPLIANCE.md, WF-20, BR-SUP-01/02, BR-FM-07).
 *
 * - Bank details: AES-256-GCM envelope ciphertext + last4 only (SECURITY_ARCHITECTURE.md, SEC-21), staff only (SF-08),
 *   step-up MFA on the route (P0-05). Dual control (SECURITY_ARCHITECTURE.md "second user approves, notify supplier,
 *   24 h payment hold after change"; defaults used, not signed off): a supplier's first details apply at once; a change
 *   of existing details is stored as a pending change (common.supplier_bank_changes, encrypted) with an approval
 *   request (subject supplier_bank_change) to staff holding supplier.manage. The requester cannot approve it and the
 *   approver needs fresh MFA (ApprovalsService DUAL_CONTROL_SUBJECTS). On approval the account is swapped, payments are
 *   held for 24 h (bank_payment_hold_until; payment batches refuse the supplier) and supplier.bank_details_changed
 *   notifies the supplier at its email on file. One pending change per supplier (409 BANK_CHANGE_PENDING).
 * - Compliance records follow SM-20 (pending_review → verified | rejected; the daily job sets expired); the supplier's
 *   stored status (SM-21) is recomputed after every record change (BR-SUP-01) for its trades, any property.
 * - assertAssignable(): the BR-FM-07 gate for work-order assignment, evaluated with the property's flags on the
 *   scheduled date; failure is 422 SUPPLIER_NON_COMPLIANT (ERROR_MODEL.md).
 */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { localDate } from '@vertex/domain-kit';
import { sql } from 'kysely';
import { CLOCK, type Clock } from '../../core/clock';
import { DB, TenantTransaction } from '../../core/database';
import { mapUnique } from '../../core/db-errors';
import { AppError, Errors } from '../../core/errors';
import { FieldCrypto, last4 } from '../../core/field-crypto';
import { currentContext } from '../../core/request-context';
import type { Db, Tx } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';
import { ApprovalsService } from '../approvals/approvals.service';
import { type ComplianceContext, type ComplianceTypeDef, DEFAULT_COMPLIANCE_TYPES, evaluateCompliance } from './compliance';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export const supplierDto = (r: Row) => ({
  id: r.id,
  name: r.name,
  taxId: r.tax_id,
  trades: r.trades,
  email: r.email,
  phone: r.phone,
  address: r.address,
  status: r.status,
  complianceStatus: r.compliance_status,
  bankAccount: r.bank_account_last4 ? { last4: r.bank_account_last4, changedAt: r.bank_details_changed_at, paymentHoldUntil: r.bank_payment_hold_until ?? null } : null,
  /** A change of bank details waiting for a second approver (last 4 digits only). */
  pendingBankChange: (r.pending_bank_change as { id: string; last4: string; requestedAt: string; approvalId: string } | null | undefined) ?? null,
});

/** Payments to a supplier are held this long after its bank details change (SECURITY_ARCHITECTURE.md). */
export const BANK_CHANGE_HOLD_MS = 24 * 3_600_000;
/** Who may approve a bank details change: staff holding supplier.manage (full) in RBAC.md (default used, not signed off). */
export const BANK_CHANGE_APPROVER_ROLES = ['tenant_admin', 'strata_manager', 'strata_accountant', 'fm_manager', 'fm_coordinator'];

/** The supplier's pending change, if its approval is still pending (an expired approval leaves no pending change). */
const pendingChangeSql = sql<unknown>`(
  SELECT json_build_object('id', c.id, 'last4', btrim(c.account_last4), 'requestedAt', c.requested_at, 'approvalId', c.approval_id)
  FROM common.supplier_bank_changes c JOIN common.approval_requests a ON a.id = c.approval_id
  WHERE c.supplier_id = common.suppliers.id AND c.status = 'pending' AND a.status = 'pending')`.as('pending_bank_change');

export const recordDto = (r: Row) => ({
  id: r.id,
  supplierId: r.supplier_id,
  typeId: r.type_id,
  typeCode: r.type_code,
  number: r.number,
  issuer: r.issuer,
  coverCents: r.cover_cents == null ? null : Number(r.cover_cents),
  issueDate: r.issue_date,
  expiryDate: r.expiry_date,
  documentId: r.document_id,
  status: r.status,
  verifiedBy: r.verified_by,
  verifiedAt: r.verified_at,
});

const STAFF = new Set(['tenant_admin', 'strata_manager', 'strata_accountant', 'fm_manager', 'fm_coordinator', 'auditor', 'platform_admin']);

@Injectable()
export class SuppliersService implements OnModuleInit {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    private readonly crypto: FieldCrypto,
    private readonly approvals: ApprovalsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  onModuleInit() {
    this.approvals.registerHandler('supplier_bank_change', (req, decision) => this.decideBankChange(req.subject_id as string, decision));
  }

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private get tenantId() {
    return this.tenantTx.currentTenantId();
  }

  private record(action: string, entityType: string, id: string, data: Record<string, unknown>, after?: unknown, before?: unknown) {
    return this.changes.record(this.tx, { action, entityType, entityId: id, before, after }, { type: action, subject: { type: entityType, id }, data });
  }

  async today(): Promise<string> {
    const t = await this.tx.selectFrom('platform.tenants').select('timezone').where('id', '=', this.tenantId).executeTakeFirst();
    return localDate(new Date(), (t?.timezone as string) ?? 'Australia/Brisbane');
  }

  /**
   * The suppliers the caller reaches: 'all' for staff and internal calls (no principal: a worker job, or a domain
   * service such as WO assignment); otherwise a contractor's own suppliers (role scope supplier).
   */
  private reach(): 'all' | string[] {
    const principal = currentContext()?.principal;
    if (!principal) return 'all';
    const roles = principal.roles ?? [];
    if (roles.some((r) => STAFF.has(r.role))) return 'all';
    return roles.filter((r) => r.role === 'contractor' && r.scopeType === 'supplier' && r.scopeId).map((r) => r.scopeId!);
  }

  /** A contractor only reaches their own supplier; staff reach all. Otherwise 404. */
  private assertReach(supplierId: string) {
    const reach = this.reach();
    if (reach !== 'all' && !reach.includes(supplierId)) throw Errors.notFound();
  }

  /**
   * Staff-only supplier actions (BRD SF-08). A contractor's supplier.manage is "own" = O(profile) in RBAC.md: its own
   * supplier's profile, not creating suppliers, changing their status, or changing payee bank details (a staff action
   * under step-up MFA and dual control, SECURITY_ARCHITECTURE.md).
   */
  private assertStaff(detail: string) {
    if (this.reach() !== 'all') throw Errors.forbidden(detail);
  }

  // ---------------------------------------------------------------- types

  /** Tenant compliance types; the PROPOSED defaults are created the first time a tenant needs them (D-12). */
  async types(): Promise<ComplianceTypeDef[]> {
    let rows = await this.tx.selectFrom('common.compliance_types').selectAll().orderBy('code').execute();
    if (rows.length === 0) {
      await this.tx
        .insertInto('common.compliance_types')
        .values(DEFAULT_COMPLIANCE_TYPES.map((t) => ({ id: randomUUID(), tenant_id: this.tenantId, code: t.code, name: t.name, requires_expiry: t.requiresExpiry, min_cover_cents: t.minCoverCents, applies_to_trades: t.appliesToTrades ? [...t.appliesToTrades] : null, applies_to_property_flags: t.appliesToPropertyFlags ? [...t.appliesToPropertyFlags] : null })))
        .onConflict((oc) => oc.columns(['tenant_id', 'code']).doNothing())
        .execute();
      rows = await this.tx.selectFrom('common.compliance_types').selectAll().orderBy('code').execute();
    }
    return rows.map((r) => ({ id: r.id, code: r.code, name: r.name, requiresExpiry: r.requires_expiry, minCoverCents: r.min_cover_cents == null ? null : Number(r.min_cover_cents), appliesToTrades: r.applies_to_trades, appliesToPropertyFlags: r.applies_to_property_flags }) as ComplianceTypeDef & { name: string });
  }

  // ---------------------------------------------------------------- suppliers

  async create(input: { name: string; taxId?: string; trades?: string[]; email?: string; phone?: string; address?: Record<string, string> }) {
    this.assertStaff('Only staff can add suppliers');
    const id = randomUUID();
    const row = await mapUnique(
      () =>
        this.tx
          .insertInto('common.suppliers')
          .values({ id, tenant_id: this.tenantId, name: input.name, tax_id: input.taxId ?? null, trades: input.trades ?? [], email: input.email ?? null, phone: input.phone ?? null, address: input.address ? JSON.stringify(input.address) : null })
          .returningAll()
          .executeTakeFirstOrThrow(),
      [{ match: 'tax_id', code: 'DUPLICATE_TAX_ID', detail: 'A supplier with this ABN / tax id already exists' }],
    );
    await this.record('supplier.created', 'supplier', id, { supplierId: id }, supplierDto(row));
    return supplierDto(await this.recompute(id));
  }

  async get(id: string) {
    this.assertReach(id);
    const row = await this.tx.selectFrom('common.suppliers').selectAll().select(pendingChangeSql).where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!row) throw Errors.notFound();
    return row as Row;
  }

  /** Suppliers in the caller's reach: all for staff, a contractor's own supplier(s) only (BRD SF-08). */
  listQuery() {
    const reach = this.reach();
    const qb = this.tx.selectFrom('common.suppliers').selectAll().select(pendingChangeSql).where('deleted_at', 'is', null);
    if (reach === 'all') return qb;
    return reach.length ? qb.where('id', 'in', reach) : qb.where(sql<boolean>`false`);
  }

  async update(id: string, patch: { name?: string; trades?: string[]; email?: string | null; phone?: string | null; address?: Record<string, string> | null; status?: 'active' | 'inactive' }) {
    const before = await this.get(id);
    if (patch.status !== undefined) this.assertStaff("Only staff can change a supplier's status");
    const set: Row = {};
    for (const [k, col] of Object.entries({ name: 'name', trades: 'trades', email: 'email', phone: 'phone', status: 'status' })) if ((patch as Row)[k] !== undefined) set[col] = (patch as Row)[k];
    if (patch.address !== undefined) set.address = patch.address ? JSON.stringify(patch.address) : null;
    if (Object.keys(set).length) await this.tx.updateTable('common.suppliers').set(set).where('id', '=', id).execute();
    await this.recompute(id);
    const after = await this.get(id);
    await this.record('supplier.updated', 'supplier', id, { supplierId: id, fields: Object.keys(patch) }, supplierDto(after), supplierDto(before));
    return supplierDto(after);
  }

  /**
   * PUT /suppliers/{id}/bank-details — ciphertext + last4; the number never leaves the service or reaches audit.
   * A supplier's first details apply at once; a change of existing details waits for a second approver.
   */
  async setBankDetails(id: string, input: { bsb: string; accountNo: string; accountName: string }) {
    const before = await this.get(id);
    this.assertStaff('Only staff can change payee bank details');
    const plain = JSON.stringify({ bsb: input.bsb, accountNo: input.accountNo, accountName: input.accountName });
    const tail = last4(input.accountNo);
    if (!before.bank_account_enc) {
      await this.applyBankDetails(id, plain, tail, null, null);
      return supplierDto(await this.get(id));
    }
    if (before.pending_bank_change) throw new AppError(409, 'BANK_CHANGE_PENDING', { detail: 'This supplier already has a bank details change waiting for approval' });
    // A change whose approval expired no longer counts as pending; close it so a new one can be requested.
    await sql`
      UPDATE common.supplier_bank_changes c SET status = 'expired', decided_at = now()
      WHERE c.supplier_id = ${id} AND c.status = 'pending'
        AND NOT EXISTS (SELECT 1 FROM common.approval_requests a WHERE a.id = c.approval_id AND a.status = 'pending')`.execute(this.tx);

    const changeId = randomUUID();
    await this.tx
      .insertInto('common.supplier_bank_changes')
      .values({
        id: changeId,
        tenant_id: this.tenantId,
        supplier_id: id,
        account_enc: this.crypto.encrypt(plain, `common.supplier_bank_changes:${this.tenantId}:${changeId}`),
        account_last4: tail,
        requested_by: currentContext()?.principal?.actorId ?? null,
        requested_at: this.clock.now(),
      })
      .execute();
    const approval = await this.approvals.request({
      subjectType: 'supplier_bank_change',
      subjectId: changeId,
      amountCents: 0,
      title: `Bank details change for ${before.name as string} (account ending ${tail})`,
      approverScope: { roles: BANK_CHANGE_APPROVER_ROLES, scopeType: 'tenant' },
      context: { supplierId: id, last4: tail, previousLast4: before.bank_account_last4 ?? null },
    });
    await this.tx.updateTable('common.supplier_bank_changes').set({ approval_id: approval.id }).where('id', '=', changeId).execute();
    await this.record('supplier.bank_change_requested', 'supplier', id, { supplierId: id, changeId, approvalId: approval.id, last4: tail }, { pendingLast4: tail }, { last4: before.bank_account_last4 });
    return supplierDto(await this.get(id));
  }

  /** Approval handler (supplier_bank_change): approve swaps the account and starts the payment hold; reject keeps it. */
  private async decideBankChange(changeId: string, decision: 'approve' | 'reject') {
    const change = await this.tx.selectFrom('common.supplier_bank_changes').selectAll().where('id', '=', changeId).executeTakeFirst();
    if (!change || change.status !== 'pending') throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: 'This bank details change is no longer pending' });
    const decidedBy = currentContext()?.principal?.actorId ?? null;
    const now = this.clock.now();
    if (decision === 'reject') {
      await this.tx.updateTable('common.supplier_bank_changes').set({ status: 'rejected', decided_by: decidedBy, decided_at: now }).where('id', '=', changeId).execute();
      await this.record('supplier.bank_change_rejected', 'supplier', change.supplier_id as string, { supplierId: change.supplier_id, changeId, last4: String(change.account_last4).trim() });
      return;
    }
    const supplier = await this.tx.selectFrom('common.suppliers').select(['id', 'bank_account_last4']).where('id', '=', change.supplier_id).executeTakeFirstOrThrow();
    const plain = this.crypto.decrypt(change.account_enc as Buffer, `common.supplier_bank_changes:${this.tenantId}:${changeId}`);
    await this.tx.updateTable('common.supplier_bank_changes').set({ status: 'approved', decided_by: decidedBy, decided_at: now }).where('id', '=', changeId).execute();
    await this.applyBankDetails(supplier.id as string, plain, String(change.account_last4).trim(), (supplier.bank_account_last4 as string | null) ?? null, new Date(now.getTime() + BANK_CHANGE_HOLD_MS));
  }

  /** Stores the account on the supplier and records supplier.bank_details_changed (which notifies the supplier). */
  private async applyBankDetails(id: string, plain: string, tail: string, previousLast4: string | null, holdUntil: Date | null) {
    const row = await this.tx
      .updateTable('common.suppliers')
      .set({ bank_account_enc: this.crypto.encrypt(plain, `common.suppliers:${this.tenantId}:${id}`), bank_account_last4: tail, bank_details_changed_at: this.clock.now(), bank_payment_hold_until: holdUntil })
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow();
    await this.record(
      'supplier.bank_details_changed',
      'supplier',
      id,
      { supplierId: id, supplierName: row.name, last4: row.bank_account_last4, previousLast4, paymentHoldUntil: holdUntil?.toISOString() ?? null },
      { last4: row.bank_account_last4 },
      { last4: previousLast4 },
    );
  }

  // ---------------------------------------------------------------- compliance records

  async addRecord(supplierId: string, input: { typeCode: string; number?: string; issuer?: string; coverCents?: number; issueDate?: string; expiryDate?: string; documentId?: string }) {
    await this.get(supplierId);
    const types = await this.types();
    const type = types.find((t) => t.code === input.typeCode);
    if (!type) throw Errors.validation([{ path: '/typeCode', code: 'UNKNOWN_TYPE', message: `unknown compliance type; one of ${types.map((t) => t.code).join(', ')}` }]);
    const today = await this.today();
    const errors = [];
    // WF-20 validation: expiry in the future; cover ≥ tenant minimum.
    if (type.requiresExpiry && !input.expiryDate) errors.push({ path: '/expiryDate', code: 'REQUIRED', message: 'is required for this type' });
    if (input.expiryDate && input.expiryDate <= today) errors.push({ path: '/expiryDate', code: 'NOT_IN_FUTURE', message: 'must be in the future' });
    if (type.minCoverCents != null && (input.coverCents ?? 0) < type.minCoverCents) errors.push({ path: '/coverCents', code: 'BELOW_MINIMUM', message: `must be at least ${type.minCoverCents} cents` });
    if (input.documentId) {
      const doc = await this.tx.selectFrom('platform.documents').select('id').where('id', '=', input.documentId).executeTakeFirst();
      if (!doc) errors.push({ path: '/documentId', code: 'NOT_FOUND', message: 'document not found' });
    }
    if (errors.length) throw Errors.validation(errors);
    const id = randomUUID();
    await this.tx
      .insertInto('common.compliance_records')
      .values({ id, tenant_id: this.tenantId, supplier_id: supplierId, type_id: type.id, number: input.number ?? null, issuer: input.issuer ?? null, cover_cents: input.coverCents ?? null, issue_date: input.issueDate ?? null, expiry_date: input.expiryDate ?? null, document_id: input.documentId ?? null })
      .execute();
    await this.record('supplier.compliance.uploaded', 'compliance_record', id, { supplierId, recordId: id, typeCode: type.code });
    await this.recompute(supplierId);
    return recordDto(await this.getRecord(id));
  }

  private recordsQuery() {
    return this.tx.selectFrom('common.compliance_records as r').innerJoin('common.compliance_types as t', 't.id', 'r.type_id').selectAll('r').select('t.code as type_code');
  }

  async getRecord(id: string) {
    const row = await this.recordsQuery().where('r.id', '=', id).executeTakeFirst();
    if (!row) throw Errors.notFound();
    return row as Row;
  }

  async records(supplierId: string) {
    await this.get(supplierId);
    return (await this.recordsQuery().where('r.supplier_id', '=', supplierId).orderBy('r.created_at', 'desc').execute()).map(recordDto);
  }

  /** SM-20: pending_review → verified | rejected, by supplier.compliance.verify. */
  async decide(id: string, decision: 'verified' | 'rejected') {
    const rec = await this.getRecord(id);
    if (rec.status !== 'pending_review') throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: `The record is already ${rec.status}` });
    const actor = currentContext()?.principal?.actorId ?? null;
    await this.tx.updateTable('common.compliance_records').set({ status: decision, verified_by: actor, verified_at: new Date() }).where('id', '=', id).execute();
    await this.record(decision === 'verified' ? 'supplier.compliance.verified' : 'supplier.compliance.rejected', 'compliance_record', id, { supplierId: rec.supplier_id, recordId: id, typeCode: rec.type_code });
    await this.recompute(rec.supplier_id);
    return recordDto(await this.getRecord(id));
  }

  /** Daily job part of BR-SUP-01 / SM-20: verified records past expiry become expired; statuses are recomputed. */
  async expireAndRecompute() {
    const today = await this.today();
    const expired = await this.tx.updateTable('common.compliance_records').set({ status: 'expired' }).where('status', '=', 'verified').where('expiry_date', '<', today).returning('supplier_id').execute();
    const suppliers = await this.tx.selectFrom('common.suppliers').select('id').where('deleted_at', 'is', null).execute();
    for (const s of suppliers) await this.recompute(s.id);
    return { expired: expired.length, recomputed: suppliers.length };
  }

  private async facts(supplierId: string) {
    const records = await this.tx.selectFrom('common.compliance_records').select(['type_id', 'status', 'expiry_date', 'cover_cents']).where('supplier_id', '=', supplierId).execute();
    return records.map((r) => ({ typeId: r.type_id as string, status: r.status as never, expiryDate: (r.expiry_date as string | null) ?? null, coverCents: r.cover_cents == null ? null : Number(r.cover_cents) }));
  }

  /** BR-SUP-01: stored status for the supplier's trades at any property (no property flags), as of today. */
  async recompute(supplierId: string) {
    const supplier = await this.tx.selectFrom('common.suppliers').selectAll().where('id', '=', supplierId).executeTakeFirstOrThrow();
    const result = evaluateCompliance(await this.types(), await this.facts(supplierId), { trades: supplier.trades, propertyFlags: [], date: await this.today() });
    if (result.status === supplier.compliance_status) return supplier as Row;
    const row = await this.tx.updateTable('common.suppliers').set({ compliance_status: result.status }).where('id', '=', supplierId).returningAll().executeTakeFirstOrThrow();
    await this.record('supplier.compliance_status.changed', 'supplier', supplierId, { supplierId, from: supplier.compliance_status, to: result.status, missing: result.missing });
    return row as Row;
  }

  /** Compliance for a specific assignment context (property flags, scheduled date). */
  async evaluate(supplierId: string, ctx: Partial<ComplianceContext> & { propertyId?: string }) {
    const supplier = await this.get(supplierId);
    let flags = ctx.propertyFlags ?? [];
    if (ctx.propertyId) {
      const p = await this.tx.selectFrom('fm.properties').select('flags').where('id', '=', ctx.propertyId).executeTakeFirst();
      if (!p) throw Errors.validation([{ path: '/propertyId', code: 'NOT_FOUND', message: 'property not found' }]);
      flags = p.flags as string[];
    }
    return evaluateCompliance(await this.types(), await this.facts(supplierId), { trades: ctx.trades ?? supplier.trades, propertyFlags: flags, date: ctx.date ?? (await this.today()) });
  }

  /**
   * BR-FM-07 assignment gate: a contractor may be assigned only if compliant on the scheduled date for the property
   * (incl. safeguarding where the property flag requires it). Used by WO assignment (VX-043).
   */
  async assertAssignable(supplierId: string, propertyId: string, scheduledDate: string) {
    const supplier = await this.get(supplierId);
    if (supplier.status !== 'active') throw new AppError(422, 'SUPPLIER_NON_COMPLIANT', { detail: 'The supplier is inactive' });
    const r = await this.evaluate(supplierId, { propertyId, date: scheduledDate });
    if (r.status === 'non_compliant') {
      throw new AppError(422, 'SUPPLIER_NON_COMPLIANT', { detail: `The contractor is not compliant on ${scheduledDate} for this property (BR-FM-07)`, extensions: { missing: r.missing } });
    }
    return r;
  }
}

export const COMPLIANCE_EXPIRY_JOB = 'compliance-expiry';

/** Daily: marks verified compliance records past their expiry date as expired and recomputes each supplier's stored
 * status (SM-20, BR-SUP-01), for every active tenant (suppliers are shared by Strata and FM). */
@Injectable()
export class ComplianceExpiryJob {
  readonly name = COMPLIANCE_EXPIRY_JOB;
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly tenantTx: TenantTransaction,
    private readonly suppliers: SuppliersService,
  ) {}

  async run() {
    const tenants = await this.db.selectFrom('platform.tenants').select('id').where('status', '=', 'active').execute();
    let expired = 0;
    for (const t of tenants) expired += (await this.tenantTx.run(() => this.suppliers.expireAndRecompute(), { tenantId: t.id as string })).expired;
    return { tenants: tenants.length, expired };
  }
}
