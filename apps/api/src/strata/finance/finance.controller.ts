/**
 * Strata finance API (API_CATALOG rows 61–78, 116, 124): budgets, levy preview/schedules/runs, sundry charges, manual
 * receipts, bank statements/transactions/reconciliations, and the public token-scoped pay link (/pay/{token}).
 * The payments provider is the mock (apps/mocks /payments); a real provider is a decision (D-08).
 */
import { Body, Controller, Get, HttpCode, Inject, Injectable, Module, Param, ParseUUIDPipe, Post, Put, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { Public } from '../../auth/public.decorator';
import { Permission } from '../../auth/rbac/rbac';
import type { AppConfig } from '../../config';
import { CLOCK, type Clock } from '../../core/clock';
import { APP_CONFIG } from '../../core/config.module';
import { DB, TenantTransaction } from '../../core/database';
import { Errors } from '../../core/errors';
import type { Db } from '../../core/request-context';
import { Idempotent } from '../../core/idempotency';
import { ZodPipe } from '../../core/validation';
import { NotificationsModule } from '../../platform/notifications/notifications.controller';
import { LedgerService } from '../ledger/ledger.service';
import { PortalController } from '../portal/portal.controller';
import { CHECKOUT, PortalService } from '../portal/portal.service';
import { MAX_TRANSACTION_CENTS } from '../../core/money-limits';
import { BankService } from './bank.service';
import { TermDepositsController } from './term-deposits.controller';
import { TermDepositsService } from './term-deposits.service';
import { FinanceService, verifyPayToken } from './finance.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
// Receipts and sundry charges: at most MAX_TRANSACTION_CENTS each (QA-D10).
const money = z.object({ amountCents: z.number().int().positive().max(MAX_TRANSACTION_CENTS), currency: z.string().regex(/^[A-Z]{3}$/).optional() }).strict();
const lineSchema = z.object({ fund: z.enum(['admin', 'capital_works']), accountCode: z.string().regex(/^\d{4}$/), amountCents: z.number().int().min(0), note: z.string().max(200).optional() }).strict();
const budgetSchema = z.object({ fiscalYear: z.number().int().min(2000).max(2100), lines: z.array(lineSchema).max(200).optional() }).strict();
const linesSchema = z.object({ lines: z.array(lineSchema).max(200) }).strict();
const runSchema = z.object({ periodDueDate: date }).strict();
const sundrySchema = z.object({ schemeId: z.string().uuid(), lotId: z.string().uuid().optional(), debtorContactId: z.string().uuid().optional(), description: z.string().min(1).max(200), amount: money, dueDate: date }).strict();
const receiptSchema = z.object({ schemeId: z.string().uuid(), lotId: z.string().uuid(), amount: money, receivedAt: date.optional(), method: z.enum(['manual', 'bank_transfer', 'bpay_like']).optional() }).strict();
const statementSchema = z.object({ format: z.literal('csv'), content: z.string().min(10).max(5_000_000), statementDate: date.optional() }).strict();
const matchSchema = z.object({ lotId: z.string().uuid().optional(), paymentId: z.string().uuid().optional() }).strict().refine((b) => !(b.lotId && b.paymentId), { message: 'give lotId or paymentId, not both', path: ['paymentId'] });
const excludeSchema = z.object({ reason: z.string().max(500).optional() }).strict();
const recSchema = z.object({ period: z.string().regex(/^\d{4}-\d{2}(-01)?$/) }).strict();
const checkoutSchema = z.object({ chargeIds: z.array(z.string().uuid()).max(50).optional() }).strict();

/** Mock payments provider client (POST {PAYMENTS_PROVIDER_URL}/checkout-sessions). */
@Injectable()
export class PaymentsProvider {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async createCheckout(input: { amountCents: number; reference: string; metadata: Record<string, unknown>; successUrl?: string; cancelUrl?: string }) {
    const res = await fetch(`${this.config.PAYMENTS_PROVIDER_URL}/checkout-sessions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input), signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`payments provider returned ${res.status}`);
    const b = (await res.json()) as { id: string; url: string };
    return { id: b.id, url: new URL(b.url, new URL(this.config.PAYMENTS_PROVIDER_URL).origin).toString() };
  }
}

@Controller('strata')
export class FinanceController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly finance: FinanceService,
    private readonly bank: BankService,
  ) {}

  // ---- budgets
  @Get('schemes/:id/budgets')
  @Permission('strata.budget.edit')
  budgets(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async () => ({ data: await this.finance.budgets(id) }));
  }

  @Post('schemes/:id/budgets')
  @Permission('strata.budget.edit')
  createBudget(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(budgetSchema)) body: z.infer<typeof budgetSchema>) {
    return this.tenantTx.run(() => this.finance.createBudget(id, body));
  }

  @Get('budgets/:id')
  @Permission('strata.budget.edit')
  budget(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.finance.budget(id));
  }

  @Put('budgets/:id/lines')
  @Permission('strata.budget.edit')
  lines(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(linesSchema)) body: z.infer<typeof linesSchema>) {
    return this.tenantTx.run(() => this.finance.replaceLines(id, body.lines));
  }

  @Get('budgets/:id/levy-preview')
  @Permission('strata.budget.edit')
  preview(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.finance.levyPreview(id));
  }

  @Post('budgets/:id/propose')
  @Permission('strata.budget.edit')
  @HttpCode(200)
  propose(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.finance.propose(id));
  }

  @Post('budgets/:id/approve')
  @Permission('strata.budget.approve')
  @HttpCode(200)
  approve(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.finance.approve(id));
  }

  // ---- levies
  @Get('schemes/:id/levy-schedules')
  @Permission('strata.ledger.read')
  schedules(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async () => ({ data: await this.finance.schedules(id) }));
  }

  @Post('schemes/:id/levy-runs')
  @Permission('strata.levy.issue')
  async run(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(runSchema)) body: z.infer<typeof runSchema>, @Res({ passthrough: true }) reply: FastifyReply) {
    const r = await this.tenantTx.run(() => this.finance.runLevies(id, body.periodDueDate));
    reply.status(r.created ? 201 : 200);
    return r.run;
  }

  // API-01: read-only lists for the Strata finance screens.
  @Get('schemes/:id/levy-runs')
  @Permission('strata.ledger.read')
  levyRuns(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async () => ({ data: await this.finance.levyRuns(id) }));
  }

  @Get('schemes/:id/payments')
  @Permission('strata.ledger.read')
  payments(@Param('id', ParseUUIDPipe) id: string, @Query() query: Record<string, unknown>) {
    return this.tenantTx.run(() => this.finance.payments(id, query));
  }

  @Get('levy-runs/:id')
  @Permission('strata.ledger.read')
  levyRun(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.finance.levyRun(id));
  }

  @Get('levy-notices/:id/pdf')
  @Permission('strata.levy.issue')
  async noticePdf(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) reply: FastifyReply) {
    const { filename, pdf } = await this.tenantTx.run(() => this.finance.levyNoticePdf(id));
    reply.header('content-type', 'application/pdf');
    reply.header('content-disposition', `attachment; filename="${filename}"`);
    return pdf;
  }

  @Post('charges')
  @Permission('strata.levy.issue')
  @Idempotent({ ttlHours: 168 })
  sundry(@Body(new ZodPipe(sundrySchema)) body: z.infer<typeof sundrySchema>) {
    return this.tenantTx.run(() => this.finance.createSundry({ ...body, amountCents: body.amount.amountCents }));
  }

  // ---- payments
  @Post('payments')
  @Permission('strata.payment.create')
  @Idempotent({ ttlHours: 168 })
  receipt(@Body(new ZodPipe(receiptSchema)) body: z.infer<typeof receiptSchema>) {
    return this.tenantTx.run(async () => (await this.finance.manualReceipt({ ...body, amountCents: body.amount.amountCents })).payment);
  }

  // ---- bank reconciliation
  @Get('schemes/:id/bank-accounts')
  @Permission('strata.bank.reconcile')
  bankAccounts(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async () => ({ data: await this.bank.accounts(id) }));
  }

  @Post('bank-accounts/:id/statements')
  @Permission('strata.bank.reconcile')
  importStatement(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(statementSchema)) body: z.infer<typeof statementSchema>) {
    return this.tenantTx.run(() => this.bank.importStatement(id, body));
  }

  @Get('bank-accounts/:id/transactions')
  @Permission('strata.bank.reconcile')
  transactions(@Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(z.object({ status: z.enum(['unmatched', 'suggested', 'matched', 'excluded']).optional() }).strict())) q: { status?: string }) {
    return this.tenantTx.run(async () => ({ data: await this.bank.transactions(id, q.status) }));
  }

  @Post('bank-transactions/:id/match')
  @Permission('strata.bank.reconcile')
  @HttpCode(200)
  match(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(matchSchema)) body: z.infer<typeof matchSchema>) {
    return this.tenantTx.run(() => this.bank.match(id, body));
  }

  @Post('bank-transactions/:id/exclude')
  @Permission('strata.bank.reconcile')
  @HttpCode(200)
  exclude(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(excludeSchema)) body: z.infer<typeof excludeSchema>) {
    return this.tenantTx.run(() => this.bank.exclude(id, body.reason));
  }

  @Post('bank-accounts/:id/reconciliations')
  @Permission('strata.bank.reconcile')
  @HttpCode(200)
  reconcile(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(recSchema)) body: z.infer<typeof recSchema>) {
    return this.tenantTx.run(() => this.bank.reconcile(id, body.period.length === 7 ? `${body.period}-01` : body.period));
  }

  @Get('bank-accounts/:id/reconciliations')
  @Permission('strata.bank.reconcile')
  reconciliations(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async () => ({ data: await this.bank.reconciliations(id) }));
  }

  @Post('reconciliations/:id/lock')
  @Permission('strata.bank.reconcile')
  @HttpCode(200)
  lock(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(() => this.bank.lock(id));
  }
}

/** Public owner pay link (EV-050): the signed token names one tenant and lot; nothing else is reachable (SEC-18). */
@Controller('pay')
export class PayLinkController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly finance: FinanceService,
    private readonly provider: PaymentsProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private claims(token: string) {
    const c = verifyPayToken(this.config.PAYLINK_SIGNING_KEY, token, this.clock.now().getTime());
    if (!c) throw Errors.notFound('This payment link is invalid or has expired');
    return c;
  }

  @Public()
  @Get(':token')
  view(@Param('token') token: string) {
    const c = this.claims(token);
    return this.tenantTx.run(() => this.finance.payLinkView(c.l), { tenantId: c.t });
  }

  @Public()
  @Post(':token/checkout')
  checkout(@Param('token') token: string, @Body(new ZodPipe(checkoutSchema)) body: z.infer<typeof checkoutSchema>) {
    const c = this.claims(token);
    return this.tenantTx.run(
      async () => {
        const charges = await this.finance.payLinkCharges(c.l, body.chargeIds);
        const amountCents = charges.reduce((s, ch) => s + Number(ch.outstanding_cents), 0);
        if (amountCents <= 0) throw Errors.validation([{ path: '/chargeIds', code: 'NOTHING_TO_PAY', message: 'there is nothing outstanding' }]);
        const view = await this.finance.payLinkView(c.l);
        const session = await this.provider.createCheckout({ amountCents, reference: view.crn, metadata: { tenantId: c.t, lotId: c.l, chargeIds: charges.map((ch) => ch.id) }, successUrl: `${this.config.STRATA_APP_URL}/pay/${token}?paid=1`, cancelUrl: `${this.config.STRATA_APP_URL}/pay/${token}` });
        return { checkoutSessionId: session.id, url: session.url, amount: { amountCents, currency: view.total.currency } };
      },
      { tenantId: c.t },
    );
  }
}

export const LEVY_RUN_JOB = 'strata-levy-run';

/** Daily at 02:00 (tenant zone per scheme is the tenant's): issues instalments whose issue date has arrived (FT-ST-05). */
@Injectable()
export class LevyRunJob {
  readonly name = LEVY_RUN_JOB;

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly tenantTx: TenantTransaction,
    private readonly finance: FinanceService,
  ) {}

  async run(): Promise<number> {
    const tenants = await this.db.selectFrom('platform.tenants').select('id').where('status', '=', 'active').where('products', '@>', ['strata']).execute();
    let runs = 0;
    for (const t of tenants) runs += (await this.tenantTx.run(() => this.finance.runDueLevies(), { tenantId: t.id as string })).length;
    return runs;
  }
}

@Module({
  imports: [NotificationsModule],
  // The owner portal (BACKEND_AUDIT M6) shares the pay-link charge rules and the payments provider.
  controllers: [FinanceController, PayLinkController, PortalController, TermDepositsController],
  providers: [LedgerService, FinanceService, BankService, TermDepositsService, PaymentsProvider, LevyRunJob, PortalService, { provide: CHECKOUT, useExisting: PaymentsProvider }],
  exports: [FinanceService, BankService, LevyRunJob],
})
export class FinanceModule {}
