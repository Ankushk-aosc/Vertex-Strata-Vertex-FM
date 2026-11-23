import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, describe, expect, it } from 'vitest';
import { createDb, TenantTransaction } from '../../src/core/database';
import { requestContext } from '../../src/core/request-context';
import { LedgerService } from '../../src/strata/ledger.service';
import { LedgerQueries } from '../../src/strata/ledger-queries';
import { PeriodClose } from '../../src/strata/period-close';
import { SchemeProvisioning } from '../../src/strata/scheme-provisioning';
import { StandardPostings, type StandardPosting } from '../../src/strata/standard-postings';
import { StrataChangeWriter } from '../../src/strata/strata-changes';
import { APP_DATABASE_URL } from './helpers';

const db = createDb(APP_DATABASE_URL);
const transactions = new TenantTransaction(db);
const changes = new StrataChangeWriter(transactions);
const ledger = new LedgerService(transactions, changes);
const postings = new StandardPostings(transactions, ledger);
const queries = new LedgerQueries(transactions);
const periods = new PeriodClose(transactions, changes);
afterAll(() => db.destroy());

async function fixture(work: (base: StandardPosting, supplierId: string) => Promise<void>) {
  const tenantId = randomUUID();
  const rollback = new Error('rollback workflow fixture');
  await expect(requestContext.run({ principal: { tenantId, actorId: randomUUID(), actorType: 'user' } }, () =>
    transactions.run(async (tx) => {
      await tx.insertInto('platform.tenants').values({ id: tenantId, name: 'Ledger fixture', slug: tenantId, products: ['strata'], currency: 'NZD' }).execute();
      const { id: schemeId } = await new SchemeProvisioning(transactions).create({
        name: 'Ledger fixture', registrationNo: tenantId, jurisdiction: 'NZ', address: {}, levyFrequency: 'quarterly',
        firstDueDate: '2026-11-01', trustAccount: { bank: 'Synthetic', bsb: '000-000', last4: '0000', encryptedAccountNumber: Buffer.alloc(32) },
      });
      const fund = await tx.selectFrom('strata.funds').select('id').where('scheme_id', '=', schemeId).where('type', '=', 'admin').executeTakeFirstOrThrow();
      const lotId = randomUUID(); const supplierId = randomUUID();
      await tx.insertInto('strata.lots').values({ id: lotId, tenant_id: tenantId, scheme_id: schemeId, lot_number: '1', entitlement: 1, crn: lotId }).execute();
      await tx.insertInto('common.suppliers').values({ id: supplierId, tenant_id: tenantId, name: 'Synthetic supplier' }).execute();
      await work({ schemeId, fundId: fund.id, lotId, type: 'levy', amountCents: 10000, date: '2026-11-01' }, supplierId);
      await sql`SET CONSTRAINTS strata.je_balanced IMMEDIATE`.execute(tx);
      throw rollback;
    }),
  )).rejects.toBe(rollback);
}

describe('VX-022 documented posting workflows', () => {
  it('posts all seven entry types, with exact lot and supplier balances', async () => fixture(async (base, supplierId) => {
    await postings.post(base);
    await postings.post({ ...base, type: 'penalty', amountCents: 1000 });
    await postings.post({ ...base, type: 'sundry', amountCents: 2000 });
    await postings.post({ ...base, type: 'receipt', amountCents: 3000, receivableCode: '1200' });
    await postings.post({ ...base, type: 'supplier_invoice', lotId: undefined, supplierId, expenseCode: '5100', gstCents: 1000 });
    await postings.post({ ...base, type: 'payment', lotId: undefined, supplierId, amountCents: 4000 });
    await postings.post({ ...base, type: 'bank_fee', lotId: undefined, amountCents: 200 });
    const lot = await queries.lotLedger(base.lotId!);
    expect(lot.lines.map((line) => line.runningBalance.amountCents)).toEqual([10000, 11000, 13000, 10000]);
    expect(lot.closingBalance).toEqual({ amountCents: 10000, currency: 'NZD' });
    expect((await queries.supplierLedger(base.schemeId, supplierId)).closingBalance.amountCents).toBe(6000);
    expect(await queries.trialBalance(base.schemeId)).toMatchObject({ balanced: true, differenceCents: '0', debitCents: '30200' });
  }));

  it('preserves opening balances and deterministic same-day ordering in date ranges', async () => fixture(async (base) => {
    await postings.post(base);
    await postings.post({ ...base, date: '2026-11-02', type: 'penalty', amountCents: 500 });
    await postings.post({ ...base, date: '2026-11-02', type: 'receipt', amountCents: 2000, receivableCode: '1200' });
    const result = await queries.lotLedger(base.lotId!, { from: '2026-11-02', to: '2026-11-02' });
    expect(result.openingBalance.amountCents).toBe(10000);
    expect(result.lines.map((line) => line.runningBalance.amountCents)).toEqual([10500, 8500]);
    expect((await queries.lotLedger(base.lotId!, { from: '2026-12-01' })).openingBalance.amountCents).toBe(8500);
    await expect(queries.lotLedger(base.lotId!, { from: '2026-12-01', to: '2026-11-01' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  }));

  it('restores each account exactly through a linked reversal and rejects duplicates', async () => fixture(async (base) => {
    const original = await postings.post(base);
    const reversal = await ledger.reverse(original.id, '2026-12-01', 'Correction');
    const entry = await transactions.current().selectFrom('strata.journal_entries').select('reversal_of').where('id', '=', reversal.id).executeTakeFirstOrThrow();
    expect(entry.reversal_of).toBe(original.id);
    for (const account of (await queries.trialBalance(base.schemeId)).accounts) expect(account.debitCents).toBe(account.creditCents);
    expect((await queries.lotLedger(base.lotId!)).closingBalance.amountCents).toBe(0);
    await expect(ledger.reverse(original.id, '2026-12-02')).rejects.toMatchObject({ code: 'ALREADY_REVERSED' });
  }));

  it('keeps the trial balance zero through a deterministic random posting sequence', async () => fixture(async (base) => {
    let state = 12345;
    for (let index = 0; index < 40; index++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const receipt = state % 2 === 0;
      const entry = await postings.post({ ...base, amountCents: state % 100000 + 1,
        type: receipt ? 'receipt' : 'levy', receivableCode: receipt ? '1200' : undefined });
      if (state % 3 === 0) await ledger.reverse(entry.id, '2026-11-02');
      expect((await queries.trialBalance(base.schemeId)).differenceCents).toBe('0');
    }
  }));

  it('requires locked, current reconciliations; closes once and permits corrections only in an open month', async () => fixture(async (base) => {
    const original = await postings.post(base);
    await expect(periods.close(base.schemeId, '2026-11-01')).rejects.toMatchObject({ code: 'RECONCILIATION_REQUIRED' });
    const tx = transactions.current();
    const bank = await tx.selectFrom('strata.bank_accounts').select('id').where('scheme_id', '=', base.schemeId).executeTakeFirstOrThrow();
    const recId = randomUUID();
    await tx.insertInto('strata.reconciliations').values({ id: recId, tenant_id: transactions.currentTenantId(), bank_account_id: bank.id,
      period: '2026-11-01', statement_balance_cents: 0, ledger_balance_cents: 0, unpresented_cents: 0, outstanding_deposits_cents: 0,
      status: 'balanced' }).execute();
    await expect(periods.close(base.schemeId, '2026-11-01')).rejects.toMatchObject({ code: 'RECONCILIATION_REQUIRED' });
    await tx.updateTable('strata.reconciliations').set({ status: 'locked', locked_by: randomUUID(), locked_at: new Date(), ledger_balance_cents: 1 }).where('id', '=', recId).execute();
    await expect(periods.close(base.schemeId, '2026-11-01')).rejects.toMatchObject({ code: 'RECONCILIATION_STALE_OR_UNBALANCED' });
    await tx.updateTable('strata.reconciliations').set({ ledger_balance_cents: 0 }).where('id', '=', recId).execute();
    expect(await periods.close(base.schemeId, '2026-11-01')).toMatchObject({ status: 'closed' });
    const originalLine = await tx.selectFrom('strata.ledger_lines').selectAll().where('journal_entry_id', '=', original.id).executeTakeFirstOrThrow();
    await sql`SAVEPOINT closed_line_probe`.execute(tx);
    await expect(tx.insertInto('strata.ledger_lines').values({ tenant_id: transactions.currentTenantId(),
      journal_entry_id: original.id, scheme_id: base.schemeId, account_id: originalLine.account_id,
      fund_id: base.fundId, debit_cents: 1, credit_cents: 0 }).execute()).rejects.toThrow('PERIOD_CLOSED');
    await sql`ROLLBACK TO SAVEPOINT closed_line_probe`.execute(tx);
    await expect(postings.post(base)).rejects.toMatchObject({ code: 'PERIOD_CLOSED' });
    await expect(ledger.reverse(original.id, '2026-11-02')).rejects.toMatchObject({ code: 'PERIOD_CLOSED' });
    await ledger.reverse(original.id, '2026-12-01');
    await expect(periods.close(base.schemeId, '2026-11-01')).rejects.toMatchObject({ code: 'PERIOD_CLOSED' });
  }));

  it('does not guess receipt allocation or invoice GST and validates the supplied amounts', async () => fixture(async (base, supplierId) => {
    await expect(postings.post({ ...base, type: 'receipt' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(postings.post({ ...base, type: 'supplier_invoice', lotId: undefined, supplierId, expenseCode: '5100', gstCents: 10001 }))
      .rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await postings.post({ ...base, type: 'receipt', receivableCode: '2100' });
    expect((await queries.lotLedger(base.lotId!)).closingBalance.amountCents).toBe(-10000);
  }));
});
