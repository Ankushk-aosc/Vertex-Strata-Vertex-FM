/**
 * BRD SF-05 and SF-06 (docs/17-brd): scheme-level money routes need the scheme in the caller's assignment scope.
 *  - SF-05: POST /strata/journals, POST /strata/journals/{id}/reverse, POST /strata/schemes/{id}/periods/{m}/close,
 *    GET and POST /strata/schemes/{id}/gl-accounts loaded the scheme or entry by id only, so an accountant scoped
 *    to scheme A could post to, reverse in, close and read the chart of scheme B;
 *  - SF-06: GET /strata/levy-notices/{id}/pdf loaded the notice by id only, so scheme-A staff could download
 *    scheme B's notices.
 * Out of reach is 404 and nothing changes. Tenant-wide staff keep full access; tenant isolation A → B and B → A.
 * This changes who may call the routes, not what they post: ledger rules, amounts and triggers are untouched.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
const q = (text: string, params: unknown[], tenant = 0) => asTenant(h.db, h.tenants[tenant]!, text, params);
const idem = () => ({ 'idempotency-key': `ls-${randomUUID()}` });
const journal = (schemeId: string, memo = 'Scope test') => ({ schemeId, entryDate: '2026-08-03', memo, lines: [{ accountCode: '1000', debitCents: 100 }, { accountCode: '4200', creditCents: 100 }] });
const entries = async (schemeId: string) => Number((await q('SELECT count(*)::int AS n FROM strata.journal_entries WHERE scheme_id = $1', [schemeId])).rows[0].n);

async function scheme(reg: string, tenant = 0) {
  const r = await h.call('POST', '/strata/schemes', { role: 'strata_manager', tenant, body: { name: `Ledger scope ${reg}`, registrationNo: reg, jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-07-01' } });
  expect(r.statusCode, r.body).toBe(201);
  const schemeId = r.json().id as string;
  const l = await h.call('POST', `/strata/schemes/${schemeId}/lots`, { role: 'strata_manager', tenant, body: { lotNumber: '1', entitlement: 10 } });
  expect(l.statusCode, l.body).toBe(201);
  return { schemeId, lotId: l.json().id as string };
}
/** A levy notice row for the scheme's lot (the levy run itself is covered by strata-finance.test.ts). */
async function notice(s: { schemeId: string; lotId: string }, tenant = 0) {
  const t = h.tenants[tenant]!;
  const run = randomUUID();
  const id = randomUUID();
  await q("INSERT INTO strata.levy_runs (id, tenant_id, scheme_id, period_due_date, status) VALUES ($1, $2, $3, '2026-10-01', 'completed')", [run, t, s.schemeId], tenant);
  await q('INSERT INTO strata.levy_notices (id, tenant_id, levy_run_id, lot_id, total_cents) VALUES ($1, $2, $3, $4, 12345)', [id, t, run, s.lotId], tenant);
  return id;
}

let A: { schemeId: string; lotId: string };
let B: { schemeId: string; lotId: string };
let accA: string; // strata_accountant scoped to scheme A
let mgrA: string; // strata_manager scoped to scheme A

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  A = await scheme('SP 7101');
  B = await scheme('SP 7102');
  accA = (await h.identity([{ role: 'strata_accountant', scopeType: 'scheme', scopeId: A.schemeId }])).token;
  mgrA = (await h.identity([{ role: 'strata_manager', scopeType: 'scheme', scopeId: A.schemeId }])).token;
});
afterAll(async () => h?.close());

describe('SF-05 ledger writes need the scheme in scope', () => {
  it('a scheme-A accountant posts manual journals to scheme A only', async () => {
    const before = await entries(B.schemeId);
    const bad = await h.call('POST', '/strata/journals', { token: accA, headers: idem(), body: journal(B.schemeId) });
    expect(bad.statusCode).toBe(404);
    expect(await entries(B.schemeId)).toBe(before);
    const ok = await h.call('POST', '/strata/journals', { token: accA, headers: idem(), body: journal(A.schemeId) });
    expect(ok.statusCode, ok.body).toBe(201);
  });

  it('a scheme-A accountant reverses scheme A entries only', async () => {
    const onB = (await h.call('POST', '/strata/journals', { role: 'strata_accountant', headers: idem(), body: journal(B.schemeId, 'B entry') })).json().id as string;
    const bad = await h.call('POST', `/strata/journals/${onB}/reverse`, { token: accA, headers: idem(), body: { date: '2026-08-04' } });
    expect(bad.statusCode).toBe(404);
    expect((await q('SELECT count(*)::int AS n FROM strata.journal_entries WHERE reversal_of = $1', [onB])).rows[0].n).toBe(0);
    const onA = (await h.call('POST', '/strata/journals', { role: 'strata_accountant', headers: idem(), body: journal(A.schemeId, 'A entry') })).json().id as string;
    const ok = await h.call('POST', `/strata/journals/${onA}/reverse`, { token: accA, headers: idem(), body: { date: '2026-08-04' } });
    expect(ok.statusCode, ok.body).toBe(201);
  });

  it("a scheme-A accountant cannot close scheme B's period; on A the normal close rules apply", async () => {
    const bad = await h.call('POST', `/strata/schemes/${B.schemeId}/periods/2026-07/close`, { token: accA });
    expect(bad.statusCode).toBe(404);
    const own = await h.call('POST', `/strata/schemes/${A.schemeId}/periods/2026-07/close`, { token: accA });
    expect(own.statusCode).toBe(409); // reached the close rules: no locked reconciliation yet
    expect(own.json().reason).toBe('RECONCILIATION_NOT_LOCKED');
  });

  it("a scheme-A accountant cannot read or extend scheme B's chart of accounts", async () => {
    const list = await h.call('GET', `/strata/schemes/${B.schemeId}/gl-accounts`, { token: accA });
    expect(list.statusCode).toBe(404);
    const add = await h.call('POST', `/strata/schemes/${B.schemeId}/gl-accounts`, { token: accA, body: { code: '6990', name: 'Scope probe', type: 'expense' } });
    expect(add.statusCode).toBe(404);
    expect((await q("SELECT count(*)::int AS n FROM strata.gl_accounts WHERE scheme_id = $1 AND code = '6990'", [B.schemeId])).rows[0].n).toBe(0);
    const mine = await h.call('GET', `/strata/schemes/${A.schemeId}/gl-accounts`, { token: accA });
    expect(mine.statusCode).toBe(200);
    expect(mine.json().data.length).toBeGreaterThan(0);
  });

  it('tenant-wide accountants keep full access; tenants never reach each other', async () => {
    expect((await h.call('POST', '/strata/journals', { role: 'strata_accountant', headers: idem(), body: journal(B.schemeId) })).statusCode).toBe(201);
    expect((await h.call('GET', `/strata/schemes/${B.schemeId}/gl-accounts`, { role: 'strata_accountant' })).statusCode).toBe(200);
    const other = await scheme('SP 7201', 1);
    expect((await h.call('POST', '/strata/journals', { role: 'strata_accountant', headers: idem(), body: journal(other.schemeId) })).statusCode).toBe(404); // A → B
    expect((await h.call('GET', `/strata/schemes/${A.schemeId}/gl-accounts`, { role: 'strata_accountant', tenant: 1 })).statusCode).toBe(404); // B → A
  });
});

describe('SF-06 levy notice PDF needs the scheme in scope', () => {
  it('scheme-A staff download scheme A notices only; tenant-wide staff all; other tenants none', async () => {
    const nA = await notice(A);
    const nB = await notice(B);
    for (const token of [mgrA, accA]) {
      expect((await h.call('GET', `/strata/levy-notices/${nB}/pdf`, { token })).statusCode).toBe(404);
      const ok = await h.call('GET', `/strata/levy-notices/${nA}/pdf`, { token });
      expect(ok.statusCode, ok.body).toBe(200);
      expect(ok.headers['content-type']).toContain('application/pdf');
    }
    expect((await h.call('GET', `/strata/levy-notices/${nB}/pdf`, { role: 'strata_manager' })).statusCode).toBe(200);
    expect((await h.call('GET', `/strata/levy-notices/${nB}/pdf`, { role: 'strata_manager', tenant: 1 })).statusCode).toBe(404); // B → A
  });
});
