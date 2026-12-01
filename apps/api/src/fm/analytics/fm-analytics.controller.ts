/**
 * FM Ops Centre & Analytics API (VX-046; DB-FM-01, DB-FM-02, KPI-FM-01..11).
 */
import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { ZodPipe } from '../../core/validation';
import { FmAnalyticsService } from './fm-analytics.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const opsQuery = z.object({ propertyId: z.string().uuid().optional(), priority: z.enum(['P1', 'P2', 'P3', 'P4']).optional() }).strict();
// QA-D16: from after to is refused (422 on /to), as for the ledger and the Strata report periods.
export const analyticsQuery = z
  .object({ propertyId: z.string().uuid().optional(), from: date.optional(), to: date.optional() })
  .strict()
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: 'from must not be after to', path: ['to'] });

@Controller('fm')
export class FmAnalyticsController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly analyticsService: FmAnalyticsService,
  ) {}

  @Get('ops-centre')
  @Permission('fm.workorder.read')
  opsCentre(@Query(new ZodPipe(opsQuery)) q: z.infer<typeof opsQuery>) {
    return this.tenantTx.run(() => this.analyticsService.opsCentre(q));
  }

  /** FE-06 FM Dashboard figures (asset and spend figures only for callers who may read them). */
  @Get('dashboard')
  @Permission('fm.workorder.read')
  dashboard() {
    return this.tenantTx.run(() => this.analyticsService.dashboard());
  }

  @Get('analytics')
  @Permission('fm.analytics.read')
  analytics(@Query(new ZodPipe(analyticsQuery)) q: z.infer<typeof analyticsQuery>) {
    return this.tenantTx.run(() => this.analyticsService.analytics(q));
  }
}
