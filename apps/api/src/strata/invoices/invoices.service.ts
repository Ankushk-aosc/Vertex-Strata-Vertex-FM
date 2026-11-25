import { randomUUID } from 'node:crypto';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ApprovalsService } from '../../common/approvals/approvals.service';
import type { AppConfig } from '../../config';
import { CLOCK, type Clock } from '../../core/clock';
import { APP_CONFIG } from '../../core/config.module';
import { TenantTransaction } from '../../core/database';
import { AppError, Errors } from '../../core/errors';
import { type Tx } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export const invoiceDto = (r: Row) => ({
  id: r.id,
  schemeId: r.scheme_id,
  supplierId: r.supplier_id,
  invoiceNo: r.invoice_no,
  invoiceDate: r.invoice_date instanceof Date ? r.invoice_date.toISOString().slice(0, 10) : String(r.invoice_date),
  dueDate: r.due_date ? (r.due_date instanceof Date ? r.due_date.toISOString().slice(0, 10) : String(r.due_date)) : null,
  amountCents: Number(r.amount_cents),
  gstCents: Number(r.gst_cents),
  fundId: r.fund_id ?? null,
  accountId: r.account_id ?? null,
  workOrderId: r.work_order_id ?? null,
  documentId: r.document_id ?? null,
  status: r.status,
});

@Injectable()
export class InvoicesService implements OnModuleInit {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    private readonly approvals: ApprovalsService,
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
      const next = decision === 'approve' ? 'approved' : 'rejected';
      await this.tx.updateTable('strata.supplier_invoices').set({ status: next }).where('id', '=', req.subject_id).execute();
      await this.changes.record(
        this.tx,
        { action: `strata.invoice.${decision}`, entityType: 'supplier_invoice', entityId: req.subject_id, after: { status: next } },
        { type: `strata.invoice.${next}`, subject: { type: 'supplier_invoice', id: req.subject_id }, data: { invoiceId: req.subject_id, status: next } },
      );
    });
  }

  async list(schemeId: string) {
    const scheme = await this.tx.selectFrom('strata.schemes').select('id').where('id', '=', schemeId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!scheme) throw Errors.notFound('Scheme not found');
    const rows = await this.tx.selectFrom('strata.supplier_invoices').selectAll().where('scheme_id', '=', schemeId).orderBy('created_at', 'desc').execute();
    return { items: rows.map(invoiceDto) };
  }

  async create(schemeId: string, input: { supplierId: string; invoiceNo: string; invoiceDate: string; dueDate?: string; amountCents: number; gstCents?: number; documentId?: string }) {
    const scheme = await this.tx.selectFrom('strata.schemes').select('id').where('id', '=', schemeId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!scheme) throw Errors.notFound('Scheme not found');
    const supplier = await this.tx.selectFrom('common.suppliers').select('id').where('id', '=', input.supplierId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!supplier) throw Errors.notFound('Supplier not found');

    const id = randomUUID();
    const row = await this.tx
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
        document_id: input.documentId ?? null,
        status: 'received',
      })
      .returningAll()
      .executeTakeFirstOrThrow();

    await this.changes.record(
      this.tx,
      { action: 'strata.invoice.create', entityType: 'supplier_invoice', entityId: id, after: invoiceDto(row) },
      { type: 'strata.invoice.created', subject: { type: 'supplier_invoice', id }, data: { invoiceId: id, schemeId } },
    );
    return invoiceDto(row);
  }

  async code(id: string, input: { fundId: string; accountId: string; workOrderId?: string }) {
    const inv = await this.tx.selectFrom('strata.supplier_invoices').selectAll().where('id', '=', id).executeTakeFirst();
    if (!inv) throw Errors.notFound('Supplier invoice not found');
    if (inv.status !== 'received' && inv.status !== 'coded') throw new AppError(409, 'INVALID_STATE', { detail: `invoice is ${inv.status}` });

    const updated = await this.tx
      .updateTable('strata.supplier_invoices')
      .set({ fund_id: input.fundId, account_id: input.accountId, work_order_id: input.workOrderId ?? null, status: 'coded' })
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow();
    return invoiceDto(updated);
  }

  async submitForApproval(id: string) {
    const inv = await this.tx.selectFrom('strata.supplier_invoices').selectAll().where('id', '=', id).executeTakeFirst();
    if (!inv) throw Errors.notFound('Supplier invoice not found');
    if (inv.status !== 'coded') throw new AppError(409, 'INVALID_STATE', { detail: 'invoice must be coded before submission' });

    const approval = await this.approvals.request({
      subjectType: 'supplier_invoice',
      subjectId: id,
      title: `Invoice ${inv.invoice_no}`,
      amountCents: Number(inv.amount_cents),
      approverScope: { roles: ['strata_manager', 'strata_accountant', 'committee_member'], scopeType: 'scheme', scopeId: inv.scheme_id },
      context: { schemeId: inv.scheme_id, supplierId: inv.supplier_id, invoiceNo: inv.invoice_no },
    });

    await this.tx.updateTable('strata.supplier_invoices').set({ status: 'pending_approval' }).where('id', '=', id).execute();
    return { invoiceId: id, status: 'pending_approval', approvalId: approval.id };
  }

  async submitPaymentBatch(invoiceIds: string[], actorId: string) {
    const invoices = await this.tx.selectFrom('strata.supplier_invoices').selectAll().where('id', 'in', invoiceIds).execute();
    if (invoices.length !== invoiceIds.length) throw Errors.notFound('One or more invoices not found');
    for (const inv of invoices) {
      if (inv.status !== 'approved') throw new AppError(409, 'INVALID_STATE', { detail: `invoice ${inv.invoice_no} is ${inv.status}, expected approved` });
    }

    const totalCents = invoices.reduce((s, i) => s + Number(i.amount_cents), 0);
    const res = await fetch(`${this.config.BANK_PROVIDER_URL}/payments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ totalCents, items: invoices.map((i) => ({ invoiceId: i.id, amountCents: Number(i.amount_cents) })) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new AppError(502, 'EXTERNAL_PROVIDER_ERROR', { detail: `bank provider returned ${res.status}` });

    const batchId = randomUUID();
    await this.tx
      .insertInto('strata.payment_batches')
      .values({ id: batchId, tenant_id: this.tenantId, status: 'submitted', total_cents: totalCents, submitted_by: actorId, submitted_at: this.clock.now() })
      .execute();

    for (const inv of invoices) {
      await this.tx
        .insertInto('strata.payment_batch_items')
        .values({ batch_id: batchId, invoice_id: inv.id, tenant_id: this.tenantId, amount_cents: Number(inv.amount_cents), status: 'submitted' })
        .execute();
      await this.tx.updateTable('strata.supplier_invoices').set({ status: 'paid' }).where('id', '=', inv.id).execute();
    }

    await this.changes.record(
      this.tx,
      { action: 'strata.payment_batch.submit', entityType: 'payment_batch', entityId: batchId, after: { totalCents, count: invoices.length } },
      { type: 'strata.payment_batch.submitted', subject: { type: 'payment_batch', id: batchId }, data: { batchId, totalCents, invoiceIds } },
    );
    return { id: batchId, status: 'submitted', totalCents, count: invoices.length };
  }
}
