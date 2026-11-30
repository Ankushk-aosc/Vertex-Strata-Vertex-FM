/**
 * FM service requests and work orders HTTP API (docs/07-api/API_CATALOG.md FM rows 137–147; OPENAPI /fm/service-requests,
 * /fm/work-orders). Additions flagged in Plane: GET /fm/service-requests (list), GET /fm/work-orders/{id}/events,
 * POST /fm/work-orders/{id}/check-in and /checklist (the catalogue folds them into /fm/me/sync).
 */
import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { Permission, PermissionCheckedInHandler } from '../../auth/rbac/rbac';
import type { AppConfig } from '../../config';
import { APP_CONFIG } from '../../core/config.module';
import { TenantTransaction } from '../../core/database';
import { type ListSpec, applyFilters, parseListQuery } from '../../core/list-query';
import { listPage } from '../../core/pagination';
import { ZodPipe } from '../../core/validation';
import { WORK_ORDER_STATES } from '../domain/work-order';
import { WorkOrdersService, serviceRequestDto, workOrderDto } from './work-orders.service';

const priority = z.enum(['P1', 'P2', 'P3', 'P4']);
const money = z.object({ amountCents: z.number().int().min(0), currency: z.string().regex(/^[A-Z]{3}$/).optional() }).strict();
const geo = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracyM: z.number().min(0).optional() }).strict();
const category = z.string().min(1).max(60);

const requestSchema = z
  .object({
    propertyId: z.string().uuid(),
    locationId: z.string().uuid().optional(),
    assetId: z.string().uuid().optional(),
    category,
    description: z.string().min(1).max(4000),
    source: z.enum(['staff', 'portal', 'email', 'api']).optional(),
    requesterContactId: z.string().uuid().optional(),
    accessConsent: z.object({ granted: z.boolean(), window: z.string().max(200).optional() }).strict().optional(),
    external: z.object({ provider: z.string().min(1).max(50), externalId: z.string().min(1).max(200) }).strict().optional(),
  })
  .strict();
const triageSchema = z.object({ priority, category, assetId: z.string().uuid().optional(), convert: z.boolean().optional(), nte: money.optional(), trade: z.string().max(40).optional() }).strict();
const closeSchema = z.object({ reason: z.string().max(500).optional() }).strict();
const checklistItem = z.object({ id: z.string().uuid().optional(), label: z.string().min(1).max(200), required: z.boolean().optional(), done: z.boolean().optional() }).strict();
const workOrderSchema = z
  .object({
    propertyId: z.string().uuid(),
    locationId: z.string().uuid().optional(),
    assetId: z.string().uuid().optional(),
    priority,
    category,
    trade: z.string().max(40).optional(),
    description: z.string().min(1).max(4000),
    type: z.enum(['reactive', 'planned', 'inspection', 'project']).optional(),
    nte: money.optional(),
    checklist: z.array(checklistItem.omit({ id: true, done: true })).max(50).optional(),
  })
  .strict();
const patchSchema = z.object({ description: z.string().min(1).max(4000).optional(), category: category.optional(), trade: z.string().max(40).optional(), nte: money.nullable().optional(), checklist: z.array(checklistItem).max(50).optional() }).strict();
const assignSchema = z
  .object({ technicianId: z.string().uuid().optional(), supplierId: z.string().uuid().optional(), scheduledStart: z.string().datetime({ offset: true }).optional(), scheduledEnd: z.string().datetime({ offset: true }).optional() })
  .strict()
  .refine((b) => !!b.technicianId !== !!b.supplierId, { message: 'give exactly one of technicianId or supplierId', path: ['technicianId'] });
const transitionSchema = z
  .object({ to: z.enum(WORK_ORDER_STATES), clientEventId: z.string().uuid(), reason: z.string().max(200).optional(), note: z.string().max(2000).optional(), geo: geo.optional(), occurredAt: z.string().datetime({ offset: true }).optional() })
  .strict();
const checkInSchema = z.object({ clientEventId: z.string().uuid(), geo: geo.optional(), occurredAt: z.string().datetime({ offset: true }).optional() }).strict();
const checklistSchema = z.object({ items: z.array(z.object({ id: z.string().uuid(), done: z.boolean() }).strict()).min(1).max(50) }).strict();
const timeSchema = z.object({ minutes: z.number().int().min(1).max(24 * 60) }).strict();
const materialSchema = z.object({ description: z.string().min(1).max(200), qty: z.number().positive().max(100_000), unitCostCents: z.number().int().min(0) }).strict();
const variationSchema = z.object({ costEstimate: money, reason: z.string().max(2000).optional() }).strict();
const evidenceSchema = z.object({ documentId: z.string().uuid(), kind: z.enum(['before', 'after', 'signature', 'other']), capturedAt: z.string().datetime({ offset: true }).optional() }).strict();

const requestSpec: ListSpec = {
  filters: { status: { column: 'r.status', type: 'text' }, propertyId: { column: 'r.property_id', type: 'uuid' } },
  sortable: { createdAt: { column: 'r.created_at', type: 'timestamptz' }, number: { column: 'r.number', type: 'text' } },
  defaultSort: '-createdAt',
  id: { column: 'r.id', type: 'uuid' },
};
const workOrderSpec: ListSpec = {
  filters: {
    status: { column: 'w.status', type: 'text' },
    priority: { column: 'w.priority', type: 'text' },
    propertyId: { column: 'w.property_id', type: 'uuid' },
    assetId: { column: 'w.asset_id', type: 'uuid' },
    slaState: { column: 'w.sla_state', type: 'text' },
  },
  sortable: { createdAt: { column: 'w.created_at', type: 'timestamptz' }, number: { column: 'w.number', type: 'text' }, completeDueAt: { column: 'w.complete_due_at', type: 'timestamptz' } },
  defaultSort: '-createdAt',
  id: { column: 'w.id', type: 'uuid' },
};

const nteCents = (m?: { amountCents: number } | null) => (m === null ? null : m?.amountCents);

@Controller('fm')
export class WorkOrdersController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly wo: WorkOrdersService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  // ---- service requests
  @Post('service-requests')
  @Permission('fm.request.create')
  async createRequest(@Body(new ZodPipe(requestSchema)) body: z.infer<typeof requestSchema>, @Res({ passthrough: true }) reply: FastifyReply) {
    const r = await this.tenantTx.run(() => this.wo.createRequest(body));
    reply.status(r.created ? 201 : 200);
    return r.request;
  }

  @Get('service-requests')
  @Permission('fm.request.triage')
  listRequests(@Query() query: Record<string, unknown>) {
    const list = parseListQuery(query, requestSpec);
    return this.tenantTx.run(async (tx) => {
      const page = await listPage(applyFilters(this.wo.requestsQuery(), list, requestSpec), list, { secret: this.config.CURSOR_SECRET, tx });
      return { ...page, data: page.data.map(serviceRequestDto) };
    });
  }

  @Post('service-requests/:id/triage')
  @Permission('fm.request.triage')
  @HttpCode(200)
  async triage(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(triageSchema)) body: z.infer<typeof triageSchema>) {
    const r = await this.tenantTx.run(() => this.wo.triage(id, { ...body, nteCents: nteCents(body.nte) ?? undefined }));
    return r.workOrder ?? r.request;
  }

  @Post('service-requests/:id/reject')
  @Permission('fm.request.triage')
  @HttpCode(200)
  reject(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(closeSchema)) body: z.infer<typeof closeSchema>) {
    return this.tenantTx.run(() => this.wo.closeRequest(id, 'rejected', body.reason));
  }

  @Post('service-requests/:id/mark-duplicate')
  @Permission('fm.request.triage')
  @HttpCode(200)
  duplicate(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(closeSchema)) body: z.infer<typeof closeSchema>) {
    return this.tenantTx.run(() => this.wo.closeRequest(id, 'duplicate', body.reason));
  }

  // ---- work orders
  @Post('work-orders')
  @Permission('fm.workorder.manage')
  createWorkOrder(@Body(new ZodPipe(workOrderSchema)) body: z.infer<typeof workOrderSchema>) {
    return this.tenantTx.run(() => this.wo.createWorkOrder({ ...body, nteCents: nteCents(body.nte) ?? undefined }));
  }

  /**
   * Property picker (no property admin needed). Default: properties in the caller's fm.workorder.read reach, for filters
   * on Ops Centre, Analytics and the planner. ?purpose=create: fm.workorder.manage reach, for the create form.
   */
  @Get('work-orders/property-options')
  @Permission('fm.workorder.read')
  propertyOptions(@Query(new ZodPipe(z.object({ purpose: z.enum(['read', 'create']).optional() }).strict())) q: { purpose?: 'read' | 'create' }) {
    return this.tenantTx.run(async () => ({ data: await this.wo.propertyOptions(q.purpose) }));
  }

  @Get('work-orders')
  @Permission('fm.workorder.read')
  list(@Query() query: Record<string, unknown>) {
    const list = parseListQuery(query, workOrderSpec);
    return this.tenantTx.run(async (tx) => {
      const t = await this.wo.tenant();
      const page = await listPage(applyFilters(this.wo.listQuery(), list, workOrderSpec), list, { secret: this.config.CURSOR_SECRET, tx });
      return { ...page, data: page.data.map((r) => workOrderDto(r, t.currency)) };
    });
  }

  /** Technician / contractor "my jobs" (FR-FM-10); same reach rules as the list. */
  @Get('me/work-orders')
  @Permission('fm.workorder.read')
  mine(@Query() query: Record<string, unknown>) {
    return this.list(query);
  }

  @Get('work-orders/:id')
  @Permission('fm.workorder.read')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.wo.get(id));
  }

  @Patch('work-orders/:id')
  @Permission('fm.workorder.manage')
  patch(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(patchSchema)) body: z.infer<typeof patchSchema>) {
    const { nte, ...rest } = body;
    return this.tenantTx.run(() => this.wo.update(id, { ...rest, ...(nte !== undefined ? { nteCents: nteCents(nte) } : {}) }));
  }

  @Get('work-orders/:id/events')
  @Permission('fm.workorder.read')
  events(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async () => ({ data: await this.wo.events(id) }));
  }

  @Post('work-orders/:id/assign')
  @Permission('fm.workorder.assign')
  @HttpCode(200)
  assign(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(assignSchema)) body: z.infer<typeof assignSchema>) {
    return this.tenantTx.run(() => this.wo.assign(id, body));
  }

  /** Per-transition permission is checked in the service (API_CATALOG "per transition"). */
  @Post('work-orders/:id/transitions')
  @PermissionCheckedInHandler('fm.workorder.read')
  @HttpCode(200)
  async transition(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(transitionSchema)) body: z.infer<typeof transitionSchema>, @Res({ passthrough: true }) reply: FastifyReply) {
    const r = await this.tenantTx.run(() => this.wo.transition(id, body));
    if (r.replayed) reply.header('Idempotent-Replayed', 'true');
    return r.workOrder;
  }

  @Post('work-orders/:id/check-in')
  @Permission('fm.workorder.execute')
  @HttpCode(200)
  async checkIn(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(checkInSchema)) body: z.infer<typeof checkInSchema>, @Res({ passthrough: true }) reply: FastifyReply) {
    const r = await this.tenantTx.run(() => this.wo.checkIn(id, body));
    if (r.replayed) reply.header('Idempotent-Replayed', 'true');
    return r.workOrder;
  }

  @Post('work-orders/:id/checklist')
  @Permission('fm.workorder.execute')
  @HttpCode(200)
  checklist(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(checklistSchema)) body: z.infer<typeof checklistSchema>) {
    return this.tenantTx.run(() => this.wo.checklist(id, body.items));
  }

  @Post('work-orders/:id/time-entries')
  @Permission('fm.workorder.execute')
  time(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(timeSchema)) body: z.infer<typeof timeSchema>) {
    return this.tenantTx.run(() => this.wo.addTimeEntry(id, body));
  }

  @Post('work-orders/:id/materials')
  @Permission('fm.workorder.execute')
  material(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(materialSchema)) body: z.infer<typeof materialSchema>) {
    return this.tenantTx.run(() => this.wo.addMaterial(id, body));
  }

  /** VX-045: cost above NTE → awaiting_approval + a variation approval request for the client (BR-FM-09). */
  @Post('work-orders/:id/approval-requests')
  @Permission('fm.workorder.manage')
  variation(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(variationSchema)) body: z.infer<typeof variationSchema>) {
    return this.tenantTx.run(() => this.wo.requestVariation(id, { costEstimateCents: body.costEstimate.amountCents, reason: body.reason }));
  }

  @Post('work-orders/:id/evidence')
  @Permission('fm.workorder.execute')
  evidence(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(evidenceSchema)) body: z.infer<typeof evidenceSchema>) {
    return this.tenantTx.run(() => this.wo.addEvidence(id, body));
  }
}
