/**
 * Strata Supplier Invoices & Payment Batches API (VX-026; FR-ST-16, FR-ST-17). Rules are in InvoicesService.
 * Payment batches move money, so they need an Idempotency-Key (OPENAPI).
 */
import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { Errors } from '../../core/errors';
import { Idempotent } from '../../core/idempotency';
import { currentContext } from '../../core/request-context';
import { ZodPipe } from '../../core/validation';
import { InvoicesService } from './invoices.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const createSchema = z
  .object({
    supplierId: z.string().uuid(),
    invoiceNo: z.string().trim().min(1).max(80),
    invoiceDate: date,
    dueDate: date.optional(),
    amountCents: z.number().int().positive(),
    gstCents: z.number().int().min(0).optional(),
    subtotalCents: z.number().int().min(0).optional(),
    discountCents: z.number().int().min(0).optional(),
    currency: z.string().length(3).optional(),
    documentId: z.string().uuid().optional(),
    aiExtractionId: z.string().uuid().optional(),
    processingStatus: z.string().optional(),
  })
  .strict();

const codeSchema = z.object({ fundId: z.string().uuid(), accountId: z.string().uuid(), workOrderId: z.string().uuid().optional() }).strict();
const batchSchema = z.object({ invoiceIds: z.array(z.string().uuid()).min(1).max(100) }).strict();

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

  @Post('payment-batches')
  @Permission('strata.payment_batch.submit')
  @Idempotent()
  submitBatch(@Body(new ZodPipe(batchSchema)) body: z.infer<typeof batchSchema>) {
    const actorId = currentContext()?.principal?.actorId;
    if (!actorId) throw Errors.unauthenticated();
    return this.tenantTx.run(() => this.invoices.submitPaymentBatch(body.invoiceIds, actorId));
  }
}
