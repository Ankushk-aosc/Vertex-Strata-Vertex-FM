import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { z } from 'zod';
import { TenantTransaction } from '../core/database';
import { AppError, Errors } from '../core/errors';

export const ledgerRange = z.object({ from: z.string().date().optional(), to: z.string().date().optional() }).strict()
  .refine((value) => !value.from || !value.to || value.from <= value.to, 'from must not follow to');
export type LedgerRange = z.infer<typeof ledgerRange>;

function safeNumber(value: bigint): number {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw new AppError(422, 'AMOUNT_OVERFLOW');
  return number;
}

@Injectable()
export class LedgerQueries {
  constructor(private readonly transactions: TenantTransaction) {}

  async trialBalance(schemeId: string, range: LedgerRange = {}) {
    return this.transactions.run(async (tx) => {
      if (!await tx.selectFrom('strata.schemes').select('id').where('id', '=', schemeId).executeTakeFirst()) throw Errors.notFound();
      const dates = this.range(range);
      let query = tx.selectFrom('strata.ledger_lines as l').innerJoin('strata.journal_entries as j', 'j.id', 'l.journal_entry_id')
        .innerJoin('strata.gl_accounts as a', 'a.id', 'l.account_id')
        .where('l.scheme_id', '=', schemeId)
        .select(['a.id as accountId', 'a.code', 'a.name', sql<string>`sum(l.debit_cents)::text`.as('debitCents'),
          sql<string>`sum(l.credit_cents)::text`.as('creditCents')]).groupBy(['a.id', 'a.code', 'a.name']).orderBy('a.code');
      if (dates.from) query = query.where('j.entry_date', '>=', dates.from);
      if (dates.to) query = query.where('j.entry_date', '<=', dates.to);
      const accounts = await query.execute();
      const debit = accounts.reduce((sum, row) => sum + BigInt(row.debitCents), 0n);
      const credit = accounts.reduce((sum, row) => sum + BigInt(row.creditCents), 0n);
      // String cents retain full SQL bigint precision for internal reports.
      return { schemeId, accounts, debitCents: debit.toString(), creditCents: credit.toString(),
        differenceCents: (debit - credit).toString(), balanced: debit === credit };
    });
  }

  async lotLedger(lotId: string, range: LedgerRange = {}) {
    return this.transactions.run(async (tx) => {
      const lot = await tx.selectFrom('strata.lots').select('scheme_id').where('id', '=', lotId)
        .where('deleted_at', 'is', null).executeTakeFirst();
      if (!lot) throw Errors.notFound();
      return { lotId, ...await this.subledger(lot.scheme_id, 'lot_id', lotId, range) };
    });
  }

  async supplierLedger(schemeId: string, supplierId: string, range: LedgerRange = {}) {
    return this.transactions.run(async (tx) => {
      if (!await tx.selectFrom('strata.schemes').select('id').where('id', '=', schemeId).executeTakeFirst() ||
          !await tx.selectFrom('common.suppliers').select('id').where('id', '=', supplierId).executeTakeFirst()) throw Errors.notFound();
      return { supplierId, schemeId, ...await this.subledger(schemeId, 'supplier_id', supplierId, range) };
    });
  }

  private range(range: LedgerRange) {
    const result = ledgerRange.safeParse(range);
    if (!result.success) throw Errors.validation([{ path: '/query', code: 'INVALID_RANGE', message: 'Invalid ledger date range' }]);
    return result.data;
  }

  private async subledger(schemeId: string, field: 'lot_id' | 'supplier_id', subjectId: string, range: LedgerRange) {
    const dates = this.range(range);
    const tx = this.transactions.current();
    const tenant = await tx.selectFrom('platform.tenants').select('currency')
      .where('id', '=', this.transactions.currentTenantId()).executeTakeFirst();
    if (!tenant) throw new AppError(503, 'TENANT_CURRENCY_UNAVAILABLE');
    const money = (value: bigint) => ({ amountCents: safeNumber(value), currency: tenant.currency.trim() as string });
    let query = tx.selectFrom('strata.ledger_lines as l')
      .innerJoin('strata.journal_entries as j', 'j.id', 'l.journal_entry_id')
      .innerJoin('strata.gl_accounts as a', 'a.id', 'l.account_id')
      .innerJoin('strata.funds as f', 'f.id', 'l.fund_id')
      .where('l.scheme_id', '=', schemeId).where(`l.${field}`, '=', subjectId)
      .where('a.code', 'in', field === 'lot_id' ? ['1200', '1210', '2100'] : ['2000'])
      .select([sql<string>`j.entry_date::text`.as('date'), sql<string>`l.id::text`.as('id'),
        'j.id as journalId', 'j.reversal_of as reversalOf', 'j.source_type as type', 'j.memo as description',
        'f.name as fund', 'l.debit_cents as debitCents', 'l.credit_cents as creditCents'])
      .orderBy('j.entry_date').orderBy('l.id');
    if (dates.to) query = query.where('j.entry_date', '<=', dates.to);
    const rows = await query.execute();
    let opening = 0n; let balance = 0n;
    const lines = [];
    for (const row of rows) {
      const debit = BigInt(row.debitCents); const credit = BigInt(row.creditCents);
      // Positive supplier balance is payable; positive lot balance is owed by the lot.
      balance += field === 'lot_id' ? debit - credit : credit - debit;
      if (dates.from && row.date < dates.from) { opening = balance; continue; }
      lines.push({ id: row.id, journalId: row.journalId, reversalOf: row.reversalOf, date: row.date,
        type: row.type, fund: row.fund, description: row.description ?? '',
        debit: money(debit), credit: money(credit), runningBalance: money(balance) });
    }
    return { openingBalance: money(opening), closingBalance: money(balance), lines };
  }
}
