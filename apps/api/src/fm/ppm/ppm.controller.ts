/**
 * FM PPM Maintenance Plans & 52-Week Planner API (VX-044; FR-FM-04, FR-FM-05).
 */
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { ZodPipe } from '../../core/validation';
import { PpmService } from './ppm.service';

const createPlanSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    targetType: z.enum(['asset', 'asset_type_at_property', 'location']),
    targetId: z.string().uuid(),
    propertyId: z.string().uuid(),
    rrule: z.string().trim().min(5).max(500),
    leadDays: z.number().int().min(0).max(90).optional(),
    durationMinutes: z.number().int().min(5).max(1440).optional(),
    checklist: z.array(z.string().max(200)).max(50).optional(),
    priority: z.enum(['P1', 'P2', 'P3', 'P4']).optional(),
    trade: z.string().max(60).optional(),
    isStatutory: z.boolean().optional(),
    skipIfOpen: z.boolean().optional(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    defaultAssignee: z.object({ type: z.literal('technician'), userId: z.string().uuid() }).nullable().optional(),
  })
  .strict();

const filterSchema = z.object({ propertyId: z.string().uuid().optional() }).strict();

@Controller('fm')
export class PpmController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly ppm: PpmService,
  ) {}

  @Get('maintenance-plans')
  @Permission('fm.maintenanceplan.manage')
  listPlans(@Query(new ZodPipe(filterSchema)) q: z.infer<typeof filterSchema>) {
    return this.tenantTx.run(() => this.ppm.listPlans(q.propertyId));
  }

  @Post('maintenance-plans')
  @Permission('fm.maintenanceplan.manage')
  createPlan(@Body(new ZodPipe(createPlanSchema)) body: z.infer<typeof createPlanSchema>) {
    return this.tenantTx.run(() => this.ppm.createPlan(body));
  }

  @Get('maintenance-plans/:id')
  @Permission('fm.maintenanceplan.manage')
  getPlan(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.ppm.getPlan(id));
  }

  @Post('maintenance-plans/:id/generate')
  @Permission('fm.maintenanceplan.manage')
  generate(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.ppm.generateForPlan(id));
  }

  @Get('planner/52-week')
  @Permission('fm.maintenanceplan.manage')
  planner(@Query(new ZodPipe(filterSchema)) q: z.infer<typeof filterSchema>) {
    return this.tenantTx.run(() => this.ppm.planner52Week(q.propertyId));
  }
}
