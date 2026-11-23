import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { z } from 'zod';
import { TenantTransaction } from '../core/database';
import { AppError, Errors } from '../core/errors';
import { STRATA_CHANGES, type StrataChanges } from './strata-changes';

/** Internal operation. The invoking workflow must enforce accountant access and step-up MFA.
 * SM-28 requires locked reconciliations produced by VX-024; no client-supplied bypass.
 */
@Injectable()
export class PeriodClose {
  constructor(private readonly transactions: TenantTransaction,
    @Inject(STRATA_CHANGES) private readonly changes: StrataChanges) {}

  async close(schemeId: string, month: string) {
    if (!z.string().date().safeParse(month).success || !month.endsWith('-01')) {
      throw Errors.validation([{ path: '/month', code: 'INVALID_MONTH', message: 'Use the first day of a calendar month' }]);
    }
    return this.transactions.run(async (tx) => {
      if (!await tx.selectFrom('strata.schemes').select('id').where('id', '=', schemeId).executeTakeFirst()) throw Errors.notFound();
      await tx.insertInto('strata.periods').values({ tenant_id: this.transactions.currentTenantId(), scheme_id: schemeId, month })
        .onConflict((conflict) => conflict.columns(['scheme_id', 'month']).doNothing()).execute();
      const period = await tx.selectFrom('strata.periods').select('status').where('scheme_id', '=', schemeId)
        .where('month', '=', month).forUpdate().executeTakeFirstOrThrow();
      if (period.status === 'closed') throw new AppError(409, 'PERIOD_CLOSED');
      const banks = await tx.selectFrom('strata.bank_accounts').select(['id', 'gl_account_id'])
        .where('scheme_id', '=', schemeId).orderBy('id').forShare().execute();
      if (!banks.length) throw new AppError(409, 'RECONCILIATION_REQUIRED');
      for (const bank of banks) {
        const rec = await tx.selectFrom('strata.reconciliations').selectAll().where('bank_account_id', '=', bank.id)
          .where('period', '=', month).forShare().executeTakeFirst();
        if (!rec || rec.status !== 'locked' || !rec.locked_by || !rec.locked_at) throw new AppError(409, 'RECONCILIATION_REQUIRED');
        const { rows } = await sql<{ balance: string }>`SELECT coalesce(sum(l.debit_cents::numeric-l.credit_cents),0)::text AS balance
          FROM strata.ledger_lines l JOIN strata.journal_entries j ON j.id=l.journal_entry_id
          WHERE l.scheme_id=${schemeId} AND l.account_id=${bank.gl_account_id}
          AND j.entry_date < ${month}::date + interval '1 month'`.execute(tx);
        const ledger = BigInt(rec.ledger_balance_cents);
        if (ledger !== BigInt(rows[0]!.balance) ||
            BigInt(rec.statement_balance_cents) - BigInt(rec.unpresented_cents) + BigInt(rec.outstanding_deposits_cents) !== ledger) {
          throw new AppError(409, 'RECONCILIATION_STALE_OR_UNBALANCED');
        }
      }
      await tx.updateTable('strata.periods').set({ status: 'closed' }).where('scheme_id', '=', schemeId).where('month', '=', month).execute();
      await this.changes.record('strata.period.closed', 'scheme', schemeId, { schemeId, month });
      return { schemeId, month, status: 'closed' as const };
    });
  }
}
