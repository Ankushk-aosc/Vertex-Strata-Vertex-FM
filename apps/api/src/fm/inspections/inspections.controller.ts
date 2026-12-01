/**
 * FM inspections HTTP API (FX-07, FR-FM-14, FT-FM-16). Permissions reuse the work-order catalogue (no new keys):
 * - GET  /fm/inspection-templates            fm.workorder.read
 * - POST /fm/inspection-templates            fm.maintenanceplan.manage
 * - POST /fm/inspections                     fm.workorder.manage (creates the type-inspection work order)
 * - GET  /fm/inspections, /fm/inspections/:id fm.workorder.read (work-order reach)
 * - POST /fm/inspections/:id/results         fm.workorder.execute (the assignee, while in progress)
 * - POST /fm/inspections/:id/follow-ups      fm.workorder.manage (one reactive work order per failed item)
 */
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { ZodPipe } from '../../core/validation';
import { InspectionsService } from './inspections.service';

const priority = z.enum(['P1', 'P2', 'P3', 'P4']);
const templateSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    items: z.array(z.object({ label: z.string().trim().min(1).max(200), critical: z.boolean().optional() }).strict()).min(1).max(100),
  })
  .strict();
const createSchema = z
  .object({
    propertyId: z.string().uuid(),
    locationId: z.string().uuid().optional(),
    assetId: z.string().uuid().optional(),
    templateId: z.string().uuid(),
    priority: priority.optional(),
    description: z.string().max(4000).optional(),
  })
  .strict();
const listQuery = z.object({ outcome: z.enum(['pass', 'fail', 'open']).optional(), propertyId: z.string().uuid().optional() }).strict();
const resultsSchema = z
  .object({
    results: z
      .array(z.object({ itemId: z.string().uuid(), outcome: z.enum(['pass', 'fail', 'na']), note: z.string().max(1000).nullable().optional() }).strict())
      .min(1)
      .max(100),
  })
  .strict()
  .refine((b) => new Set(b.results.map((r) => r.itemId)).size === b.results.length, { message: 'each item once', path: ['results'] });
const followUpSchema = z.object({ itemIds: z.array(z.string().uuid()).max(100).optional(), priority: priority.optional() }).strict();

@Controller('fm')
export class InspectionsController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly inspections: InspectionsService,
  ) {}

  @Get('inspection-templates')
  @Permission('fm.workorder.read')
  templates() {
    return this.tenantTx.run(() => this.inspections.listTemplates());
  }

  @Post('inspection-templates')
  @Permission('fm.maintenanceplan.manage')
  createTemplate(@Body(new ZodPipe(templateSchema)) body: z.infer<typeof templateSchema>) {
    return this.tenantTx.run(() => this.inspections.createTemplate(body));
  }

  @Post('inspections')
  @Permission('fm.workorder.manage')
  create(@Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>) {
    return this.tenantTx.run(() => this.inspections.create(body));
  }

  @Get('inspections')
  @Permission('fm.workorder.read')
  list(@Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>) {
    return this.tenantTx.run(() => this.inspections.list(q));
  }

  @Get('inspections/:id')
  @Permission('fm.workorder.read')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.inspections.get(id));
  }

  @Post('inspections/:id/results')
  @Permission('fm.workorder.execute')
  @HttpCode(200)
  results(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(resultsSchema)) body: z.infer<typeof resultsSchema>) {
    return this.tenantTx.run(() => this.inspections.recordResults(id, body.results));
  }

  @Post('inspections/:id/follow-ups')
  @Permission('fm.workorder.manage')
  @HttpCode(200)
  followUps(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(followUpSchema)) body: z.infer<typeof followUpSchema>) {
    return this.tenantTx.run(() => this.inspections.raiseFollowUps(id, body));
  }
}
