/**
 * Strata Reports & Dashboard KPIs API (VX-070; RPT-ST-01, DB-ST-01, KPI-ST-01/02/03/05/09/10).
 */
import { Controller, Get, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { Permission } from '../../auth/rbac/rbac';
import { TenantTransaction } from '../../core/database';
import { ZodPipe } from '../../core/validation';
import { FinancialReportsService } from './financial-reports.service';
import { type StrataReport, reportCsv, reportPdf } from './report-render';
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
const format = z.enum(['json', 'csv', 'pdf']).optional();
const asAtQuery = z.object({ schemeId: z.string().uuid(), asAt: date.optional(), format }).strict();
const periodQuery = z
  .object({ schemeId: z.string().uuid(), from: date.optional(), to: date.optional(), format })
  .strict()
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: 'from must not be after to', path: ['to'] });
const statementQuery = z
  .object({ lotId: z.string().uuid(), from: date.optional(), to: date.optional(), format })
  .strict()
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: 'from must not be after to', path: ['to'] });
const fyQuery = z.object({ schemeId: z.string().uuid(), fiscalYear: z.coerce.number().int().min(2000).max(2100).optional(), format }).strict();
const recQuery = z.object({ bankAccountId: z.string().uuid(), period: z.string().regex(/^\d{4}-\d{2}$/, 'must be a month (YYYY-MM)'), format }).strict();

@Controller('strata')
export class StrataReportsController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly reports: StrataReportsService,
    private readonly financial: FinancialReportsService,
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

  // ---- RPT-ST-02..10 (BACKEND_AUDIT M8): read-only, the common StrataReport shape, as JSON, CSV or PDF.

  @Get('reports/levy-register')
  @Permission('strata.report.run')
  levyRegister(@Query(new ZodPipe(periodQuery)) q: z.infer<typeof periodQuery>, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.render(reply, q.format, () => this.financial.levyRegister(q.schemeId, q));
  }

  @Get('reports/owner-statement')
  @Permission('strata.report.run')
  ownerStatement(@Query(new ZodPipe(statementQuery)) q: z.infer<typeof statementQuery>, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.render(reply, q.format, () => this.financial.ownerStatement(q.lotId, q));
  }

  @Get('reports/trial-balance')
  @Permission('strata.report.run')
  trialBalance(@Query(new ZodPipe(asAtQuery)) q: z.infer<typeof asAtQuery>, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.render(reply, q.format, () => this.financial.trialBalance(q.schemeId, q));
  }

  @Get('reports/income-expenditure')
  @Permission('strata.report.run')
  incomeExpenditure(@Query(new ZodPipe(fyQuery)) q: z.infer<typeof fyQuery>, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.render(reply, q.format, () => this.financial.incomeExpenditure(q.schemeId, q));
  }

  @Get('reports/balance-sheet')
  @Permission('strata.report.run')
  balanceSheet(@Query(new ZodPipe(asAtQuery)) q: z.infer<typeof asAtQuery>, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.render(reply, q.format, () => this.financial.balanceSheet(q.schemeId, q));
  }

  @Get('reports/budget-vs-actual')
  @Permission('strata.report.run')
  budgetVsActual(@Query(new ZodPipe(fyQuery)) q: z.infer<typeof fyQuery>, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.render(reply, q.format, () => this.financial.budgetVsActual(q.schemeId, q));
  }

  @Get('reports/bank-reconciliation')
  @Permission('strata.report.run')
  bankReconciliation(@Query(new ZodPipe(recQuery)) q: z.infer<typeof recQuery>, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.render(reply, q.format, () => this.financial.bankReconciliation(q.bankAccountId, q));
  }

  @Get('reports/creditors-aged')
  @Permission('strata.report.run')
  creditorsAged(@Query(new ZodPipe(asAtQuery)) q: z.infer<typeof asAtQuery>, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.render(reply, q.format, () => this.financial.creditorsAged(q.schemeId, q));
  }

  @Get('reports/strata-roll')
  @Permission('strata.report.run')
  strataRoll(@Query(new ZodPipe(asAtQuery)) q: z.infer<typeof asAtQuery>, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.render(reply, q.format, () => this.financial.strataRoll(q.schemeId, q));
  }

  private async render(reply: FastifyReply, format: 'json' | 'csv' | 'pdf' | undefined, build: () => Promise<StrataReport>) {
    const report = await this.tenantTx.run(build);
    const file = `${report.key}-${report.schemeName.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || report.schemeId}-${report.printedAt}`;
    if (format === 'csv') {
      reply.header('content-type', 'text/csv; charset=utf-8');
      reply.header('content-disposition', `attachment; filename="${file}.csv"`);
      return reportCsv(report);
    }
    if (format === 'pdf') {
      reply.header('content-type', 'application/pdf');
      reply.header('content-disposition', `attachment; filename="${file}.pdf"`);
      return reportPdf(report);
    }
    return report;
  }

  @Get('dashboard')
  @Permission('strata.report.run')
  dashboard(@Query(new ZodPipe(dashQuery)) q: z.infer<typeof dashQuery>) {
    return this.tenantTx.run(() => this.reports.dashboard({ schemeId: q.schemeId, asAt: q.asAt }));
  }
}
