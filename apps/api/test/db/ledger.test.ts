import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, describe, expect, it } from 'vitest';
import { createDb, TenantTransaction } from '../../src/core/database';
import { requestContext } from '../../src/core/request-context';
import { LedgerService, type JournalInput } from '../../src/strata/ledger.service';
import { StrataChangeWriter } from '../../src/strata/strata-changes';
import { APP_DATABASE_URL } from './helpers';

const db = createDb(APP_DATABASE_URL);
const transactions = new TenantTransaction(db);
const ledger = new LedgerService(transactions, new StrataChangeWriter(transactions));
afterAll(() => db.destroy());

async function fixture(work: (entry: JournalInput) => Promise<void>) {
  const principal = { tenantId: randomUUID(), actorId: randomUUID(), actorType: 'user' as const };
  const rollback = new Error('fixture rollback');
  await expect(requestContext.run({ principal }, () => transactions.run(async (tx) => {
    const schemeId = randomUUID();
    const fundId = randomUUID();
    const accountId = randomUUID();
    const incomeId = randomUUID();
    await tx.insertInto('strata.schemes').values({ id: schemeId, tenant_id: principal.tenantId,
      name: 'Ledger test', registration_no: schemeId, jurisdiction: 'AU-QLD', address: {} }).execute();
    await tx.insertInto('strata.funds').values({ id: fundId, tenant_id: principal.tenantId, scheme_id: schemeId,
      type: 'admin', name: 'Admin' }).execute();
    await tx.insertInto('strata.gl_accounts').values([
      { id: accountId, tenant_id: principal.tenantId, scheme_id: schemeId, code: '1200', name: 'Receivable', type: 'asset' },
      { id: incomeId, tenant_id: principal.tenantId, scheme_id: schemeId, code: '4000', name: 'Income', type: 'income' },
    ]).execute();
    await work({ schemeId, date: '2026-11-23', sourceType: 'test', lines: [
      { accountId, fundId, debitCents: 10001, creditCents: 0 },
      { accountId: incomeId, fundId, debitCents: 0, creditCents: 10001 },
    ] });
    throw rollback;
  }))).rejects.toBe(rollback);
}

describe('VX-022 atomic journal posting', () => {
  it('stores balanced lines, derives the month, and records audit and outbox together', async () => fixture(async (entry) => {
    const { id } = await ledger.post(entry);
    const tx = transactions.current();
    const journal = await tx.selectFrom('strata.journal_entries').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
    expect(journal.posted_by).toBe(requestContext.getStore()?.principal?.actorId);
    expect(await tx.selectFrom('strata.ledger_lines').select('id').where('journal_entry_id', '=', id).execute()).toHaveLength(2);
    expect(await tx.selectFrom('platform.audit_events').select('id').where('entity_id', '=', id).execute()).toHaveLength(1);
    expect(await tx.selectFrom('platform.outbox_events').select('id').where('subject_id', '=', id).execute()).toHaveLength(1);
    await sql`SET CONSTRAINTS strata.je_balanced IMMEDIATE`.execute(tx);
  }));

  it('rejects unbalanced entries before saving anything', async () => fixture(async (entry) => {
    entry.lines[0]!.debitCents++;
    await expect(ledger.post(entry)).rejects.toMatchObject({ code: 'UNBALANCED_ENTRY' });
    expect(await transactions.current().selectFrom('strata.journal_entries').select('id').execute()).toEqual([]);
  }));

  it('rejects invalid dates, fractional cents, unsafe integers and two-sided lines', async () => fixture(async (entry) => {
    for (const invalid of [
      { ...entry, date: '2026-02-30' },
      ...[1.5, Number.MAX_SAFE_INTEGER + 1, -1].map((amount) => ({ ...entry,
        lines: [{ ...entry.lines[0]!, debitCents: amount }, entry.lines[1]!] })),
      { ...entry, lines: [{ ...entry.lines[0]!, creditCents: 1 }, entry.lines[1]!] },
    ]) await expect(ledger.post(invalid)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  }));

  it('rejects account, fund, lot and supplier references outside the scope', async () => fixture(async (entry) => {
    for (const key of ['accountId', 'fundId', 'lotId', 'supplierId'] as const) {
      await expect(ledger.post({ ...entry, lines: [{ ...entry.lines[0]!, [key]: randomUUID() }, entry.lines[1]!] }))
        .rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    }
  }));

  it('rejects a closed month', async () => fixture(async (entry) => {
    await transactions.current().insertInto('strata.periods').values({
      tenant_id: transactions.currentTenantId(), scheme_id: entry.schemeId, month: '2026-11-01', status: 'closed',
    }).execute();
    await expect(ledger.post(entry)).rejects.toMatchObject({ code: 'PERIOD_CLOSED' });
  }));

  it('hides a different tenant scheme', async () => fixture(async (entry) => {
    const other = { tenantId: randomUUID(), actorId: randomUUID(), actorType: 'user' as const };
    await requestContext.run({ principal: other }, async () => {
      await expect(ledger.post(entry)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    });
  }));

  it('rolls back the journal, lines, period, audit and outbox if the transaction fails', async () => {
    const tenantId = randomUUID();
    const principal = { tenantId, actorId: randomUUID(), actorType: 'user' as const };
    await requestContext.run({ principal }, async () => {
      const failure = new Error('transaction failure');
      await expect(transactions.run(async (tx) => {
        const schemeId = randomUUID(); const fundId = randomUUID(); const accountId = randomUUID();
        await tx.insertInto('strata.schemes').values({ id: schemeId, tenant_id: tenantId, name: 'Rollback',
          registration_no: schemeId, jurisdiction: 'AU-QLD', address: {} }).execute();
        await tx.insertInto('strata.funds').values({ id: fundId, tenant_id: tenantId, scheme_id: schemeId, type: 'admin', name: 'Admin' }).execute();
        await tx.insertInto('strata.gl_accounts').values({ id: accountId, tenant_id: tenantId, scheme_id: schemeId, code: '1000', name: 'Bank', type: 'asset' }).execute();
        await ledger.post({ schemeId, date: '2026-11-23', sourceType: 'test', lines: [
          { accountId, fundId, debitCents: 500, creditCents: 0 }, { accountId, fundId, debitCents: 0, creditCents: 500 },
        ] });
        throw failure;
      })).rejects.toBe(failure);
      await transactions.run(async (tx) => {
        for (const table of ['strata.journal_entries', 'strata.ledger_lines', 'strata.periods', 'platform.audit_events', 'platform.outbox_events']) {
          expect(await tx.selectFrom(table).select('tenant_id').execute()).toEqual([]);
        }
      });
    });
  });
});
