import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { sql } from 'kysely';
import { TenantTransaction } from '../core/database';
import { AppError, Errors } from '../core/errors';
import { currentContext } from '../core/request-context';
import { STRATA_CHANGES, type StrataChanges } from './strata-changes';

const id = z.string().uuid();
const cents = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const lineSchema = z.object({
  accountId: id, fundId: id, lotId: id.optional(), supplierId: id.optional(),
  debitCents: cents, creditCents: cents,
}).strict().refine((line) => (line.debitCents === 0) !== (line.creditCents === 0), 'Use one positive debit or credit');
const entrySchema = z.object({
  schemeId: id,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, 'Use a valid calendar date'),
  sourceType: z.string().trim().min(1).max(100), sourceId: id.optional(),
  memo: z.string().max(2000).optional(), lines: z.array(lineSchema).min(2).max(1000),
}).strict();
export type JournalInput = z.infer<typeof entrySchema>;

/** VX-022 mechanical double entry only; statutory policy remains Decision Required D-06.
 * Internal service: callers must authorize the scheme before invoking it.
 */
@Injectable()
export class LedgerService {
  constructor(
    private readonly transactions: TenantTransaction,
    @Inject(STRATA_CHANGES) private readonly changes: StrataChanges,
  ) {}

  async post(input: JournalInput): Promise<{ id: string }> {
    return this.postEntry(input);
  }

  async reverse(journalId: string, date: string, memo?: string): Promise<{ id: string }> {
    return this.transactions.run(async (tx) => {
      // Serializes concurrent reversal requests without modifying the immutable original.
      await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`journal-reversal:${journalId}`}, 0))`.execute(tx);
      const original = await tx.selectFrom('strata.journal_entries').selectAll().where('id', '=', journalId).executeTakeFirst();
      if (!original) throw Errors.notFound();
      if (await tx.selectFrom('strata.journal_entries').select('id').where('reversal_of', '=', journalId).executeTakeFirst()) {
        throw new AppError(409, 'ALREADY_REVERSED');
      }
      const lines = await tx.selectFrom('strata.ledger_lines').selectAll().where('journal_entry_id', '=', journalId).orderBy('id').execute();
      return this.postEntry({ schemeId: original.scheme_id, date, memo, sourceType: 'reversal', lines: lines.map((line) => ({
        accountId: line.account_id, fundId: line.fund_id, lotId: line.lot_id ?? undefined,
        supplierId: line.supplier_id ?? undefined,
        debitCents: Number(line.credit_cents), creditCents: Number(line.debit_cents),
      })) }, journalId);
    });
  }

  private async postEntry(input: JournalInput, reversalOf?: string): Promise<{ id: string }> {
    const parsed = entrySchema.safeParse(input);
    if (!parsed.success) throw Errors.validation(parsed.error.issues.map((issue) => ({
      path: `/${issue.path.join('/')}`, code: 'INVALID_JOURNAL', message: issue.message,
    })));
    const entry = parsed.data;
    const debit = entry.lines.reduce((sum, line) => sum + BigInt(line.debitCents), 0n);
    const credit = entry.lines.reduce((sum, line) => sum + BigInt(line.creditCents), 0n);
    if (debit !== credit) throw new AppError(422, 'UNBALANCED_ENTRY');
    // The baseline constraint stores its totals in bigint; reject overflow before writing.
    if (debit > 9223372036854775807n) throw Errors.validation([
      { path: '/lines', code: 'AMOUNT_OVERFLOW', message: 'Journal total exceeds the supported range' },
    ]);
    const principal = currentContext()?.principal;
    if (!principal) throw Errors.unauthenticated();

    return this.transactions.run(async (tx) => {
      const tenantId = this.transactions.currentTenantId();
      if (principal.tenantId !== tenantId) throw Errors.forbidden();
      const scheme = await tx.selectFrom('strata.schemes').select('id')
        .where('id', '=', entry.schemeId).where('tenant_id', '=', tenantId).executeTakeFirst();
      if (!scheme) throw Errors.notFound();

      // Validate every relationship before any writes. RLS alone does not constrain foreign keys.
      for (const line of entry.lines) {
        for (const [table, recordId, schemeScoped] of [
          ['strata.gl_accounts', line.accountId, true], ['strata.funds', line.fundId, true],
          ['strata.lots', line.lotId, true], ['common.suppliers', line.supplierId, false],
        ] as const) {
          if (!recordId) continue;
          let query = tx.selectFrom(table).select('id').where('id', '=', recordId).where('tenant_id', '=', tenantId);
          if (schemeScoped) query = query.where('scheme_id', '=', entry.schemeId);
          if (!await query.executeTakeFirst()) throw Errors.validation([
            { path: '/lines', code: 'LEDGER_SCOPE_MISMATCH', message: 'A ledger reference is outside this scheme or tenant' },
          ]);
        }
      }

      const period = `${entry.date.slice(0, 7)}-01`;
      await tx.insertInto('strata.periods').values({ tenant_id: tenantId, scheme_id: entry.schemeId, month: period })
        .onConflict((conflict) => conflict.columns(['scheme_id', 'month']).doNothing()).execute();
      // Hold this row until commit so a concurrent period close waits for the posting.
      const month = await tx.selectFrom('strata.periods').select('status').where('scheme_id', '=', entry.schemeId)
        .where('month', '=', period).forUpdate().executeTakeFirstOrThrow();
      if (month.status === 'closed') throw new AppError(409, 'PERIOD_CLOSED');

      const journalId = randomUUID();
      await tx.insertInto('strata.journal_entries').values({
        id: journalId, tenant_id: tenantId, scheme_id: entry.schemeId, entry_date: entry.date, period,
        source_type: entry.sourceType, source_id: entry.sourceId, memo: entry.memo, posted_by: principal.actorId,
        reversal_of: reversalOf,
      }).execute();
      await tx.insertInto('strata.ledger_lines').values(entry.lines.map((line) => ({
        tenant_id: tenantId, journal_entry_id: journalId, scheme_id: entry.schemeId,
        account_id: line.accountId, fund_id: line.fundId, lot_id: line.lotId, supplier_id: line.supplierId,
        debit_cents: line.debitCents.toString(), credit_cents: line.creditCents.toString(),
      }))).execute();
      await this.changes.record('strata.journal.posted', 'journal_entry', journalId, { schemeId: entry.schemeId });
      return { id: journalId };
    });
  }
}
