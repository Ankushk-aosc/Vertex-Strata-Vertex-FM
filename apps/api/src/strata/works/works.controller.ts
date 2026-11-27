/**
 * Strata Works API (BACKEND_AUDIT M2; WF-10, FR-ST-18; docs/07-api/OPENAPI.yaml). Rules are in WorksService.
 * Permission strata.workorder.manage throughout: strata managers in full; a contractor (supplier-scoped role) only
 * lists, reads, accepts and completes its own works orders (RBAC.md "O(accept/complete)").
 */
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { ZodPipe } from '../../core/validation';
import { WorksService } from './works.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date (YYYY-MM-DD)');
const STATUSES = ['draft', 'issued', 'accepted', 'completed', 'invoiced', 'closed', 'cancelled'] as const;

const requestSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    scope: z.string().trim().min(1).max(4000),
    estimateCents: z.number().int().positive().optional(),
    dueDate: date.optional(),
    supplierIds: z.array(z.string().uuid()).min(1).max(10),
  })
  .strict();
const quoteSchema = z
  .object({
    supplierId: z.string().uuid(),
    amountCents: z.number().int().positive(),
    gstCents: z.number().int().min(0).optional(),
    validUntil: date.optional(),
    documentId: z.string().uuid().optional(),
  })
  .strict()
  .refine((q) => (q.gstCents ?? 0) <= q.amountCents, { path: ['gstCents'], message: 'GST cannot exceed the amount' });
const transitionSchema = z.object({ to: z.enum(STATUSES), note: z.string().max(1000).optional() }).strict();
const listSchema = z.object({ schemeId: z.string().uuid().optional(), status: z.enum(STATUSES).optional() }).strict();

@Controller('strata')
export class WorksController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly works: WorksService,
  ) {}

  @Post('schemes/:id/quote-requests')
  @Permission('strata.workorder.manage')
  createRequest(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(requestSchema)) body: z.infer<typeof requestSchema>) {
    return this.tenantTx.run(() => this.works.createRequest(id, body));
  }

  @Get('schemes/:id/quote-requests')
  @Permission('strata.workorder.manage')
  listRequests(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.works.listRequests(id));
  }

  @Get('quote-requests/:id')
  @Permission('strata.workorder.manage')
  getRequest(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.works.getRequest(id));
  }

  @Post('quote-requests/:id/cancel')
  @HttpCode(200)
  @Permission('strata.workorder.manage')
  cancelRequest(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.works.cancelRequest(id));
  }

  @Post('quote-requests/:id/quotes')
  @Permission('strata.workorder.manage')
  recordQuote(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(quoteSchema)) body: z.infer<typeof quoteSchema>) {
    return this.tenantTx.run(() => this.works.recordQuote(id, body));
  }

  @Post('quotes/:id/accept')
  @HttpCode(200)
  @Permission('strata.workorder.manage')
  acceptQuote(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.works.acceptQuote(id));
  }

  @Get('work-orders')
  @Permission('strata.workorder.manage')
  listWorkOrders(@Query(new ZodPipe(listSchema)) q: z.infer<typeof listSchema>) {
    return this.tenantTx.run(() => this.works.listWorkOrders(q));
  }

  @Get('work-orders/:id')
  @Permission('strata.workorder.manage')
  getWorkOrder(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.works.getWorkOrder(id));
  }

  @Post('work-orders/:id/transitions')
  @HttpCode(200)
  @Permission('strata.workorder.manage')
  transition(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(transitionSchema)) body: z.infer<typeof transitionSchema>) {
    return this.tenantTx.run(() => this.works.transition(id, body.to, body.note));
  }
}
