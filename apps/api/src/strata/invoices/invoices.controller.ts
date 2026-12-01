/**
 * Strata Supplier Invoices & Payment Batches API (VX-026; FR-ST-16, FR-ST-17). Rules are in InvoicesService.
 * Payment batches move money, so they need an Idempotency-Key (OPENAPI).
 */
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { StepUpMfa } from '../../auth/mfa';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { Errors } from '../../core/errors';
import { Idempotent } from '../../core/idempotency';
import { currentContext } from '../../core/request-context';
import { MAX_TRANSACTION_CENTS } from '../../core/money-limits';
import { ZodPipe } from '../../core/validation';
import { InvoicesService } from './invoices.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const createSchema = z
  .object({
    supplierId: z.string().uuid(),
    invoiceNo: z.string().trim().min(1).max(80),
    invoiceDate: date,
    dueDate: date.optional(),
    amountCents: z.number().int().positive().max(MAX_TRANSACTION_CENTS),
    gstCents: z.number().int().min(0).optional(),
    documentId: z.string().uuid().optional(),
  })
  .strict();

const codeSchema = z.object({ fundId: z.string().uuid(), accountId: z.string().uuid(), workOrderId: z.string().uuid().optional() }).strict();
const batchSchema = z.object({ invoiceIds: z.array(z.string().uuid()).min(1).max(100) }).strict();
const batchQuery = z.object({ status: z.enum(['draft', 'submitted', 'unconfirmed', 'processed', 'partially_failed', 'failed', 'cancelled']).optional() }).strict();
const actor = () => {
  const id = currentContext()?.principal?.actorId;
  if (!id) throw Errors.unauthenticated();
  return id;
};

@Controller('strata')
export class InvoicesController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly invoices: InvoicesService,
  ) {}

  @Get('schemes/:id/invoices')
  @Permission('strata.invoice.code')
  list(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.invoices.list(id));
  }

  @Post('schemes/:id/invoices')
  @Permission('strata.invoice.code')
  create(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>) {
    return this.tenantTx.run(() => this.invoices.create(id, body));
  }

  @Post('invoices/:id/code')
  @Permission('strata.invoice.code')
  code(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(codeSchema)) body: z.infer<typeof codeSchema>) {
    return this.tenantTx.run(() => this.invoices.code(id, body));
  }

  @Post('invoices/:id/submit')
  @Permission('strata.invoice.code')
  submit(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.invoices.submitForApproval(id));
  }

  // Payment batches (BACKEND_AUDIT M7, SM-11): draft → approve (sends to the bank) or cancel.
  @Post('payment-batches')
  @Permission('strata.payment_batch.submit')
  @StepUpMfa()
  @Idempotent()
  createBatch(@Body(new ZodPipe(batchSchema)) body: z.infer<typeof batchSchema>) {
    const actorId = actor();
    return this.tenantTx.run(() => this.invoices.createPaymentBatch(body.invoiceIds, actorId));
  }

  @Get('payment-batches')
  @Permission('strata.payment_batch.submit')
  listBatches(@Query(new ZodPipe(batchQuery)) q: z.infer<typeof batchQuery>) {
    return this.tenantTx.run(() => this.invoices.listPaymentBatches(q.status));
  }

  @Get('payment-batches/:id')
  @Permission('strata.payment_batch.submit')
  getBatch(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.invoices.getPaymentBatch(id));
  }

  /** Sends money: Idempotency-Key, and a draft is approved once (row lock + state check). */
  @Post('payment-batches/:id/approve')
  @HttpCode(200)
  @Permission('strata.payment_batch.submit')
  @StepUpMfa()
  @Idempotent({ ttlHours: 168 })
  approveBatch(@Param('id', ParseUUIDPipe) id: string) {
    const actorId = actor();
    return this.tenantTx.run(() => this.invoices.approvePaymentBatch(id, actorId));
  }

  /** FIX-09: asks the bank again about an unconfirmed batch; re-sends with the original keys, so it never pays twice. */
  @Post('payment-batches/:id/confirm')
  @HttpCode(200)
  @Permission('strata.payment_batch.submit')
  @StepUpMfa()
  @Idempotent({ ttlHours: 168 })
  confirmBatch(@Param('id', ParseUUIDPipe) id: string) {
    const actorId = actor();
    return this.tenantTx.run(() => this.invoices.confirmPaymentBatch(id, actorId));
  }

  @Post('payment-batches/:id/cancel')
  @HttpCode(200)
  @Permission('strata.payment_batch.submit')
  cancelBatch(@Param('id', ParseUUIDPipe) id: string) {
    const actorId = actor();
    return this.tenantTx.run(() => this.invoices.cancelPaymentBatch(id, actorId));
  }
}
