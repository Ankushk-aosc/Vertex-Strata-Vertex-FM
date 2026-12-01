/**
 * VX-022 acceptance: trial balance always zero (FIN-04), reversal restores balances (FIN-08), lot ledger running
 * balance (EV-039), closed periods immutable (FIN-09), unbalanced rejected (FIN-03). Standard postings go through
 * LedgerService directly (their HTTP callers — levy runs, receipts, invoices — arrive in later items).
 * FIX-09: a reversal moves the charges and receipt it touches (and frees the receipt's bank line); manual journals
 * cannot post to 1200/1210; supplier entries are reversed through their own workflow.
 */
import { randomUUID } from 'node:crypto';
import { localDate } from '@vertex/domain-kit';
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TenantTransaction } from '../../src/core/database';
import { LedgerService } from '../../src/strata/ledger/ledger.service';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let ledger: LedgerService;
let tt: TenantTransaction;
let schemeId: string;
let lots: string[];
let supplierId: string;

const inTenant = <T>(fn: () => Promise<T>) => tt.run(fn, { tenantId: h.tenants[0]! });
const tb = () => inTenant(() => ledger.trialBalance(schemeId));

beforeAll(async () => {
  h = await startHarness({ tenants: 1 });
  ledger = h.app.get(LedgerService);
  tt = h.app.get(TenantTransaction);
  const s = await h.call('POST', '/strata/schemes', {
    role: 'strata_manager',
    body: { name: 'Ledger Test', registrationNo: 'CTS 7001', jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-07-01' },
  });
  schemeId = s.json().id;
  lots = [];
  for (const n of ['1', '2', '3']) lots.push((await h.call('POST', `/strata/schemes/${schemeId}/lots`, { role: 'strata_manager', body: { lotNumber: n, entitlement: 10 } })).json().id);
  supplierId = '00000000-0000-4000-8000-000000000001'; // sub-ledger tag only; suppliers arrive with VX-042
});
afterAll(async () => h?.close());

describe('posting rules', () => {
  it('FIN-03: an unbalanced manual journal is 422 UNBALANCED_ENTRY; nothing is written', async () => {
    const res = await h.call('POST', '/strata/journals', {
      role: 'strata_accountant',
      headers: { 'idempotency-key': 'unbalanced-001' },
      body: { schemeId, entryDate: '2026-07-01', memo: 'bad', lines: [{ accountCode: '1000', debitCents: 100 }, { accountCode: '4200', creditCents: 99 }] },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ code: 'UNBALANCED_ENTRY' });
    expect((await tb()).totalDebitCents).toBe(0);
  });

  it('rejects unknown accounts and lots of another scheme; owners cannot post journals', async () => {
    const bad = await h.call('POST', '/strata/journals', { role: 'strata_accountant', headers: { 'idempotency-key': 'unknown-acc-01' }, body: { schemeId, entryDate: '2026-07-01', memo: 'x', lines: [{ accountCode: '9999', debitCents: 1 }, { accountCode: '4200', creditCents: 1 }] } });
    expect(bad.statusCode).toBe(422);
    const owner = await h.call('POST', '/strata/journals', { role: 'owner', headers: { 'idempotency-key': 'owner-post-01' }, body: { schemeId, entryDate: '2026-07-01', memo: 'x', lines: [{ accountCode: '1000', debitCents: 1 }, { accountCode: '4200', creditCents: 1 }] } });
    expect(owner.statusCode).toBe(403);
  });

  it('the DB itself still rejects an unbalanced entry (je_balanced trigger)', async () => {
    const t = h.tenants[0]!;
    await expect(
      asTenant(
        h.db,
        t,
        `WITH e AS (INSERT INTO strata.journal_entries (id, tenant_id, scheme_id, entry_date, period, source_type, posted_by) VALUES (gen_random_uuid(), $1, $2, '2026-07-01', '2026-07-01', 'manual', 'test') RETURNING id)
         INSERT INTO strata.ledger_lines (tenant_id, journal_entry_id, scheme_id, account_id, debit_cents) SELECT $1, e.id, $2, (SELECT id FROM strata.gl_accounts WHERE scheme_id = $2 AND code = '1000'), 5 FROM e`,
        [t, schemeId],
      ),
    ).rejects.toThrow(/UNBALANCED_ENTRY/);
  });
});

type Op =
  | { k: 'levy'; lot: number; fund: 'admin' | 'capital_works'; c: number }
  | { k: 'penalty'; lot: number; c: number }
  | { k: 'sundry'; lot: number; c: number }
  | { k: 'receipt'; lot: number; c: number; alloc: number }
  | { k: 'invoice'; c: number; gst: number }
  | { k: 'paySupplier'; c: number }
  | { k: 'bankFee'; c: number }
  | { k: 'reverseLast' };

const op: fc.Arbitrary<Op> = fc.oneof(
  fc.record({ k: fc.constant('levy' as const), lot: fc.nat(2), fund: fc.constantFrom('admin' as const, 'capital_works' as const), c: fc.integer({ min: 1, max: 5_000_000 }) }),
  fc.record({ k: fc.constant('penalty' as const), lot: fc.nat(2), c: fc.integer({ min: 1, max: 50_000 }) }),
  fc.record({ k: fc.constant('sundry' as const), lot: fc.nat(2), c: fc.integer({ min: 1, max: 100_000 }) }),
  fc.record({ k: fc.constant('receipt' as const), lot: fc.nat(2), c: fc.integer({ min: 1, max: 5_000_000 }), alloc: fc.integer({ min: 0, max: 100 }) }),
  fc.record({ k: fc.constant('invoice' as const), c: fc.integer({ min: 1, max: 2_000_000 }), gst: fc.integer({ min: 0, max: 200_000 }) }),
  fc.record({ k: fc.constant('paySupplier' as const), c: fc.integer({ min: 1, max: 2_000_000 }) }),
  fc.record({ k: fc.constant('bankFee' as const), c: fc.integer({ min: 1, max: 5_000 }) }),
  fc.constant({ k: 'reverseLast' as const }),
);

async function apply(ops: Op[], date: string) {
  const posted: string[] = [];
  for (const o of ops) {
    const lotId = 'lot' in o ? lots[o.lot]! : '';
    switch (o.k) {
      case 'levy': posted.push(await ledger.levy({ schemeId, lotId, fund: o.fund, amountCents: o.c, date })); break;
      case 'penalty': posted.push(await ledger.penalty({ schemeId, lotId, amountCents: o.c, date })); break;
      case 'sundry': posted.push(await ledger.sundry({ schemeId, lotId, amountCents: o.c, date })); break;
      case 'receipt': {
        const a = Math.floor((o.c * o.alloc) / 100);
        posted.push(await ledger.receipt({ schemeId, lotId, amountCents: o.c, date, allocations: a > 0 ? [{ amountCents: a, fund: 'admin' }] : [] }));
        break;
      }
      case 'invoice': posted.push(await ledger.supplierInvoice({ schemeId, supplierId, expenseCode: '5200', fund: 'admin', netCents: o.c, gstCents: o.gst, date })); break;
      case 'paySupplier': posted.push(await ledger.supplierPayment({ schemeId, supplierId, amountCents: o.c, date })); break;
      case 'bankFee': posted.push(await ledger.bankFee({ schemeId, amountCents: o.c, date })); break;
      case 'reverseLast': {
        const last = posted.pop();
        if (last) await ledger.reverse(last, date);
        break;
      }
    }
  }
}

const balances = (t: Awaited<ReturnType<typeof tb>>) => Object.fromEntries(t.accounts.map((a) => [a.code, a.debitCents - a.creditCents]));

describe('FIN-04 / FIN-08 (model-based)', () => {
  it('FIN-04: after any random sequence of standard postings and reversals, the trial balance sums to zero', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(op, { minLength: 1, maxLength: 12 }), async (ops) => {
        await inTenant(() => apply(ops, '2026-07-15'));
        const t = await tb();
        return t.balanced && t.totalDebitCents === t.totalCreditCents;
      }),
      { numRuns: 25 },
    );
  });

  it('FIN-08: reversing an entry restores every account balance exactly', async () => {
    await fc.assert(
      fc.asyncProperty(op.filter((o) => o.k !== 'reverseLast'), async (o) => {
        const before = balances(await tb());
        await inTenant(async () => {
          await apply([o], '2026-07-20');
          const entry = (await h.app.get(TenantTransaction).current().selectFrom('strata.journal_entries').select('id').where('scheme_id', '=', schemeId).where('reversal_of', 'is', null).where('source_type', '!=', 'reversal').orderBy('posted_at', 'desc').limit(1).executeTakeFirstOrThrow()).id;
          await ledger.reverse(entry, '2026-07-21');
        });
        expect(balances(await tb())).toEqual(before);
        return true;
      }),
      { numRuns: 20 },
    );
  });

  it('a reversal references the original and cannot be repeated or reversed', async () => {
    const res = await h.call('POST', '/strata/journals', { role: 'strata_accountant', headers: { 'idempotency-key': 'manual-rev-001' }, body: { schemeId, entryDate: '2026-07-22', memo: 'Opening balance', lines: [{ accountCode: '1000', debitCents: 1000 }, { accountCode: '3000', creditCents: 1000 }] } });
    expect(res.statusCode).toBe(201);
    const id = res.json().id;
    const rev = await h.call('POST', `/strata/journals/${id}/reverse`, { role: 'strata_accountant', headers: { 'idempotency-key': 'manual-rev-002' }, body: { date: '2026-07-23' } });
    expect(rev.statusCode).toBe(201);
    const row = (await asTenant(h.db, h.tenants[0]!, 'SELECT reversal_of FROM strata.journal_entries WHERE id = $1', [rev.json().id])).rows[0];
    expect(row.reversal_of).toBe(id);
    expect((await h.call('POST', `/strata/journals/${id}/reverse`, { role: 'strata_accountant', headers: { 'idempotency-key': 'manual-rev-003' }, body: { date: '2026-07-23' } })).statusCode).toBe(409);
    expect((await h.call('POST', `/strata/journals/${rev.json().id}/reverse`, { role: 'strata_accountant', headers: { 'idempotency-key': 'manual-rev-004' }, body: { date: '2026-07-23' } })).statusCode).toBe(409);
  });
});

describe('lot ledger (OBSERVED EV-039)', () => {
  it('shows levy, penalty and receipt lines with a correct running balance', async () => {
    const lotId = (await h.call('POST', `/strata/schemes/${schemeId}/lots`, { role: 'strata_manager', body: { lotNumber: '9', entitlement: 10 } })).json().id;
    await inTenant(async () => {
      await ledger.levy({ schemeId, lotId, fund: 'admin', amountCents: 75_000, date: '2026-08-01' });
      await ledger.levy({ schemeId, lotId, fund: 'capital_works', amountCents: 25_000, date: '2026-08-01' });
      await ledger.penalty({ schemeId, lotId, amountCents: 849, date: '2026-09-01' });
      await ledger.receipt({ schemeId, lotId, amountCents: 60_000, date: '2026-09-10', allocations: [{ amountCents: 60_000, fund: 'admin' }] });
      await ledger.receipt({ schemeId, lotId, amountCents: 50_000, date: '2026-09-20', allocations: [{ amountCents: 40_849 }] }); // 9,151 c unallocated → 2100 credit
    });
    const res = await h.call('GET', `/strata/lots/${lotId}/ledger`, { role: 'strata_manager' });
    expect(res.statusCode).toBe(200);
    const l = res.json();
    expect(l.lines.map((x: { type: string; runningBalance: { amountCents: number } }) => [x.type, x.runningBalance.amountCents])).toEqual([
      ['levy', 75_000],
      ['levy', 100_000],
      ['penalty', 100_849],
      ['receipt', 40_849],
      ['receipt', 0],
      ['receipt', -9_151],
    ]);
    expect(l.closingBalance).toEqual({ amountCents: -9_151, currency: 'AUD' });
    expect(l.lines[0]).toMatchObject({ date: '2026-08-01', fund: 'admin', debit: { amountCents: 75_000 } });

    // QA-D16: a window that ends before it starts is 422 on /to, not an empty 200.
    const reversed = await h.call('GET', `/strata/lots/${lotId}/ledger?from=2026-12-01&to=2026-01-01`, { role: 'strata_manager' });
    expect(reversed.statusCode, reversed.body).toBe(422);
    expect(reversed.json().errors[0].path).toBe('/to');
    const window = (await h.call('GET', `/strata/lots/${lotId}/ledger?from=2026-09-01&to=2026-09-15`, { role: 'strata_manager' })).json();
    expect(window.openingBalance.amountCents).toBe(100_000);
    expect(window.lines.map((x: { runningBalance: { amountCents: number } }) => x.runningBalance.amountCents)).toEqual([100_849, 40_849]);
    expect((await h.call('GET', `/strata/lots/${lotId}/ledger`, { role: 'occupier' })).statusCode).toBe(403);
  });
});

describe('periods (SM-28, BR-ST-12, FIN-09)', () => {
  it('cannot close without a locked reconciliation; once closed, postings into it are 409 PERIOD_CLOSED', async () => {
    const blocked = await h.call('POST', `/strata/schemes/${schemeId}/periods/2026-07/close`, { role: 'strata_accountant' });
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json().reason).toBe('RECONCILIATION_NOT_LOCKED');

    const t = h.tenants[0]!;
    await asTenant(
      h.db,
      t,
      `INSERT INTO strata.reconciliations (id, tenant_id, bank_account_id, period, statement_balance_cents, ledger_balance_cents, unpresented_cents, outstanding_deposits_cents, status)
       SELECT gen_random_uuid(), $1, id, '2026-07-01', 0, 0, 0, 0, 'locked' FROM strata.bank_accounts WHERE scheme_id = $2`,
      [t, schemeId],
    );
    const closed = await h.call('POST', `/strata/schemes/${schemeId}/periods/2026-07/close`, { role: 'strata_accountant' });
    expect(closed.statusCode).toBe(200);
    expect(closed.json()).toMatchObject({ month: '2026-07-01', status: 'closed' });
    expect((await h.call('POST', `/strata/schemes/${schemeId}/periods/2026-07/close`, { role: 'strata_accountant' })).statusCode).toBe(409);

    const late = await h.call('POST', '/strata/journals', { role: 'strata_accountant', headers: { 'idempotency-key': 'closed-period-1' }, body: { schemeId, entryDate: '2026-07-31', memo: 'late', lines: [{ accountCode: '1000', debitCents: 1 }, { accountCode: '4200', creditCents: 1 }] } });
    expect(late.statusCode).toBe(409);
    expect(late.json()).toMatchObject({ code: 'PERIOD_CLOSED' });
    // corrections go into an open period
    expect((await h.call('POST', '/strata/journals', { role: 'strata_accountant', headers: { 'idempotency-key': 'open-period-01' }, body: { schemeId, entryDate: '2026-08-02', memo: 'ok', lines: [{ accountCode: '1000', debitCents: 1 }, { accountCode: '4200', creditCents: 1 }] } })).statusCode).toBe(201);
    expect((await tb()).balanced).toBe(true);
  });
});

describe('FIX-09: reversals keep charges and receipts in step with the ledger', () => {
  const today = localDate(new Date(), 'Australia/Brisbane');
  const call = (method: 'GET' | 'POST', url: string, body?: unknown, role = 'strata_accountant') => h.call(method, url, { role, body, headers: method === 'POST' ? { 'idempotency-key': randomUUID() } : undefined });
  const entryOf = async (sourceType: string, sourceId: string) => (await asTenant(h.db, h.tenants[0]!, 'SELECT id FROM strata.journal_entries WHERE source_type = $1 AND source_id = $2', [sourceType, sourceId])).rows[0].id as string;
  const reverse = (entryId: string) => call('POST', `/strata/journals/${entryId}/reverse`, { date: today });
  const charge = async (id: string) => (await asTenant(h.db, h.tenants[0]!, 'SELECT outstanding_cents::int AS outstanding, status FROM strata.charges WHERE id = $1', [id])).rows[0];
  /** The lot's open charges equal its receivable balance on the ledger (1200 + 1210, lines that carry a charge). */
  const inStep = async (lotId: string) => {
    const r = (await asTenant(h.db, h.tenants[0]!, `SELECT
        (SELECT coalesce(sum(outstanding_cents), 0)::int FROM strata.charges WHERE lot_id = $1 AND status NOT IN ('void', 'written_off')) AS charges,
        (SELECT coalesce(sum(l.debit_cents - l.credit_cents), 0)::int FROM strata.ledger_lines l JOIN strata.gl_accounts a ON a.id = l.account_id WHERE l.lot_id = $1 AND a.code IN ('1200', '1210') AND l.charge_id IS NOT NULL) AS ledger`, [lotId])).rows[0];
    return r.charges === r.ledger ? r.charges : `charges ${r.charges} ≠ ledger ${r.ledger}`;
  };

  it('a receipt reversal puts the money back on the charge; then the charge reversal voids it', async () => {
    const lotId = lots[0]!;
    const c = await call('POST', '/strata/charges', { schemeId, lotId, description: 'Key replacement', amount: { amountCents: 10_000 }, dueDate: today }, 'strata_manager');
    expect(c.statusCode, c.body).toBe(201);
    const chargeId = c.json().id as string;
    const p = await call('POST', '/strata/payments', { schemeId, lotId, amount: { amountCents: 6_000 }, receivedAt: today });
    expect(p.statusCode, p.body).toBe(201);
    expect(await charge(chargeId)).toEqual({ outstanding: 4_000, status: 'part_paid' });
    expect(typeof (await inStep(lotId))).toBe('number'); // a number, not a mismatch message

    // The charge has money on it: reversing its issue is refused until the receipt is reversed.
    const early = await reverse(await entryOf('sundry', chargeId));
    expect(early.statusCode).toBe(409);
    expect(early.json().code).toBe('CHARGE_HAS_ALLOCATIONS');

    const r1 = await reverse(await entryOf('receipt', p.json().id));
    expect(r1.statusCode, r1.body).toBe(201);
    expect(await charge(chargeId)).toEqual({ outstanding: 10_000, status: 'issued' });
    expect((await asTenant(h.db, h.tenants[0]!, 'SELECT status FROM strata.payments WHERE id = $1', [p.json().id])).rows[0].status).toBe('reversed');
    expect(typeof (await inStep(lotId))).toBe('number');

    const r2 = await reverse(await entryOf('sundry', chargeId));
    expect(r2.statusCode, r2.body).toBe(201);
    expect(await charge(chargeId)).toEqual({ outstanding: 0, status: 'void' });
    expect(typeof (await inStep(lotId))).toBe('number');
    expect((await tb()).balanced).toBe(true);
  });

  it('reversing a bank-matched receipt frees its bank line for re-matching', async () => {
    const lot = (await h.call('GET', `/strata/lots/${lots[1]}`, { role: 'strata_manager' })).json();
    const account = (await call('GET', `/strata/schemes/${schemeId}/bank-accounts`)).json().data[0].id as string;
    const csv = ['Date,Description,Reference,Amount,Balance,Transaction Id', `${today},BPAY,${lot.crn},25.00,1025.00,REV-${randomUUID().slice(0, 8)}`].join('\n');
    const imp = await call('POST', `/strata/bank-accounts/${account}/statements`, { format: 'csv', content: csv });
    expect(imp.statusCode, imp.body).toBe(201);
    const line = (await call('GET', `/strata/bank-accounts/${account}/transactions?status=matched`)).json().data.find((t: { amountCents: number }) => t.amountCents === 2_500);
    const rev = await reverse(await entryOf('receipt', line.matchedId));
    expect(rev.statusCode, rev.body).toBe(201);
    const after = (await call('GET', `/strata/bank-accounts/${account}/transactions`)).json().data.find((t: { id: string }) => t.id === line.id);
    expect(after).toMatchObject({ status: 'unmatched', matchedId: null });
    expect((await asTenant(h.db, h.tenants[0]!, 'SELECT status FROM strata.payments WHERE id = $1', [line.matchedId])).rows[0].status).toBe('reversed');
  });

  it('manual journals cannot touch 1200/1210, and supplier entries are reversed at source', async () => {
    const manual = await call('POST', '/strata/journals', { schemeId, entryDate: today, memo: 'Write down', lines: [{ accountCode: '1200', lotId: lots[2], creditCents: 500 }, { accountCode: '5900', debitCents: 500 }] });
    expect(manual.statusCode).toBe(422);
    expect(manual.json().errors[0]).toMatchObject({ code: 'RECEIVABLE_ACCOUNT', path: '/lines/0/accountCode' });
    const paid = await inTenant(() => ledger.supplierPayment({ schemeId, supplierId, amountCents: 1_000, date: today }));
    const rev = await reverse(paid);
    expect(rev.statusCode).toBe(409);
    expect(rev.json().code).toBe('REVERSE_AT_SOURCE');
  });
});
