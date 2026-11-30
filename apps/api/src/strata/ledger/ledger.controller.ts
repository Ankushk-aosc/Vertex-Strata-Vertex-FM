/**
 * Ledger HTTP API (docs/07-api/API_CATALOG.md): manual journals and reversals (🔑 Idempotency-Key, strata.journal.post),
 * period close (strata.period.close), GL accounts, lot ledger (strata.ledger.read) and the trial balance (RPT-ST-04).
 */
import { randomUUID } from 'node:crypto';
import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { StepUpMfa } from '../../auth/mfa';
import { Permission } from '../../auth/rbac/rbac';
import type { AppConfig } from '../../config';
import { APP_CONFIG } from '../../core/config.module';
import { TenantTransaction } from '../../core/database';
import { mapUnique } from '../../core/db-errors';
import { Idempotent } from '../../core/idempotency';
import { ZodPipe } from '../../core/validation';
import { LedgerService } from './ledger.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date (YYYY-MM-DD)').refine((d) => !Number.isNaN(Date.parse(d)), 'must be a valid date');
const cents = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const lineSchema = z
  .object({
    accountCode: z.string().regex(/^\d{4}$/),
    fund: z.enum(['admin', 'capital_works']).optional(),
    lotId: z.string().uuid().optional(),
    debtorContactId: z.string().uuid().optional(),
    supplierId: z.string().uuid().optional(),
    debitCents: cents.optional(),
    creditCents: cents.optional(),
  })
  .strict();
const journalSchema = z.object({ schemeId: z.string().uuid(), entryDate: date, memo: z.string().min(1).max(500), lines: z.array(lineSchema).min(2).max(200) }).strict();
const reverseSchema = z.object({ date, memo: z.string().max(500).optional() }).strict();
// QA-D16: a window whose start is after its end is refused (422 on /to), as the report periods already are.
export const ledgerQuery = z
  .object({ from: date.optional(), to: date.optional() })
  .strict()
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: 'from must not be after to', path: ['to'] });
const tbQuery = z.object({ asAt: date.optional() }).strict();
const accountSchema = z.object({ code: z.string().regex(/^\d{4}$/), name: z.string().min(1).max(100), type: z.enum(['asset', 'liability', 'equity', 'income', 'expense']) }).strict();

@Controller('strata')
export class LedgerController {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly ledger: LedgerService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** API-01: the scheme's journal entries, newest first, paged (read-only; posting stays POST /strata/journals). */
  @Get('schemes/:id/journals')
  @Permission('strata.ledger.read')
  journals(@Param('id', ParseUUIDPipe) id: string, @Query() query: Record<string, unknown>) {
    return this.tenantTx.run(() => this.ledger.journals(id, query, this.config.CURSOR_SECRET));
  }

  @Post('journals')
  @Permission('strata.journal.post')
  @Idempotent()
  postJournal(@Body(new ZodPipe(journalSchema)) body: z.infer<typeof journalSchema>) {
    return this.tenantTx.run(async () => {
      await this.ledger.schemeInReach(body.schemeId, 'strata.journal.post'); // BRD SF-05
      return { id: await this.ledger.post({ ...body, sourceType: 'manual' }) };
    });
  }

  @Post('journals/:id/reverse')
  @Permission('strata.journal.post')
  @Idempotent()
  reverse(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(reverseSchema)) body: z.infer<typeof reverseSchema>) {
    return this.tenantTx.run(async () => {
      await this.ledger.entryInReach(id, 'strata.journal.post'); // BRD SF-05
      return { id: await this.ledger.reverse(id, body.date, body.memo), reversalOf: id };
    });
  }

  @Post('schemes/:id/periods/:month/close')
  @HttpCode(200)
  @Permission('strata.period.close')
  @StepUpMfa()
  close(@Param('id', ParseUUIDPipe) id: string, @Param('month', new ZodPipe(z.string().regex(/^\d{4}-\d{2}(-01)?$/, 'must be YYYY-MM'))) month: string) {
    return this.tenantTx.run(async () => {
      await this.ledger.schemeInReach(id, 'strata.period.close'); // BRD SF-05
      return this.ledger.closePeriod(id, month.length === 7 ? `${month}-01` : month);
    });
  }

  /** Read: anyone who reads the scheme's ledger (budget editors pick expense accounts from it). Writing the chart stays
   * strata.journal.post. */
  @Get('schemes/:id/gl-accounts')
  @Permission('strata.ledger.read')
  accounts(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantTx.run(async (tx) => {
      await this.ledger.schemeInReach(id, 'strata.ledger.read'); // BRD SF-05: 404 for an unknown or out-of-scope scheme
      const rows = await tx.selectFrom('strata.gl_accounts as a').leftJoin('strata.funds as f', 'f.id', 'a.fund_id').select(['a.id', 'a.code', 'a.name', 'a.type', 'f.type as fund']).where('a.scheme_id', '=', id).orderBy('a.code').execute();
      return { data: rows };
    });
  }

  @Post('schemes/:id/gl-accounts')
  @Permission('strata.journal.post')
  addAccount(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(accountSchema)) body: z.infer<typeof accountSchema>) {
    return this.tenantTx.run(async (tx) => {
      await this.ledger.schemeInReach(id, 'strata.journal.post'); // BRD SF-05
      const row = await mapUnique(
        () => tx.insertInto('strata.gl_accounts').values({ id: randomUUID(), tenant_id: this.tenantTx.currentTenantId(), scheme_id: id, code: body.code, name: body.name, type: body.type }).returning(['id', 'code', 'name', 'type']).executeTakeFirstOrThrow(),
        [{ match: 'code', code: 'DUPLICATE_ACCOUNT_CODE', detail: 'This account code already exists in the scheme' }],
      );
      return row;
    });
  }

  @Get('lots/:id/ledger')
  @Permission('strata.ledger.read')
  lotLedger(@Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(ledgerQuery)) q: z.infer<typeof ledgerQuery>) {
    return this.tenantTx.run(() => this.ledger.lotLedger(id, q.from, q.to));
  }

  @Get('schemes/:id/trial-balance')
  @Permission('strata.ledger.read')
  trialBalance(@Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(tbQuery)) q: z.infer<typeof tbQuery>) {
    return this.tenantTx.run(() => this.ledger.trialBalance(id, q.asAt));
  }
}
