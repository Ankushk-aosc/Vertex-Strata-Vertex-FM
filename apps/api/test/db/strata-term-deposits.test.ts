/**
 * TD-01 Strata term deposits: placement and maturity post balanced trust-ledger entries on the fund, the trial
 * balance stays balanced, short trust cash is refused, a deposit matures once, the entries are reversed at source,
 * RBAC (strata.journal.post to write, strata.ledger.read to read) and tenant isolation.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';
import { expectedInterestCents } from '../../src/strata/finance/term-deposits.service';

type Method = 'GET' | 'POST';
let h: Harness;
let schemeId: string;
let today: string;
const acc = (method: Method, url: string, body?: unknown, opts: { role?: string; tenant?: number; key?: string } = {}) =>
  h.call(method, url, { role: opts.role ?? 'strata_accountant', tenant: opts.tenant ?? 0, body, headers: method === 'POST' ? { 'idempotency-key': opts.key ?? randomUUID() } : undefined });
const q = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => (await asTenant(h.db, h.tenants[0]!, text, params)).rows as T[];
const balance = async (code: string, fund?: string) =>
  Number(
    (
      await q<{ c: string }>(
        `SELECT COALESCE(SUM(l.debit_cents - l.credit_cents), 0) AS c FROM strata.ledger_lines l JOIN strata.gl_accounts a ON a.id = l.account_id LEFT JOIN strata.funds f ON f.id = l.fund_id
          WHERE l.scheme_id = $1 AND a.code = $2 ${fund ? 'AND f.type = $3' : ''}`,
        fund ? [schemeId, code, fund] : [schemeId, code],
      )
    )[0]!.c,
  );

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  const s = await h.call('POST', '/strata/schemes', { role: 'strata_manager', body: { name: 'TD Towers', registrationNo: 'SP-4401', jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' } });
  expect(s.statusCode, s.body).toBe(201);
  schemeId = s.json().id;
  const lot = await h.call('POST', `/strata/schemes/${schemeId}/lots`, { role: 'strata_manager', body: { lotNumber: '1', entitlement: 100 } });
  expect(lot.statusCode).toBe(201);
  today = (await h.call('GET', `/strata/dashboard?schemeId=${schemeId}`, { role: 'strata_manager' })).json().asAt;
  // $10,000 of trust cash: a receipt with nothing owing becomes owner credit (DR 1000 / CR 2100).
  const r = await acc('POST', '/strata/payments', { schemeId, lotId: lot.json().id, amount: { amountCents: 1_000_000 }, receivedAt: today });
  expect(r.statusCode, r.body).toBe(201);
});
afterAll(async () => h?.close());

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

describe('TD-01 term deposits', () => {
  it('computes simple interest in whole cents', () => {
    expect(expectedInterestCents(1_000_000, 485, '2026-01-01', '2027-01-01')).toBe(48_500);
    expect(expectedInterestCents(500_000, 400, '2026-01-01', '2026-04-01')).toBe(4_932); // 90 days
  });

  it('places a deposit (DR 1010 / CR 1000 on the fund) and matures it with interest (CR 4100)', async () => {
    const cashBefore = await balance('1000');
    const placed = await acc('POST', `/strata/schemes/${schemeId}/term-deposits`, { fund: 'capital_works', bank: 'NAB', accountRef: 'TD-778', principal: { amountCents: 600_000 }, rateBps: 485, placedOn: today, maturesOn: addDays(today, 90) });
    expect(placed.statusCode, placed.body).toBe(201);
    const td = placed.json();
    expect(td).toMatchObject({ status: 'active', fund: 'capital_works', principal: { amountCents: 600_000 }, rateBps: 485, interest: null, maturityEntryId: null });
    expect(td.expectedInterest.amountCents).toBe(expectedInterestCents(600_000, 485, today, addDays(today, 90)));
    expect(await balance('1000')).toBe(cashBefore - 600_000);
    expect(await balance('1010', 'capital_works')).toBe(600_000);

    const list = (await acc('GET', `/strata/schemes/${schemeId}/term-deposits`)).json();
    expect(list.data.map((d: { id: string }) => d.id)).toContain(td.id);
    expect(list.totals.activePrincipal.amountCents).toBe(600_000);

    // Reversed at source only: the generic journal reversal refuses the entry.
    const rev = await acc('POST', `/strata/journals/${td.placementEntryId}/reverse`, { date: today });
    expect(rev.statusCode).toBe(409);
    expect(rev.json().code).toBe('REVERSE_AT_SOURCE');

    const matured = await acc('POST', `/strata/term-deposits/${td.id}/mature`, { maturedOn: today, interest: { amountCents: 7_175 } });
    expect(matured.statusCode, matured.body).toBe(200);
    expect(matured.json()).toMatchObject({ status: 'matured', interest: { amountCents: 7_175 }, maturedOn: today });
    expect(await balance('1010', 'capital_works')).toBe(0);
    expect(await balance('1000')).toBe(cashBefore + 7_175);
    expect(await balance('4100', 'capital_works')).toBe(-7_175);
    expect((await acc('POST', `/strata/term-deposits/${td.id}/mature`, { maturedOn: today, interest: { amountCents: 1 } })).statusCode).toBe(409);

    const tb = (await acc('GET', `/strata/schemes/${schemeId}/trial-balance`)).json();
    expect(tb.balanced).toBe(true);
    expect(tb.totalDebitCents).toBeGreaterThan(0);
    expect(tb.totalDebitCents).toBe(tb.totalCreditCents);
  });

  it('refuses a deposit larger than the trust cash, bad dates, and runs a retried key once', async () => {
    const tooBig = await acc('POST', `/strata/schemes/${schemeId}/term-deposits`, { fund: 'admin', bank: 'NAB', accountRef: 'TD-1', principal: { amountCents: 50_000_000 }, rateBps: 400, placedOn: today, maturesOn: addDays(today, 30) });
    expect(tooBig.statusCode).toBe(422);
    expect(tooBig.json().code).toBe('INSUFFICIENT_TRUST_CASH');
    const backwards = await acc('POST', `/strata/schemes/${schemeId}/term-deposits`, { fund: 'admin', bank: 'NAB', accountRef: 'TD-2', principal: { amountCents: 1_000 }, rateBps: 400, placedOn: today, maturesOn: today });
    expect(backwards.statusCode).toBe(422);
    const key = randomUUID();
    const body = { fund: 'admin', bank: 'Macquarie', accountRef: 'TD-3', principal: { amountCents: 10_000 }, rateBps: 300, placedOn: today, maturesOn: addDays(today, 60) };
    const a = await acc('POST', `/strata/schemes/${schemeId}/term-deposits`, body, { key });
    const b = await acc('POST', `/strata/schemes/${schemeId}/term-deposits`, body, { key });
    expect(a.statusCode).toBe(201);
    expect(b.json().id).toBe(a.json().id);
    expect(await q("SELECT 1 FROM strata.term_deposits WHERE account_ref = 'TD-3'")).toHaveLength(1);
  });

  it('enforces RBAC and tenant isolation', async () => {
    const td = (await acc('POST', `/strata/schemes/${schemeId}/term-deposits`, { fund: 'admin', bank: 'NAB', accountRef: 'TD-9', principal: { amountCents: 1_000 }, rateBps: 100, placedOn: today, maturesOn: addDays(today, 30) })).json();
    const body = { fund: 'admin', bank: 'NAB', accountRef: 'X', principal: { amountCents: 1_000 }, rateBps: 100, placedOn: today, maturesOn: addDays(today, 30) };
    // strata.journal.post is the accountant's only; the manager and admin can read
    expect((await acc('POST', `/strata/schemes/${schemeId}/term-deposits`, body, { role: 'strata_manager' })).statusCode).toBe(403);
    expect((await acc('POST', `/strata/schemes/${schemeId}/term-deposits`, body, { role: 'tenant_admin' })).statusCode).toBe(403);
    expect((await acc('GET', `/strata/schemes/${schemeId}/term-deposits`, undefined, { role: 'strata_manager' })).statusCode).toBe(200);
    expect((await acc('GET', `/strata/schemes/${schemeId}/term-deposits`, undefined, { role: 'technician' })).statusCode).toBe(403);
    // tenant B sees nothing of tenant A
    expect((await acc('GET', `/strata/term-deposits/${td.id}`, undefined, { tenant: 1 })).statusCode).toBe(404);
    expect((await acc('GET', `/strata/schemes/${schemeId}/term-deposits`, undefined, { tenant: 1 })).statusCode).toBe(404);
    expect((await acc('POST', `/strata/term-deposits/${td.id}/mature`, { maturedOn: today, interest: { amountCents: 0 } }, { tenant: 1 })).statusCode).toBe(404);
    expect((await acc('POST', `/strata/schemes/${schemeId}/term-deposits`, body, { tenant: 1 })).statusCode).toBe(404);
  });
});
