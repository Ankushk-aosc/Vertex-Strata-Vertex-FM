/**
 * FM 10-Year Asset Lifecycle Planning & CAPEX Export API (VX-047; FR-FM-03).
 */
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { ZodPipe } from '../../core/validation';
import { LifecycleService } from './lifecycle.service';

const createSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    startYear: z.number().int().min(2020).max(2100),
    propertyId: z.string().uuid().optional(),
    escalationPct: z.number().min(0).max(25).optional(),
  })
  .strict();

const exportQuery = z.object({ format: z.enum(['csv', 'json']).optional() }).strict();

@Controller('fm/asset-plans')
export class LifecycleController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly lifecycle: LifecycleService,
  ) {}

  @Get()
  @Permission('fm.assetplan.manage')
  list() {
    return this.tenantTx.run(() => this.lifecycle.listPlans());
  }

  @Post()
  @Permission('fm.assetplan.manage')
  create(@Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>) {
    return this.tenantTx.run(() => this.lifecycle.createPlan(body));
  }

  @Get(':id')
  @Permission('fm.assetplan.manage')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.lifecycle.getPlan(id));
  }

  @Post(':id/publish')
  @Permission('fm.assetplan.manage')
  publish(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.lifecycle.publishPlan(id));
  }

  @Get(':id/export')
  @Permission('fm.assetplan.manage')
  async exportPlan(@Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(exportQuery)) q: z.infer<typeof exportQuery>, @Res({ passthrough: true }) reply: FastifyReply) {
    if (q.format === 'json') return this.tenantTx.run(() => this.lifecycle.getPlan(id));
    const csv = await this.tenantTx.run(() => this.lifecycle.exportCsv(id));
    reply.header('content-type', 'text/csv; charset=utf-8');
    reply.header('content-disposition', `attachment; filename="asset-plan-${id}.csv"`);
    return csv;
  }
}
