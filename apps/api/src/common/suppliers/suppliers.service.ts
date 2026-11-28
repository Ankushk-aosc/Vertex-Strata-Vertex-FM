/**
 * Shared supplier register and compliance (VX-042; SUPPLIERS_AND_COMPLIANCE.md, WF-20, BR-SUP-01/02, BR-FM-07).
 *
 * - Bank details: AES-256-GCM envelope ciphertext + last4 only (SECURITY_ARCHITECTURE.md, SEC-21). Step-up MFA, dual
 *   control and the 24 h payment hold are NOT implemented in the POC ("thin in POC", VX-042) — flagged.
 * - Compliance records follow SM-20 (pending_review → verified | rejected; the daily job sets expired); the supplier's
 *   stored status (SM-21) is recomputed after every record change (BR-SUP-01) for its trades, any property.
 * - assertAssignable(): the BR-FM-07 gate for work-order assignment, evaluated with the property's flags on the
 *   scheduled date; failure is 422 SUPPLIER_NON_COMPLIANT (ERROR_MODEL.md).
 */
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { localDate } from '@vertex/domain-kit';
import { sql } from 'kysely';
import { TenantTransaction } from '../../core/database';
import { mapUnique } from '../../core/db-errors';
import { AppError, Errors } from '../../core/errors';
import { FieldCrypto, last4 } from '../../core/field-crypto';
import { currentContext } from '../../core/request-context';
import type { Tx } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';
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
  bankAccount: r.bank_account_last4 ? { last4: r.bank_account_last4, changedAt: r.bank_details_changed_at } : null,
});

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
export class SuppliersService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    private readonly crypto: FieldCrypto,
  ) {}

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
    const row = await this.tx.selectFrom('common.suppliers').selectAll().where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!row) throw Errors.notFound();
    return row as Row;
  }

  /** Suppliers in the caller's reach: all for staff, a contractor's own supplier(s) only (BRD SF-08). */
  listQuery() {
    const reach = this.reach();
    const qb = this.tx.selectFrom('common.suppliers').selectAll().where('deleted_at', 'is', null);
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
    const after = await this.recompute(id);
    await this.record('supplier.updated', 'supplier', id, { supplierId: id, fields: Object.keys(patch) }, supplierDto(after), supplierDto(before));
    return supplierDto(after);
  }

  /** PUT /suppliers/{id}/bank-details — ciphertext + last4; the number never leaves the service or reaches audit. */
  async setBankDetails(id: string, input: { bsb: string; accountNo: string; accountName: string }) {
    const before = await this.get(id);
    this.assertStaff('Only staff can change payee bank details');
    const plain = JSON.stringify({ bsb: input.bsb, accountNo: input.accountNo, accountName: input.accountName });
    const row = await this.tx
      .updateTable('common.suppliers')
      .set({ bank_account_enc: this.crypto.encrypt(plain, `common.suppliers:${this.tenantId}:${id}`), bank_account_last4: last4(input.accountNo), bank_details_changed_at: new Date() })
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow();
    await this.record('supplier.bank_details_changed', 'supplier', id, { supplierId: id, last4: row.bank_account_last4 }, { last4: row.bank_account_last4 }, { last4: before.bank_account_last4 });
    return supplierDto(row);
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
