/**
 * Strata Reports & Dashboard KPIs API (VX-070; RPT-ST-01, DB-ST-01, KPI-ST-01/02/03/05/09/10).
 */
import { Controller, Get, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { ZodPipe } from '../../core/validation';
import { StrataReportsService } from './strata-reports.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const agedQuery = z
  .object({
    schemeId: z.string().uuid(),
    asAt: date.optional(),
    // Query strings are text: only "true"/"false" (z.coerce.boolean would read "false" as true).
    excludeUnpresented: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
    format: z.enum(['json', 'csv', 'pdf']).optional(),
  })
  .strict();

const dashQuery = z.object({ schemeId: z.string().uuid().optional(), asAt: date.optional() }).strict();

@Controller('strata')
export class StrataReportsController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly reports: StrataReportsService,
  ) {}

  @Get('reports/aged-debtors')
  @Permission('strata.report.run')
  async agedDebtors(@Query(new ZodPipe(agedQuery)) q: z.infer<typeof agedQuery>, @Res({ passthrough: true }) reply: FastifyReply) {
    const report = await this.tenantTx.run(() => this.reports.agedDebtors(q.schemeId, { asAt: q.asAt, excludeUnpresented: q.excludeUnpresented }));
    if (q.format === 'csv') {
      reply.header('content-type', 'text/csv; charset=utf-8');
      reply.header('content-disposition', `attachment; filename="aged-debtors-${q.schemeId}.csv"`);
      return this.reports.agedDebtorsCsv(report);
    }
    if (q.format === 'pdf') {
      reply.header('content-type', 'application/pdf');
      reply.header('content-disposition', `attachment; filename="aged-debtors-${q.schemeId}.pdf"`);
      return this.reports.agedDebtorsPdf(report);
    }
    return report;
  }

  @Get('dashboard')
  @Permission('strata.report.run')
  dashboard(@Query(new ZodPipe(dashQuery)) q: z.infer<typeof dashQuery>) {
    return this.tenantTx.run(() => this.reports.dashboard({ schemeId: q.schemeId, asAt: q.asAt }));
  }
}
