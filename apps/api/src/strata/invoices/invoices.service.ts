/**
 * Supplier invoices and payment batches (VX-026; docs/03-strata/PROCUREMENT_AND_INVOICES.md, WF-09, BR-ST-13..16).
 *
 * - Duplicate (BR-ST-13): same supplier + invoice number, case-insensitive, in the tenant → 409 DUPLICATE_INVOICE.
 * - Coding: the account must be an expense account (5xxx) of the invoice's scheme and the fund its admin or capital
 *   works fund, so approval can post DR expense [+ DR 2200 GST] / CR 2000.
 * - Routing (BR-ST-14): amount > committee threshold → committee; > staff threshold → strata manager; at or below it,
 *   a linked approved work order auto-approves (system), otherwise staff (manager or accountant) approve. Thresholds
 *   default to $1,000 / $5,000 and can be overridden per scheme in settings.invoiceApproval. Committee approval is
 *   "any one member": the per-scheme "majority" option is not built (flagged).
 * - Budget remaining (BR-ST-15) is shown to the approver: the approved budget line for the invoice's fund and account
 *   in its fiscal year, minus actuals posted to that account and fund in that year. Approved invoices are posted on
 *   approval, so they are already in the actuals; "approved-unpaid commitments" adds nothing more here (INFERRED).
 * - Payment batch (BR-ST-16): only approved invoices of suppliers that are not non-compliant and have bank details,
 *   otherwise 422 with one error per offending invoice. One bank payment per supplier per scheme; each item gets the
 *   bank's result. A rejected payment marks its items failed and returns their invoices to approved (INT-T-04);
 *   an accepted one marks them paid and posts DR 2000 / CR 1000.
 * - Every route is limited to schemes the caller can reach for its permission; out of scope is 404.
 */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { localDate } from '@vertex/domain-kit';
import type { PermissionKey } from '../../auth/rbac/catalog.generated';
import { scopeOf, scopeWhere } from '../../auth/rbac/scope';
import { ApprovalsService } from '../../common/approvals/approvals.service';
import type { AppConfig } from '../../config';
import { CLOCK, type Clock } from '../../core/clock';
import { APP_CONFIG } from '../../core/config.module';
import { TenantTransaction } from '../../core/database';
import { mapUnique } from '../../core/db-errors';
import { AppError, Errors } from '../../core/errors';
import { FieldCrypto } from '../../core/field-crypto';
import { type Tx, currentContext } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';
import { LedgerService } from '../ledger/ledger.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

const iso = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : d == null ? null : String(d));

export const invoiceDto = (r: Row) => ({
  id: r.id,
  schemeId: r.scheme_id,
  supplierId: r.supplier_id,
  invoiceNo: r.invoice_no,
  invoiceDate: iso(r.invoice_date),
  dueDate: iso(r.due_date),
  amountCents: Number(r.amount_cents),
  gstCents: Number(r.gst_cents),
  subtotalCents: r.subtotal_cents != null ? Number(r.subtotal_cents) : null,
  discountCents: r.discount_cents != null ? Number(r.discount_cents) : 0,
  currency: r.currency ?? 'AUD',
  fundId: r.fund_id ?? null,
  accountId: r.account_id ?? null,
  workOrderId: r.work_order_id ?? null,
  documentId: r.document_id ?? null,
  aiExtractionId: r.ai_extraction_id ?? null,
  processingStatus: r.processing_status ?? 'CONFIRMED',
  status: r.status,
  approvalRoute: r.approval_route ?? null,
  journalEntryId: r.journal_entry_id ?? null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

// ------------------------------------------------------------------ routing (pure)

export interface ApprovalThresholds {
  staffThresholdCents: number;
  committeeThresholdCents: number;
}
/** BR-ST-14 defaults ($1,000 / $5,000). */
export const DEFAULT_APPROVAL_THRESHOLDS: ApprovalThresholds = { staffThresholdCents: 100_000, committeeThresholdCents: 500_000 };
export type ApprovalRoute = 'auto' | 'staff' | 'manager' | 'committee';

export function approvalRoute(amountCents: number, hasApprovedWorkOrder: boolean, t: ApprovalThresholds = DEFAULT_APPROVAL_THRESHOLDS): ApprovalRoute {
  if (amountCents > t.committeeThresholdCents) return 'committee';
  if (amountCents > t.staffThresholdCents) return 'manager';
  return hasApprovedWorkOrder ? 'auto' : 'staff';
}

export const ROUTE_ROLES: Record<Exclude<ApprovalRoute, 'auto'>, string[]> = {
  staff: ['strata_manager', 'strata_accountant'],
  manager: ['strata_manager'],
  committee: ['committee_member'],
};

/** First day of the fiscal year containing `date` (fiscal year N starts on N-<fyStartMonth>-01). */
export function fiscalYearOf(date: string, fyStartMonth: number) {
  const [y, m] = date.split('-').map(Number) as [number, number];
  const year = m >= fyStartMonth ? y : y - 1;
  const start = `${year}-${String(fyStartMonth).padStart(2, '0')}-01`;
  const endYear = fyStartMonth === 1 ? year : year + 1;
  const endMonth = fyStartMonth === 1 ? 12 : fyStartMonth - 1;
  const lastDay = new Date(Date.UTC(endYear, endMonth, 0)).getUTCDate();
  return { year, start, end: `${endYear}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}` };
}

@Injectable()
export class InvoicesService implements OnModuleInit {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    private readonly approvals: ApprovalsService,
    private readonly ledger: LedgerService,
    private readonly crypto: FieldCrypto,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private get tenantId(): string {
    return this.tenantTx.currentTenantId();
  }

  onModuleInit() {
    this.approvals.registerHandler('supplier_invoice', async (req, decision) => {
      const inv = await this.tx.selectFrom('strata.supplier_invoices').selectAll().where('id', '=', req.subject_id).executeTakeFirst();
      if (!inv || inv.status !== 'pending_approval') return; // nothing to move (e.g. the invoice was voided meanwhile)
      if (decision === 'approve') await this.approve(inv, 'approval');
      else await this.setStatus(inv, 'rejected', 'strata.invoice.reject');
    });
  }

  private async today(): Promise<string> {
    const t = await this.tx.selectFrom('platform.tenants').select('timezone').where('id', '=', this.tenantId).executeTakeFirst();
    return localDate(this.clock.now(), (t?.timezone as string | undefined) ?? 'Australia/Brisbane');
  }

  /** The scheme, if the caller can reach it for `permission`; 404 otherwise. */
  private async scheme(schemeId: string, permission: PermissionKey) {
    const scope = scopeOf(currentContext()?.principal, permission);
    const s = await this.tx
      .selectFrom('strata.schemes')
      .selectAll()
      .where('id', '=', schemeId)
      .where('deleted_at', 'is', null)
      .where((eb) => scopeWhere(eb, { ...scope, lotIds: [], ownLotsOf: undefined }, { scheme: 'id' }))
      .executeTakeFirst();
    if (!s) throw Errors.notFound('Scheme not found');
    return s as Row;
  }

  /** An invoice whose scheme the caller can reach for `permission`; 404 otherwise. */
  private async invoice(id: string, permission: PermissionKey) {
    const inv = await this.tx.selectFrom('strata.supplier_invoices').selectAll().where('id', '=', id).executeTakeFirst();
    if (!inv) throw Errors.notFound('Supplier invoice not found');
    const scheme = await this.scheme(inv.scheme_id as string, permission).catch(() => null);
    if (!scheme) throw Errors.notFound('Supplier invoice not found');
    return { inv: inv as Row, scheme };
  }

  private async setStatus(inv: Row, status: string, action: string, extra: Row = {}) {
    const row = await this.tx.updateTable('strata.supplier_invoices').set({ status, ...extra }).where('id', '=', inv.id).returningAll().executeTakeFirstOrThrow();
    await this.changes.record(
      this.tx,
      { action, entityType: 'supplier_invoice', entityId: inv.id, before: invoiceDto(inv), after: invoiceDto(row) },
      { type: `strata.invoice.${status}`, subject: { type: 'supplier_invoice', id: inv.id }, data: { invoiceId: inv.id, schemeId: inv.scheme_id, status } },
    );
    return row as Row;
  }

  /** Approved: post DR expense (fund) [+ DR 2200 GST] / CR 2000 (supplier) and keep the entry id. */
  private async approve(inv: Row, how: 'approval' | 'auto') {
    const coding = await this.coding(inv.scheme_id, inv.fund_id, inv.account_id);
    const gst = Number(inv.gst_cents);
    const entryId = await this.ledger.supplierInvoice({
      schemeId: inv.scheme_id,
      supplierId: inv.supplier_id,
      expenseCode: coding.accountCode,
      fund: coding.fund,
      netCents: Number(inv.amount_cents) - gst,
      gstCents: gst,
      date: await this.today(),
      invoiceId: inv.id,
      memo: `Supplier invoice ${inv.invoice_no}`,
    });
    return this.setStatus(inv, 'approved', how === 'auto' ? 'strata.invoice.auto_approve' : 'strata.invoice.approve', { journal_entry_id: entryId, processing_status: 'POSTED', ...(how === 'auto' ? { approval_route: 'auto' } : {}) });
  }

  /** The account must be a 5xxx expense account and the fund the admin or capital works fund, both of this scheme. */
  private async coding(schemeId: string, fundId: string, accountId: string) {
    const fund = await this.tx.selectFrom('strata.funds').select(['id', 'type']).where('id', '=', fundId).where('scheme_id', '=', schemeId).executeTakeFirst();
    const account = await this.tx.selectFrom('strata.gl_accounts').select(['id', 'code', 'type']).where('id', '=', accountId).where('scheme_id', '=', schemeId).executeTakeFirst();
    const errors = [];
    if (!fund || (fund.type !== 'admin' && fund.type !== 'capital_works')) errors.push({ path: '/fundId', code: 'INVALID_FUND', message: "must be this scheme's admin or capital works fund" });
    if (!account || account.type !== 'expense' || !/^5\d{3}$/.test(account.code as string)) errors.push({ path: '/accountId', code: 'NOT_EXPENSE', message: "must be one of this scheme's 5xxx expense accounts" });
    if (errors.length) throw Errors.validation(errors);
    return { fund: fund!.type as 'admin' | 'capital_works', accountCode: account!.code as string };
  }

  /** BR-ST-15: approved budget line (fund, account, fiscal year of the invoice) − actuals posted to it that year. */
  async budgetRemaining(inv: Row, scheme: Row) {
    if (!inv.fund_id || !inv.account_id) return null;
    const fy = fiscalYearOf(iso(inv.invoice_date)!, Number(scheme.fy_start_month));
    const line = await this.tx
      .selectFrom('strata.budget_lines as l')
      .innerJoin('strata.budgets as b', 'b.id', 'l.budget_id')
      .select((eb) => eb.fn.sum<string>('l.amount_cents').as('cents'))
      .where('b.scheme_id', '=', inv.scheme_id)
      .where('b.fiscal_year', '=', fy.year)
      .where('b.status', '=', 'approved')
      .where('l.fund_id', '=', inv.fund_id)
      .where('l.account_id', '=', inv.account_id)
      .executeTakeFirst();
    if (line?.cents == null) return null;
    const actual = await this.tx
      .selectFrom('strata.ledger_lines as ll')
      .innerJoin('strata.journal_entries as je', 'je.id', 'll.journal_entry_id')
      .select((eb) => eb.fn.coalesce(eb.fn.sum<string>(eb('ll.debit_cents', '-', eb.ref('ll.credit_cents'))), eb.val('0')).as('cents'))
      .where('ll.scheme_id', '=', inv.scheme_id)
      .where('ll.account_id', '=', inv.account_id)
      .where('ll.fund_id', '=', inv.fund_id)
      .where('je.entry_date', '>=', fy.start)
      .where('je.entry_date', '<=', fy.end)
      .executeTakeFirst();
    return { fiscalYear: fy.year, budgetCents: Number(line.cents), actualCents: Number(actual?.cents ?? 0), remainingCents: Number(line.cents) - Number(actual?.cents ?? 0) };
  }

  // ------------------------------------------------------------------ routes

  async list(schemeId: string) {
    await this.scheme(schemeId, 'strata.invoice.code');
    const rows = await this.tx.selectFrom('strata.supplier_invoices').selectAll().where('scheme_id', '=', schemeId).orderBy('created_at', 'desc').execute();
    return { items: rows.map(invoiceDto) };
  }

  async create(schemeId: string, input: {
    supplierId: string;
    invoiceNo: string;
    invoiceDate: string;
    dueDate?: string;
    amountCents: number;
    gstCents?: number;
    subtotalCents?: number;
    discountCents?: number;
    currency?: string;
    documentId?: string;
    aiExtractionId?: string;
    processingStatus?: string;
  }) {
    await this.scheme(schemeId, 'strata.invoice.code');
    const supplier = await this.tx.selectFrom('common.suppliers').select('id').where('id', '=', input.supplierId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!supplier) throw Errors.notFound('Supplier not found');
    if ((input.gstCents ?? 0) > input.amountCents) throw Errors.validation([{ path: '/gstCents', code: 'GST_EXCEEDS_AMOUNT', message: 'GST cannot exceed the invoice amount' }]);

    const id = randomUUID();
    const row = await mapUnique(
      () =>
        this.tx
          .insertInto('strata.supplier_invoices')
          .values({
            id,
            tenant_id: this.tenantId,
            scheme_id: schemeId,
            supplier_id: input.supplierId,
            invoice_no: input.invoiceNo,
            invoice_date: input.invoiceDate,
            due_date: input.dueDate ?? null,
            amount_cents: input.amountCents,
            gst_cents: input.gstCents ?? 0,
            subtotal_cents: input.subtotalCents ?? null,
            discount_cents: input.discountCents ?? 0,
            currency: input.currency ?? 'AUD',
            document_id: input.documentId ?? null,
            ai_extraction_id: input.aiExtractionId ?? null,
            processing_status: input.processingStatus ?? 'CONFIRMED',
            status: 'received',
          })
          .returningAll()
          .executeTakeFirstOrThrow(),
      [{ match: 'supplier_invoice_dup', code: 'DUPLICATE_INVOICE', detail: 'This supplier already has an invoice with that number' }],
    );

    await this.changes.record(
      this.tx,
      { action: 'strata.invoice.create', entityType: 'supplier_invoice', entityId: id, after: invoiceDto(row) },
      { type: 'strata.invoice.created', subject: { type: 'supplier_invoice', id }, data: { invoiceId: id, schemeId } },
    );
    return invoiceDto(row);
  }

  async code(id: string, input: { fundId: string; accountId: string; workOrderId?: string }) {
    const { inv } = await this.invoice(id, 'strata.invoice.code');
    if (inv.status !== 'received' && inv.status !== 'coded') throw new AppError(409, 'INVALID_STATE', { detail: `invoice is ${inv.status}` });
    await this.coding(inv.scheme_id, input.fundId, input.accountId);
    if (input.workOrderId) {
      const wo = await this.tx.selectFrom('strata.work_orders').select('id').where('id', '=', input.workOrderId).where('scheme_id', '=', inv.scheme_id).executeTakeFirst();
      if (!wo) throw Errors.validation([{ path: '/workOrderId', code: 'NOT_FOUND', message: 'no work order with this id in the scheme' }]);
    }

    const updated = await this.tx
      .updateTable('strata.supplier_invoices')
      .set({ fund_id: input.fundId, account_id: input.accountId, work_order_id: input.workOrderId ?? null, status: 'coded' })
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow();
    await this.changes.record(
      this.tx,
      { action: 'strata.invoice.code', entityType: 'supplier_invoice', entityId: id, before: invoiceDto(inv), after: invoiceDto(updated) },
      { type: 'strata.invoice.coded', subject: { type: 'supplier_invoice', id }, data: { invoiceId: id, schemeId: inv.scheme_id } },
    );
    return invoiceDto(updated);
  }

  /** A work order counts as approved when it has an approved amount covering the invoice and is past draft. */
  private async hasApprovedWorkOrder(inv: Row) {
    if (!inv.work_order_id) return false;
    const wo = await this.tx.selectFrom('strata.work_orders').select(['status', 'approved_amount_cents']).where('id', '=', inv.work_order_id).executeTakeFirst();
    return !!wo && wo.approved_amount_cents != null && Number(wo.approved_amount_cents) >= Number(inv.amount_cents) && !['draft', 'cancelled'].includes(wo.status as string);
  }

  async submitForApproval(id: string) {
    const { inv, scheme } = await this.invoice(id, 'strata.invoice.code');
    if (inv.status !== 'coded') throw new AppError(409, 'INVALID_STATE', { detail: 'invoice must be coded before submission' });

    const settings = ((scheme.settings as Row | null)?.invoiceApproval ?? {}) as Partial<ApprovalThresholds>;
    const thresholds = { ...DEFAULT_APPROVAL_THRESHOLDS, ...settings };
    const route = approvalRoute(Number(inv.amount_cents), await this.hasApprovedWorkOrder(inv), thresholds);
    const budget = await this.budgetRemaining(inv, scheme);

    if (route === 'auto') {
      const row = await this.approve(inv, 'auto');
      return { invoiceId: id, status: row.status as string, route, approvalId: null, budgetRemaining: budget };
    }

    const approval = await this.approvals.request({
      subjectType: 'supplier_invoice',
      subjectId: id,
      title: `Invoice ${inv.invoice_no}`,
      amountCents: Number(inv.amount_cents),
      approverScope: { roles: ROUTE_ROLES[route], scopeType: 'scheme', scopeId: inv.scheme_id },
      context: { schemeId: inv.scheme_id, supplierId: inv.supplier_id, invoiceNo: inv.invoice_no, invoiceDate: iso(inv.invoice_date), route, budgetRemaining: budget, documentId: inv.document_id ?? null },
    });

    await this.setStatus(inv, 'pending_approval', 'strata.invoice.submit', { approval_route: route });
    return { invoiceId: id, status: 'pending_approval', route, approvalId: approval.id, budgetRemaining: budget };
  }

  async submitPaymentBatch(invoiceIds: string[], actorId: string) {
    const unique = [...new Set(invoiceIds)];
    const invoices = await this.tx.selectFrom('strata.supplier_invoices').selectAll().where('id', 'in', unique).execute();
    // Invoices in schemes the caller cannot reach count as not found.
    const reachable: Row[] = [];
    for (const inv of invoices) if (await this.scheme(inv.scheme_id as string, 'strata.payment_batch.submit').catch(() => null)) reachable.push(inv);
    if (reachable.length !== unique.length) throw Errors.notFound('One or more invoices not found');

    const supplierIds = [...new Set(reachable.map((i) => i.supplier_id as string))];
    const suppliers = new Map((await this.tx.selectFrom('common.suppliers').selectAll().where('id', 'in', supplierIds).execute()).map((s) => [s.id as string, s as Row]));
    const errors = [];
    for (const inv of reachable) {
      const i = unique.indexOf(inv.id);
      const s = suppliers.get(inv.supplier_id)!;
      if (inv.status !== 'approved') errors.push({ path: `/invoiceIds/${i}`, code: 'INVOICE_NOT_APPROVED', message: `invoice ${inv.invoice_no} is ${inv.status}` });
      if (s.compliance_status === 'non_compliant') errors.push({ path: `/invoiceIds/${i}`, code: 'SUPPLIER_NON_COMPLIANT', message: `supplier ${s.name} is not compliant` });
      if (!s.bank_account_enc) errors.push({ path: `/invoiceIds/${i}`, code: 'SUPPLIER_NO_BANK_DETAILS', message: `supplier ${s.name} has no bank details` });
    }
    if (errors.length) throw Errors.validation(errors);

    const batchId = randomUUID();
    const totalCents = reachable.reduce((s, i) => s + Number(i.amount_cents), 0);
    await this.tx.insertInto('strata.payment_batches').values({ id: batchId, tenant_id: this.tenantId, status: 'submitted', total_cents: totalCents, submitted_by: actorId, submitted_at: this.clock.now() }).execute();
    for (const inv of reachable) {
      await this.tx.insertInto('strata.payment_batch_items').values({ batch_id: batchId, invoice_id: inv.id, tenant_id: this.tenantId, amount_cents: Number(inv.amount_cents), status: 'submitted' }).execute();
      await this.setStatus(inv, 'scheduled', 'strata.invoice.schedule', {});
    }

    // One bank payment per supplier per scheme (PROCUREMENT_AND_INVOICES.md "Payment batch").
    const groups = new Map<string, Row[]>();
    for (const inv of reachable) {
      const key = `${inv.supplier_id}:${inv.scheme_id}`;
      groups.set(key, [...(groups.get(key) ?? []), inv]);
    }
    const today = await this.today();
    const items: Array<{ invoiceId: string; status: 'processed' | 'failed'; bankPaymentId: string | null; failureReason: string | null }> = [];
    for (const group of groups.values()) {
      const first = group[0]!;
      const amountCents = group.reduce((s, i) => s + Number(i.amount_cents), 0);
      const result = await this.pay(suppliers.get(first.supplier_id)!, amountCents, group.map((i) => i.invoice_no as string).join(','));
      for (const inv of group) {
        const ok = result.status === 'accepted';
        await this.tx
          .updateTable('strata.payment_batch_items')
          .set({ status: ok ? 'processed' : 'failed', bank_payment_id: result.id, failure_reason: ok ? null : result.reason })
          .where('batch_id', '=', batchId)
          .where('invoice_id', '=', inv.id)
          .execute();
        const current = await this.tx.selectFrom('strata.supplier_invoices').selectAll().where('id', '=', inv.id).executeTakeFirstOrThrow();
        await this.setStatus(current, ok ? 'paid' : 'approved', ok ? 'strata.invoice.pay' : 'strata.invoice.payment_failed');
        items.push({ invoiceId: inv.id, status: ok ? 'processed' : 'failed', bankPaymentId: result.id, failureReason: ok ? null : result.reason });
      }
      if (result.status === 'accepted') {
        await this.ledger.supplierPayment({ schemeId: first.scheme_id, supplierId: first.supplier_id, amountCents, date: today, batchId, memo: `Payment batch ${batchId.slice(0, 8)}` });
      }
    }

    const failed = items.filter((i) => i.status === 'failed').length;
    const status = failed === 0 ? 'processed' : failed === items.length ? 'failed' : 'partially_failed';
    await this.tx.updateTable('strata.payment_batches').set({ status }).where('id', '=', batchId).execute();
    await this.changes.record(
      this.tx,
      { action: 'strata.payment_batch.submit', entityType: 'payment_batch', entityId: batchId, after: { totalCents, count: items.length, status, failed } },
      { type: 'strata.payment_batch.submitted', subject: { type: 'payment_batch', id: batchId }, data: { batchId, totalCents, status, invoiceIds: unique } },
    );
    return { id: batchId, status, totalCents, count: items.length, items };
  }

  /** One payment to the bank adapter (mock: POST /bank/payments). A transport error or non-2xx counts as rejected. */
  private async pay(supplier: Row, amountCents: number, reference: string): Promise<{ id: string | null; status: 'accepted' | 'rejected'; reason: string | null }> {
    const bank = JSON.parse(this.crypto.decrypt(supplier.bank_account_enc as Buffer, `common.suppliers:${this.tenantId}:${supplier.id}`)) as { bsb: string; accountNo: string; accountName: string };
    try {
      const res = await fetch(`${this.config.BANK_PROVIDER_URL}/payments`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ amountCents, bsb: bank.bsb, accountNo: bank.accountNo, accountName: bank.accountName, reference }),
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await res.json().catch(() => ({}))) as { id?: string; status?: string; error?: string };
      if (!res.ok) return { id: body.id ?? null, status: 'rejected', reason: `bank returned ${res.status}${body.error ? `: ${body.error}` : ''}` };
      return body.status === 'accepted' ? { id: body.id ?? null, status: 'accepted', reason: null } : { id: body.id ?? null, status: 'rejected', reason: `bank status ${body.status ?? 'unknown'}` };
    } catch (e) {
      return { id: null, status: 'rejected', reason: `bank unreachable: ${(e as Error).message}` };
    }
  }
}
