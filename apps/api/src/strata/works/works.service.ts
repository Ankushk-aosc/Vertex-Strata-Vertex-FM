/**
 * Strata Works: quote requests, quotes and strata works orders (BACKEND_AUDIT M2; WF-10, FR-ST-18;
 * docs/03-strata/PROCUREMENT_AND_INVOICES.md). Rules are in works.rules.ts.
 *
 * - A strata manager raises a quote request for a scheme and invites suppliers; only active suppliers that are not
 *   non-compliant can be invited or awarded (BR-SUP-01). Received quotes are recorded against the request
 *   (amount ex GST, GST, validity, optional document) and compared side by side.
 * - Accepting a quote: the request must be open and the quote received and still valid; BR-ST-17 needs two received
 *   quotes when the estimate is above the scheme threshold (default $5,000, settings.quotes.multipleQuotesAboveCents).
 *   Above the scheme's committee threshold (settings.invoiceApproval, default $5,000, as for invoices) the acceptance
 *   goes to the committee through the shared approvals engine (subject `quote`); otherwise it is final.
 * - Awarding creates the works order (SWO-000123, draft) with approved_amount = the quote total inc GST, declines the
 *   other quotes and marks the request awarded. A works order is created only from an awarded quote: its approved
 *   amount is what lets a matching invoice auto-approve (BR-ST-14), so it is never typed in.
 * - Works-order states: staff issue, accept, complete, invoice, close or cancel; a contractor (role scoped to its
 *   supplier) sees only its supplier's orders and may only accept an issued one or complete an accepted one.
 * - Every route is limited to schemes the caller reaches for strata.workorder.manage; out of reach is 404.
 * Default used, not signed off: the $5,000 multiple-quotes threshold and committee routing ("any one member").
 */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { localDate } from '@vertex/domain-kit';
import { sql } from 'kysely';
import { scopeOf, scopeWhere } from '../../auth/rbac/scope';
import { ApprovalsService } from '../../common/approvals/approvals.service';
import { CLOCK, type Clock } from '../../core/clock';
import { TenantTransaction } from '../../core/database';
import { AppError, Errors } from '../../core/errors';
import { type Tx, currentContext } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';
import { DEFAULT_APPROVAL_THRESHOLDS, ROUTE_ROLES } from '../invoices/invoices.service';
import { DEFAULT_MULTIPLE_QUOTES_ABOVE_CENTS, type WorkOrderStatus, canTransition, needsCommitteeApproval, quotesRequired } from './works.rules';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

const PERMISSION = 'strata.workorder.manage' as const;
const iso = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : d == null ? null : String(d));
const isoTime = (d: unknown) => (d instanceof Date ? d.toISOString() : d == null ? null : String(d));
const n = (v: unknown) => (v == null ? null : Number(v));

export interface QuoteRequestInput {
  title: string;
  scope: string;
  estimateCents?: number;
  dueDate?: string;
  supplierIds: string[];
}
export interface QuoteInput {
  supplierId: string;
  amountCents: number;
  gstCents?: number;
  validUntil?: string;
  documentId?: string;
}

@Injectable()
export class WorksService implements OnModuleInit {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    private readonly approvals: ApprovalsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  onModuleInit() {
    // Committee decision on a quote acceptance (subject `quote`): approve awards it, reject declines that quote.
    this.approvals.registerHandler('quote', async (req, decision) => {
      const quote = await this.tx.selectFrom('strata.quotes').selectAll().where('id', '=', req.subject_id).executeTakeFirst();
      if (!quote || quote.status !== 'pending_approval') return;
      const request = await this.tx.selectFrom('strata.quote_requests').selectAll().where('id', '=', quote.quote_request_id).executeTakeFirstOrThrow();
      if (decision === 'approve') await this.award(quote as Row, request as Row, 'committee');
      else await this.setQuoteStatus(quote as Row, 'declined', 'strata.quote.declined');
    });
  }

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private get tenantId(): string {
    return this.tenantTx.currentTenantId();
  }

  private async tenant() {
    const t = await this.tx.selectFrom('platform.tenants').select(['timezone', 'currency']).where('id', '=', this.tenantId).executeTakeFirstOrThrow();
    return { timezone: (t.timezone as string) ?? 'Australia/Brisbane', currency: String(t.currency).trim() };
  }

  private money(cents: number | null, currency: string) {
    return cents == null ? null : { amountCents: cents, currency };
  }

  // ------------------------------------------------------------------------------------------------------ reach

  /** Staff reach (full or scheme-scoped grant of strata.workorder.manage). */
  private staffScope() {
    const s = scopeOf(currentContext()?.principal, PERMISSION);
    return s.all || s.schemeIds.length ? s : null;
  }

  /** Suppliers the caller acts for as a contractor (role assignments scoped to a supplier). */
  private contractorSuppliers(): string[] {
    const roles = currentContext()?.principal?.roles ?? [];
    return roles.filter((r) => r.role === 'contractor' && r.scopeType === 'supplier' && r.scopeId).map((r) => r.scopeId as string);
  }

  /** The scheme if the caller (staff) reaches it; 404 otherwise. */
  private async scheme(schemeId: string) {
    const scope = this.staffScope();
    if (!scope) throw Errors.notFound('Scheme not found');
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

  private settings(scheme: Row) {
    const st = (scheme.settings ?? {}) as Row;
    return {
      multipleQuotesAboveCents: Number(st.quotes?.multipleQuotesAboveCents ?? DEFAULT_MULTIPLE_QUOTES_ABOVE_CENTS),
      committeeThresholdCents: Number(st.invoiceApproval?.committeeThresholdCents ?? DEFAULT_APPROVAL_THRESHOLDS.committeeThresholdCents),
    };
  }

  private async request(id: string) {
    const r = await this.tx.selectFrom('strata.quote_requests').selectAll().where('id', '=', id).executeTakeFirst();
    if (!r) throw Errors.notFound('Quote request not found');
    const scheme = await this.scheme(r.scheme_id as string).catch(() => {
      throw Errors.notFound('Quote request not found');
    });
    return { request: r as Row, scheme };
  }

  /** Suppliers that may be invited or awarded (BR-SUP-01): active and not non-compliant. */
  private async eligibleSuppliers(ids: string[], path: string) {
    const rows = ids.length ? await this.tx.selectFrom('common.suppliers').select(['id', 'name', 'status', 'compliance_status']).where('id', 'in', ids).where('deleted_at', 'is', null).execute() : [];
    const byId = new Map(rows.map((r) => [r.id as string, r as Row]));
    const errors = ids.flatMap((id, i) => {
      const s = byId.get(id);
      if (!s) return [{ path: `${path}/${i}`, code: 'NOT_FOUND', message: 'no supplier with this id' }];
      if (s.status !== 'active') return [{ path: `${path}/${i}`, code: 'SUPPLIER_INACTIVE', message: `${s.name} is not active` }];
      if (s.compliance_status === 'non_compliant') return [{ path: `${path}/${i}`, code: 'SUPPLIER_NON_COMPLIANT', message: `${s.name} is not compliant (BR-SUP-01)` }];
      return [];
    });
    if (errors.length) throw Errors.validation(errors);
    return byId;
  }

  // -------------------------------------------------------------------------------------------------------- DTOs

  private async quotesOf(requestId: string, currency: string) {
    const rows = await this.tx
      .selectFrom('strata.quotes as q')
      .innerJoin('common.suppliers as s', 's.id', 'q.supplier_id')
      .select(['q.id', 'q.quote_request_id', 'q.supplier_id', 'q.amount_cents', 'q.gst_cents', 'q.valid_until', 'q.document_id', 'q.status', 'q.received_at', 's.name as supplier_name', 's.compliance_status'])
      .where('q.quote_request_id', '=', requestId)
      .orderBy('q.created_at')
      .execute();
    return rows.map((q) => this.quoteDto(q as Row, currency));
  }

  private quoteDto(q: Row, currency: string) {
    const amount = n(q.amount_cents);
    const gst = amount == null ? null : (n(q.gst_cents) ?? 0);
    return {
      id: q.id,
      quoteRequestId: q.quote_request_id,
      supplierId: q.supplier_id,
      supplierName: (q.supplier_name as string | undefined) ?? null,
      supplierComplianceStatus: (q.compliance_status as string | undefined) ?? null,
      amount: this.money(amount, currency),
      gst: this.money(gst, currency),
      total: this.money(amount == null ? null : amount + (gst ?? 0), currency),
      validUntil: iso(q.valid_until),
      documentId: q.document_id ?? null,
      status: q.status,
      receivedAt: isoTime(q.received_at),
    };
  }

  private requestDto(r: Row, currency: string) {
    return {
      id: r.id,
      schemeId: r.scheme_id,
      title: r.title,
      scope: r.scope,
      estimate: this.money(n(r.estimate_cents), currency),
      dueDate: iso(r.due_date),
      status: r.status,
      createdAt: isoTime(r.created_at),
    };
  }

  private workOrderDto(w: Row, currency: string) {
    return {
      id: w.id,
      number: w.number,
      schemeId: w.scheme_id,
      supplierId: w.supplier_id,
      supplierName: (w.supplier_name as string | undefined) ?? null,
      quoteId: w.quote_id ?? null,
      scope: w.scope,
      approvedAmount: this.money(n(w.approved_amount_cents), currency),
      status: w.status,
      createdAt: isoTime(w.created_at),
    };
  }

  // ------------------------------------------------------------------------------------------- quote requests

  async createRequest(schemeId: string, input: QuoteRequestInput) {
    await this.scheme(schemeId);
    const supplierIds = [...new Set(input.supplierIds)];
    await this.eligibleSuppliers(supplierIds, '/supplierIds');
    const id = randomUUID();
    const row = await this.tx
      .insertInto('strata.quote_requests')
      .values({ id, tenant_id: this.tenantId, scheme_id: schemeId, title: input.title, scope: input.scope, estimate_cents: input.estimateCents ?? null, due_date: input.dueDate ?? null, status: 'open' })
      .returningAll()
      .executeTakeFirstOrThrow();
    await this.tx
      .insertInto('strata.quotes')
      .values(supplierIds.map((s) => ({ id: randomUUID(), tenant_id: this.tenantId, quote_request_id: id, supplier_id: s, status: 'invited' })))
      .execute();
    const { currency } = await this.tenant();
    const dto = this.requestDto(row as Row, currency);
    await this.changes.record(
      this.tx,
      { action: 'strata.quote_request.create', entityType: 'quote_request', entityId: id, after: { ...dto, invited: supplierIds } },
      { type: 'strata.quote_request.created', subject: { type: 'quote_request', id }, data: { quoteRequestId: id, schemeId, invitedSupplierIds: supplierIds } },
    );
    return this.getRequest(id);
  }

  async listRequests(schemeId: string) {
    await this.scheme(schemeId);
    const { currency } = await this.tenant();
    const rows = await this.tx
      .selectFrom('strata.quote_requests as r')
      .selectAll('r')
      .select((eb) => [
        eb.selectFrom('strata.quotes as q').select(sql<number>`count(*)::int`.as('c')).whereRef('q.quote_request_id', '=', 'r.id').where('q.amount_cents', 'is not', null).where('q.status', '<>', 'withdrawn').as('received_count'),
        eb.selectFrom('strata.quotes as q').select(sql<number>`count(*)::int`.as('c')).whereRef('q.quote_request_id', '=', 'r.id').as('invited_count'),
      ])
      .where('r.scheme_id', '=', schemeId)
      .orderBy('r.created_at', 'desc')
      .execute();
    return { data: rows.map((r) => ({ ...this.requestDto(r as Row, currency), quotesReceived: Number(r.received_count), suppliersInvited: Number(r.invited_count) })) };
  }

  async getRequest(id: string) {
    const { request, scheme } = await this.request(id);
    const { currency } = await this.tenant();
    const quotes = await this.quotesOf(id, currency);
    const s = this.settings(scheme);
    const received = quotes.filter((q) => q.amount !== null && q.status !== 'withdrawn');
    return {
      ...this.requestDto(request, currency),
      quotes,
      rules: {
        multipleQuotesAbove: { amountCents: s.multipleQuotesAboveCents, currency },
        committeeThreshold: { amountCents: s.committeeThresholdCents, currency },
        quotesReceived: received.length,
        quotesRequired: quotesRequired(n(request.estimate_cents), Math.max(0, ...received.map((q) => q.total?.amountCents ?? 0)), s.multipleQuotesAboveCents),
      },
    };
  }

  async cancelRequest(id: string) {
    const { request } = await this.request(id);
    if (request.status !== 'open') throw new AppError(409, 'INVALID_STATE', { detail: `the quote request is ${request.status}` });
    const pending = await this.tx.selectFrom('strata.quotes').select('id').where('quote_request_id', '=', id).where('status', '=', 'pending_approval').executeTakeFirst();
    if (pending) throw new AppError(409, 'INVALID_STATE', { detail: 'a quote is awaiting committee approval' });
    await this.tx.updateTable('strata.quote_requests').set({ status: 'cancelled' }).where('id', '=', id).execute();
    await this.tx.updateTable('strata.quotes').set({ status: 'withdrawn' }).where('quote_request_id', '=', id).where('status', 'in', ['invited', 'received']).execute();
    await this.changes.record(
      this.tx,
      { action: 'strata.quote_request.cancel', entityType: 'quote_request', entityId: id, before: { status: 'open' }, after: { status: 'cancelled' } },
      { type: 'strata.quote_request.cancelled', subject: { type: 'quote_request', id }, data: { quoteRequestId: id } },
    );
    return this.getRequest(id);
  }

  // ---------------------------------------------------------------------------------------------------- quotes

  /** Records a received quote for an invited supplier, or for a further supplier (who must be eligible). */
  async recordQuote(requestId: string, input: QuoteInput) {
    const { request } = await this.request(requestId);
    if (request.status !== 'open') throw new AppError(409, 'INVALID_STATE', { detail: `the quote request is ${request.status}` });
    await this.eligibleSuppliers([input.supplierId], '/supplierId');
    const existing = await this.tx.selectFrom('strata.quotes').selectAll().where('quote_request_id', '=', requestId).where('supplier_id', '=', input.supplierId).executeTakeFirst();
    if (existing && !['invited', 'received'].includes(existing.status as string)) throw new AppError(409, 'INVALID_STATE', { detail: `this supplier's quote is ${existing.status}` });
    const values = { amount_cents: input.amountCents, gst_cents: input.gstCents ?? 0, valid_until: input.validUntil ?? null, document_id: input.documentId ?? null, status: 'received', received_at: this.clock.now() };
    const id = (existing?.id as string | undefined) ?? randomUUID();
    if (existing) await this.tx.updateTable('strata.quotes').set(values).where('id', '=', id).execute();
    else await this.tx.insertInto('strata.quotes').values({ id, tenant_id: this.tenantId, quote_request_id: requestId, supplier_id: input.supplierId, ...values }).execute();
    await this.changes.record(
      this.tx,
      { action: 'strata.quote.record', entityType: 'quote', entityId: id, before: existing ? { status: existing.status, amountCents: n(existing.amount_cents) } : undefined, after: { status: 'received', amountCents: input.amountCents, gstCents: input.gstCents ?? 0 } },
      { type: 'strata.quote.received', subject: { type: 'quote', id }, data: { quoteId: id, quoteRequestId: requestId, supplierId: input.supplierId } },
    );
    const { currency } = await this.tenant();
    return (await this.quotesOf(requestId, currency)).find((q) => q.id === id)!;
  }

  /**
   * Accepts a quote: awarded at once (works order created), or sent to the committee when its total is above the
   * scheme's committee threshold. 422 QUOTES_REQUIRED when BR-ST-17 needs more received quotes.
   */
  async acceptQuote(quoteId: string) {
    const quote = await this.tx.selectFrom('strata.quotes').selectAll().where('id', '=', quoteId).executeTakeFirst();
    if (!quote) throw Errors.notFound('Quote not found');
    const { request, scheme } = await this.request(quote.quote_request_id as string).catch(() => {
      throw Errors.notFound('Quote not found');
    });
    if (request.status !== 'open') throw new AppError(409, 'INVALID_STATE', { detail: `the quote request is ${request.status}` });
    const pending = await this.tx.selectFrom('strata.quotes').select('id').where('quote_request_id', '=', request.id).where('status', '=', 'pending_approval').executeTakeFirst();
    if (pending) throw new AppError(409, 'APPROVAL_ALREADY_PENDING', { detail: 'a quote for this request is awaiting committee approval' });
    if (quote.status !== 'received') throw new AppError(409, 'INVALID_STATE', { detail: `the quote is ${quote.status}` });
    const { timezone, currency } = await this.tenant();
    const today = localDate(this.clock.now(), timezone);
    if (quote.valid_until && iso(quote.valid_until)! < today) throw new AppError(409, 'QUOTE_EXPIRED', { detail: `the quote was valid until ${iso(quote.valid_until)}` });
    await this.eligibleSuppliers([quote.supplier_id as string], '/supplierId');

    const s = this.settings(scheme);
    const total = Number(quote.amount_cents) + Number(quote.gst_cents ?? 0);
    // BR-ST-17 counts the quotes obtained: every quote with an amount that was not withdrawn.
    const received = await this.tx.selectFrom('strata.quotes').select(sql<number>`count(*)::int`.as('c')).where('quote_request_id', '=', request.id).where('amount_cents', 'is not', null).where('status', '<>', 'withdrawn').executeTakeFirstOrThrow();
    const required = quotesRequired(n(request.estimate_cents), total, s.multipleQuotesAboveCents);
    if (Number(received.c) < required) {
      throw Errors.validation([{ path: '/quotes', code: 'QUOTES_REQUIRED', message: `${required} received quotes are required above ${(s.multipleQuotesAboveCents / 100).toFixed(2)} ${currency} (BR-ST-17); ${received.c} received` }]);
    }

    if (needsCommitteeApproval(total, s.committeeThresholdCents)) {
      const supplier = await this.tx.selectFrom('common.suppliers').select('name').where('id', '=', quote.supplier_id).executeTakeFirstOrThrow();
      const approval = await this.approvals.request({
        subjectType: 'quote',
        subjectId: quoteId,
        title: `Quote from ${supplier.name as string}: ${request.title as string}`,
        amountCents: total,
        approverScope: { roles: ROUTE_ROLES.committee, scopeType: 'scheme', scopeId: request.scheme_id as string },
        context: { schemeId: request.scheme_id, quoteRequestId: request.id, supplierId: quote.supplier_id, route: 'committee' },
      });
      await this.setQuoteStatus(quote as Row, 'pending_approval', 'strata.quote.submitted');
      return { quote: (await this.quotesOf(request.id as string, currency)).find((q) => q.id === quoteId)!, status: 'pending_approval' as const, approvalId: approval.id as string, workOrder: null };
    }
    const workOrder = await this.award(quote as Row, request, 'manager');
    return { quote: (await this.quotesOf(request.id as string, currency)).find((q) => q.id === quoteId)!, status: 'awarded' as const, approvalId: null, workOrder };
  }

  private async setQuoteStatus(quote: Row, status: string, action: string) {
    await this.tx.updateTable('strata.quotes').set({ status }).where('id', '=', quote.id).execute();
    await this.changes.record(
      this.tx,
      { action, entityType: 'quote', entityId: quote.id, before: { status: quote.status }, after: { status } },
      { type: action, subject: { type: 'quote', id: quote.id }, data: { quoteId: quote.id, quoteRequestId: quote.quote_request_id } },
    );
  }

  /** Awards a quote: the works order (draft, approved amount = quote total), other quotes declined, request awarded. */
  private async award(quote: Row, request: Row, by: 'manager' | 'committee') {
    const total = Number(quote.amount_cents) + Number(quote.gst_cents ?? 0);
    await this.tx.updateTable('strata.quotes').set({ status: 'accepted' }).where('id', '=', quote.id).execute();
    await this.tx.updateTable('strata.quotes').set({ status: 'declined' }).where('quote_request_id', '=', request.id).where('id', '<>', quote.id).where('status', 'in', ['invited', 'received']).execute();
    await this.tx.updateTable('strata.quote_requests').set({ status: 'awarded' }).where('id', '=', request.id).execute();
    const id = randomUUID();
    const wo = await this.tx
      .insertInto('strata.work_orders')
      .values({ id, tenant_id: this.tenantId, scheme_id: request.scheme_id, number: await this.nextNumber(), supplier_id: quote.supplier_id, quote_id: quote.id, scope: request.scope, approved_amount_cents: total, status: 'draft' })
      .returningAll()
      .executeTakeFirstOrThrow();
    const { currency } = await this.tenant();
    const dto = this.workOrderDto(wo as Row, currency);
    await this.changes.record(
      this.tx,
      { action: 'strata.quote.accepted', entityType: 'quote', entityId: quote.id, before: { status: quote.status }, after: { status: 'accepted', by, workOrderId: id } },
      { type: 'strata.quote.accepted', subject: { type: 'quote', id: quote.id }, data: { quoteId: quote.id, quoteRequestId: request.id, workOrderId: id, totalCents: total, by } },
    );
    await this.changes.record(
      this.tx,
      { action: 'strata.workorder.create', entityType: 'strata_work_order', entityId: id, after: dto },
      { type: 'strata.workorder.created', subject: { type: 'strata_work_order', id }, data: { workOrderId: id, schemeId: request.scheme_id, supplierId: quote.supplier_id } },
    );
    return this.getWorkOrder(id, { skipReach: true });
  }

  /** Next SWO-000123 for the tenant (serialised per tenant). */
  private async nextNumber() {
    await sql`SELECT pg_advisory_xact_lock(hashtext(${`${this.tenantId}:SWO`}))`.execute(this.tx);
    const r = await sql<{ n: number }>`SELECT coalesce(max(substring(number from 5)::int), 0) + 1 AS n FROM strata.work_orders WHERE number LIKE 'SWO-%'`.execute(this.tx);
    return `SWO-${String(r.rows[0]!.n).padStart(6, '0')}`;
  }

  // ----------------------------------------------------------------------------------------------- works orders

  /** Works orders the caller reaches: staff by scheme scope, a contractor its supplier's. */
  private workOrdersInReach() {
    const staff = this.staffScope();
    const suppliers = this.contractorSuppliers();
    return this.tx
      .selectFrom('strata.work_orders as w')
      .innerJoin('common.suppliers as s', 's.id', 'w.supplier_id')
      .selectAll('w')
      .select('s.name as supplier_name')
      .where((eb) => {
        const ors = [];
        if (staff) ors.push(scopeWhere(eb, { ...staff, lotIds: [], ownLotsOf: undefined }, { scheme: 'w.scheme_id' }));
        if (suppliers.length) ors.push(eb('w.supplier_id', 'in', suppliers));
        return ors.length ? eb.or(ors) : sql<boolean>`false`;
      });
  }

  async listWorkOrders(filter: { schemeId?: string; status?: WorkOrderStatus }) {
    let q = this.workOrdersInReach();
    if (filter.schemeId) q = q.where('w.scheme_id', '=', filter.schemeId);
    if (filter.status) q = q.where('w.status', '=', filter.status);
    const rows = await q.orderBy('w.created_at', 'desc').limit(200).execute();
    const { currency } = await this.tenant();
    return { data: rows.map((w) => this.workOrderDto(w as Row, currency)) };
  }

  async getWorkOrder(id: string, opts: { skipReach?: boolean } = {}) {
    const base = opts.skipReach
      ? this.tx.selectFrom('strata.work_orders as w').innerJoin('common.suppliers as s', 's.id', 'w.supplier_id').selectAll('w').select('s.name as supplier_name')
      : this.workOrdersInReach();
    const w = await base.where('w.id', '=', id).executeTakeFirst();
    if (!w) throw Errors.notFound('Works order not found');
    const { currency } = await this.tenant();
    return this.workOrderDto(w as Row, currency);
  }

  async transition(id: string, to: WorkOrderStatus, note?: string) {
    const w = await this.workOrdersInReach().where('w.id', '=', id).executeTakeFirst();
    if (!w) throw Errors.notFound('Works order not found');
    const staff = this.staffScope();
    // Staff act on orders in their schemes; otherwise the caller reached it as the order's contractor.
    const actor = staff && (await this.scheme(w.scheme_id as string).then(() => true, () => false)) ? 'staff' : 'contractor';
    const from = w.status as WorkOrderStatus;
    if (!canTransition(from, to, actor)) {
      if (actor === 'contractor' && !['accepted', 'completed'].includes(to)) throw Errors.forbidden('A contractor can only accept or complete its works orders');
      throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: `Cannot go from ${from} to ${to}`, extensions: { from, to } });
    }
    await this.tx.updateTable('strata.work_orders').set({ status: to }).where('id', '=', id).execute();
    await this.changes.record(
      this.tx,
      { action: `strata.workorder.${to}`, entityType: 'strata_work_order', entityId: id, before: { status: from }, after: { status: to, note: note ?? null, by: actor } },
      { type: `strata.workorder.${to}`, subject: { type: 'strata_work_order', id }, data: { workOrderId: id, schemeId: w.scheme_id, supplierId: w.supplier_id, from, to } },
    );
    return this.getWorkOrder(id, { skipReach: true });
  }
}
