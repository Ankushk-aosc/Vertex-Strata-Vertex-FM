/**
 * VX-070 acceptance criteria as equality checks, on data posted through the real services (levy runs, sundry
 * charges, a penalty, a receipt), so charges and the ledger come from the same postings:
 *  - FIN-10: Aged Debtors totals (per group and bucket, and the grand total) equal the ledger query for overdue
 *    receivables: Σ (DR − CR) on 1200/1210 for charges due before asAt.
 *  - FT-ST-31: the PDF has the observed column set, the Levy and Sundry groups with totals, the grand total, the
 *    GST note, the header and the footer (report name, scheme, printed date, page x of y).
 *  - FT-ST-33: each dashboard KPI equals its reference SQL from KPI_CATALOG.md.
 * Plus: natural lot order, excludeUnpresented=false parsed as false, scheme scope and
 * tenant isolation.
 */
import { randomUUID } from 'node:crypto';
import { localDate } from '@vertex/domain-kit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TenantTransaction } from '../../src/core/database';
import { LedgerService } from '../../src/strata/ledger/ledger.service';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let t0: string;
let today: string;
let main: { schemeId: string; lots: Record<string, string> };
let other: { schemeId: string; lots: Record<string, string> };

const mgr = (method: 'GET' | 'POST', url: string, body?: unknown) => h.call(method, url, { role: 'strata_manager', body, headers: method === 'POST' ? { 'idempotency-key': randomUUID() } : undefined });
const q = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => (await asTenant(h.db, t0, text, params)).rows as T[];
const addDays = (isoDate: string, n: number) => new Date(Date.parse(`${isoDate}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** A scheme with a building, lots (lot numbers that sort differently as text), owners, an approved budget and two levy runs. */
async function seedScheme(name: string, lotNumbers: string[]) {
  const scheme = (await mgr('POST', '/strata/schemes', { name, registrationNo: `SP-${Math.floor(10000 + Math.random() * 89999)}`, jurisdiction: 'AU-QLD', address: { line1: '1 Harbour St', suburb: 'Brisbane', state: 'QLD', postcode: '4000' }, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' })).json();
  const building = (await mgr('POST', `/strata/schemes/${scheme.id}/buildings`, { name: 'Tower A' })).json();
  const lots: Record<string, string> = {};
  for (const [i, n] of lotNumbers.entries()) {
    const lot = (await mgr('POST', `/strata/schemes/${scheme.id}/lots`, { lotNumber: n, unitLabel: `Unit ${n}`, floorLabel: `L${i + 1}`, buildingId: building.id, entitlement: 100 })).json();
    lots[n] = lot.id;
    const contact = (await h.call('POST', '/contacts', { role: 'tenant_admin', body: { kind: 'person', firstName: 'Owner', lastName: n, email: `owner-${randomUUID().slice(0, 6)}@example.test` } })).json();
    expect((await mgr('POST', `/strata/lots/${lot.id}/ownerships`, { contactId: contact.id, validFrom: '2025-01-01' })).statusCode).toBe(201);
  }
  const budget = (await mgr('POST', `/strata/schemes/${scheme.id}/budgets`, { fiscalYear: 2027, lines: [{ fund: 'admin', accountCode: '5100', amountCents: 400_000 }, { fund: 'capital_works', accountCode: '5200', amountCents: 200_000 }] })).json();
  expect((await mgr('POST', `/strata/budgets/${budget.id}/propose`)).statusCode).toBe(200);
  expect((await mgr('POST', `/strata/budgets/${budget.id}/approve`)).statusCode).toBe(200);
  for (const due of ['2026-07-01', '2026-10-01']) {
    const run = await mgr('POST', `/strata/schemes/${scheme.id}/levy-runs`, { periodDueDate: due });
    expect(run.statusCode, run.body).toBe(201);
  }
  return { schemeId: scheme.id as string, lots };
}

/** A penalty charge posted the way the arrears job posts it (DR 1200 / CR 4100), due `dueDate`. */
async function penalty(schemeId: string, lotId: string, cents: number, dueDate: string) {
  const id = randomUUID();
  await q("INSERT INTO strata.charges (id, tenant_id, scheme_id, lot_id, type, description, amount_cents, outstanding_cents, due_date, status) VALUES ($1, $2, $3, $4, 'penalty', 'Penalty interest', $5, $5, $6, 'issued')", [id, t0, schemeId, lotId, cents, dueDate]);
  const tenantTx = h.app.get(TenantTransaction);
  const ledger = h.app.get(LedgerService);
  await tenantTx.run(() => ledger.penalty({ schemeId, lotId, fund: 'admin', amountCents: cents, date: today, chargeId: id, memo: 'Penalty interest' }), { tenantId: t0 });
}

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  t0 = h.tenants[0]!;
  const tz = (await h.db.query('SELECT timezone FROM platform.tenants WHERE id = $1', [t0])).rows[0].timezone as string;
  today = localDate(new Date(), tz);

  main = await seedScheme('Report Towers', ['10', '2', '3']);
  other = await seedScheme('Other Court', ['1']);

  // Sundry charges (1210): one due 10 days ago, one due in the future (not overdue).
  for (const [lot, cents, due] of [['2', 12_345, addDays(today, -10)], ['3', 5_000, addDays(today, 20)]] as const) {
    expect((await mgr('POST', '/strata/charges', { schemeId: main.schemeId, lotId: main.lots[lot], description: 'Key replacement', amount: { amountCents: cents }, dueDate: due })).statusCode).toBe(201);
  }
  await penalty(main.schemeId, main.lots['10']!, 4_321, addDays(today, -70));
  // A part payment on lot 2 settles its oldest charges first, through the ledger.
  const pay = await h.call('POST', '/strata/payments', { role: 'strata_accountant', headers: { 'idempotency-key': randomUUID() }, body: { schemeId: main.schemeId, lotId: main.lots['2'], amount: { amountCents: 30_000 } } });
  expect(pay.statusCode, pay.body).toBe(201);
  // A pending invoice and two unreconciled bank lines for KPI-ST-09/10.
  const sup = (await h.call('POST', '/suppliers', { role: 'fm_manager', body: { name: 'KPI Supplier', trades: [] } })).json();
  await q("INSERT INTO strata.supplier_invoices (id, tenant_id, scheme_id, supplier_id, invoice_no, invoice_date, amount_cents, status) VALUES (gen_random_uuid(), $1, $2, $3, 'KPI-1', $4, 77700, 'pending_approval')", [t0, main.schemeId, sup.id, today]);
  const bank = (await q<{ id: string }>('SELECT id FROM strata.bank_accounts WHERE scheme_id = $1', [main.schemeId]))[0]!;
  const st = randomUUID();
  await q("INSERT INTO strata.bank_statements (id, tenant_id, bank_account_id, statement_date, opening_cents, closing_cents, source) VALUES ($1, $2, $3, $4, 0, 0, 'csv')", [st, t0, bank.id, today]);
  for (const [i, status] of ['unmatched', 'suggested', 'matched'].entries()) {
    await q('INSERT INTO strata.bank_transactions (id, tenant_id, statement_id, bank_account_id, txn_date, amount_cents, bank_ref, status) VALUES (gen_random_uuid(), $1, $2, $3, $4, 100, $5, $6)', [t0, st, bank.id, today, `KPI-${i}`, status]);
  }
});
afterAll(async () => h?.close());

type Totals = { days1to30: number; days31to60: number; days61to90: number; days91plus: number; totalCents: number };
const report = async (schemeId: string, extra = '') => {
  const res = await mgr('GET', `/strata/reports/aged-debtors?schemeId=${schemeId}&asAt=${today}${extra}`);
  expect(res.statusCode).toBe(200);
  return res.json();
};
const bucketSql = `CASE WHEN $2::date - c.due_date <= 30 THEN 'days1to30' WHEN $2::date - c.due_date <= 60 THEN 'days31to60' WHEN $2::date - c.due_date <= 90 THEN 'days61to90' ELSE 'days91plus' END`;
const emptyTotals = (): Totals => ({ days1to30: 0, days31to60: 0, days61to90: 0, days91plus: 0, totalCents: 0 });

describe('FIN-10: Aged Debtors totals equal the ledger', () => {
  it('matches Σ (DR − CR) on 1200 (Levy) and 1210 (Sundry) for charges due before asAt, per bucket and in total', async () => {
    const r = await report(main.schemeId);
    const rows = await q<{ grp: 'Levy' | 'Sundry'; bucket: keyof Totals; cents: string }>(
      `SELECT CASE a.code WHEN '1200' THEN 'Levy' ELSE 'Sundry' END AS grp, ${bucketSql} AS bucket, SUM(l.debit_cents - l.credit_cents) AS cents
         FROM strata.ledger_lines l
         JOIN strata.gl_accounts a ON a.id = l.account_id
         JOIN strata.charges c ON c.id = l.charge_id
        WHERE l.scheme_id = $1 AND a.code IN ('1200', '1210') AND c.due_date < $2::date
        GROUP BY 1, 2`,
      [main.schemeId, today],
    );
    const ledger = { Levy: emptyTotals(), Sundry: emptyTotals() };
    for (const x of rows) {
      ledger[x.grp][x.bucket] += Number(x.cents);
      ledger[x.grp].totalCents += Number(x.cents);
    }
    expect(r.levyTotal).toEqual(ledger.Levy);
    expect(r.sundryTotal).toEqual(ledger.Sundry);
    expect(r.grandTotal.totalCents).toBe(ledger.Levy.totalCents + ledger.Sundry.totalCents);
    // The data really spans the groups and several buckets, including the penalty in Levy and the part payment.
    expect(ledger.Levy.days91plus).toBeGreaterThan(0);
    // The penalty (due 70 days before today) is always 61-90 days old. The levy runs have fixed due dates, so which
    // bucket they fall in depends on the day the test runs (2026-10-01 is 61 days old on 2026-12-01): check the
    // penalty on its own rather than the whole bucket.
    const penaltyRows = await q<{ bucket: keyof Totals; cents: string }>(
      `SELECT ${bucketSql} AS bucket, SUM(l.debit_cents - l.credit_cents) AS cents
         FROM strata.ledger_lines l JOIN strata.gl_accounts a ON a.id = l.account_id JOIN strata.charges c ON c.id = l.charge_id
        WHERE l.scheme_id = $1 AND a.code = '1200' AND c.type = 'penalty' AND c.due_date < $2::date GROUP BY 1`,
      [main.schemeId, today],
    );
    expect(penaltyRows.map((x) => [x.bucket, Number(x.cents)])).toEqual([['days61to90', 4_321]]);
    expect(ledger.Levy.days61to90).toBeGreaterThanOrEqual(4_321);
    expect(ledger.Sundry.days1to30).toBe(12_345);
    expect(ledger.Sundry.totalCents).toBe(12_345); // the future-dated sundry charge is not overdue

    // Every row adds up, and lots come in natural order: 2, 3, 10 (a text sort gives 10, 2, 3).
    for (const row of [...r.levyRows, ...r.sundryRows]) expect(row.days1to30 + row.days31to60 + row.days61to90 + row.days91plus).toBe(row.totalCents);
    expect(r.levyRows.map((x: { lotNumber: string }) => x.lotNumber)).toEqual(['2', '3', '10']);
    expect(r.levyRows[0]).toMatchObject({ buildingName: 'Tower A', floorLabel: 'L2', location: 'Tower A/L2/2', unitLabel: 'Unit 2', ownerName: 'Owner 2' });
  });
});

describe('FT-ST-31: Aged Debtors PDF', () => {
  it('has the observed columns, groups with totals, grand total, note, header and footer', async () => {
    const res = await mgr('GET', `/strata/reports/aged-debtors?schemeId=${main.schemeId}&asAt=${today}&format=pdf`);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    const text = res.body.replace(/\\([()\\])/g, '$1');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    const r = await report(main.schemeId);
    expect(text).toContain('Building/Floor/Lot No. | Unit | Name | Type | Debtor Level | 1 to 30 days | 31 to 60 days | 61 to 90 days | 91+ days (From Due Date) | Total');
    expect(text).toContain(`Report Towers ${r.registrationNo}`);
    expect(text).toContain('1 Harbour St, Brisbane, QLD, 4000');
    expect(text).toContain('AGED DEBTORS');
    expect(text).toContain(`as at ${today} (Excludes Unpresented Transactions)`);
    expect(text).toContain('(Levy) Tj');
    expect(text).toContain('(Sundry) Tj');
    const money = (c: number) => `$${(c / 100).toFixed(2)}`;
    expect(text).toContain(`Levy Total | ${money(r.levyTotal.days1to30)} | ${money(r.levyTotal.days31to60)} | ${money(r.levyTotal.days61to90)} | ${money(r.levyTotal.days91plus)} | ${money(r.levyTotal.totalCents)}`);
    expect(text).toContain(`Sundry Total | ${money(12_345)} | ${money(0)} | ${money(0)} | ${money(0)} | ${money(12_345)}`);
    expect(text).toContain(`Grand Total | `);
    expect(text).toContain(`${money(r.grandTotal.totalCents)} (AUD)`);
    expect(text).toContain('This report is gross of GST');
    expect(text).toContain('Tower A/L2/2 | Unit 2 | Owner 2 | Levy | L0 |');
    expect(text).toMatch(new RegExp(`Aged Debtors - Report Towers ${r.registrationNo} - Printed \\d{4}-\\d{2}-\\d{2} - Page 1 of 1`));
  });

  it('reads excludeUnpresented=false as false and refuses other values', async () => {
    expect((await report(main.schemeId, '&excludeUnpresented=false')).excludeUnpresented).toBe(false);
    expect((await report(main.schemeId, '&excludeUnpresented=true')).excludeUnpresented).toBe(true);
    const pdf = (await mgr('GET', `/strata/reports/aged-debtors?schemeId=${main.schemeId}&asAt=${today}&format=pdf&excludeUnpresented=false`)).body;
    expect(pdf).not.toContain('Excludes Unpresented');
    expect((await mgr('GET', `/strata/reports/aged-debtors?schemeId=${main.schemeId}&excludeUnpresented=no`)).statusCode).toBe(422);
  });
});

describe('FT-ST-33: dashboard KPIs equal the reference SQL', () => {
  async function reference(schemeIds: string[]) {
    const open = `FROM strata.charges c WHERE c.scheme_id = ANY($1::uuid[]) AND c.outstanding_cents > 0 AND c.status NOT IN ('paid', 'written_off', 'void') AND c.due_date < $2::date`;
    const buckets = await q<{ bucket: string; cents: string }>(`SELECT ${bucketSql} AS bucket, SUM(c.outstanding_cents) AS cents ${open} GROUP BY 1`, [schemeIds, today]);
    const b = { days1to30: 0, days31to60: 0, days61to90: 0, days91plus: 0 } as Record<string, number>;
    for (const x of buckets) b[x.bucket] = Number(x.cents);
    const lots = Number((await q<{ n: string }>('SELECT count(*) AS n FROM strata.lots WHERE scheme_id = ANY($1::uuid[]) AND deleted_at IS NULL', [schemeIds]))[0]!.n);
    const overdueLots = Number((await q<{ n: string }>(`SELECT count(DISTINCT c.lot_id) AS n ${open} AND c.lot_id IS NOT NULL`, [schemeIds, today]))[0]!.n);
    const cash = await q<{ fund: string | null; cents: string }>(
      `SELECT f.type AS fund, SUM(l.debit_cents - l.credit_cents) AS cents FROM strata.ledger_lines l JOIN strata.gl_accounts a ON a.id = l.account_id LEFT JOIN strata.funds f ON f.id = l.fund_id WHERE a.code = '1000' AND l.scheme_id = ANY($1::uuid[]) GROUP BY f.type`,
      [schemeIds],
    );
    const inv = (await q<{ n: string; cents: string | null }>("SELECT count(*) AS n, SUM(amount_cents) AS cents FROM strata.supplier_invoices WHERE status = 'pending_approval' AND scheme_id = ANY($1::uuid[])", [schemeIds]))[0]!;
    const bank = Number((await q<{ n: string }>("SELECT count(*) AS n FROM strata.bank_transactions t JOIN strata.bank_accounts b ON b.id = t.bank_account_id WHERE t.status IN ('unmatched', 'suggested') AND b.scheme_id = ANY($1::uuid[])", [schemeIds]))[0]!.n);
    // FE-06: distinct current owners of the schemes' live lots, and the number of schemes.
    const owners = Number(
      (
        await q<{ n: string }>(
          'SELECT count(DISTINCT o.contact_id) AS n FROM strata.ownerships o JOIN strata.lots l ON l.id = o.lot_id WHERE l.scheme_id = ANY($1::uuid[]) AND l.deleted_at IS NULL AND o.valid_from <= $2::date AND (o.valid_to IS NULL OR o.valid_to >= $2::date)',
          [schemeIds, today],
        )
      )[0]!.n,
    );
    const schemeCount = Number((await q<{ n: string }>('SELECT count(*) AS n FROM strata.schemes WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL', [schemeIds]))[0]!.n);
    const total = Object.values(b).reduce((s, x) => s + x, 0);
    const fund = (f: string | null) => cash.filter((x) => x.fund === f).reduce((s, x) => s + Number(x.cents), 0);
    return {
      arrearsTotalCents: total,
      arrearsBuckets: b,
      paidInFullPct: lots ? Number((((lots - overdueLots) / lots) * 100).toFixed(1)) : 100,
      paidLots: lots - overdueLots,
      totalLots: lots,
      trustCashCents: cash.reduce((s, x) => s + Number(x.cents), 0),
      trustCashByFund: { admin: fund('admin'), capitalWorks: fund('capital_works'), unassigned: fund(null) },
      pendingInvoicesCount: Number(inv.n),
      pendingInvoicesCents: Number(inv.cents ?? 0),
      unreconciledBankCount: bank,
      totalOwners: owners,
      totalSchemes: schemeCount,
    };
  }

  it('for one scheme', async () => {
    const res = await mgr('GET', `/strata/dashboard?schemeId=${main.schemeId}&asAt=${today}`);
    expect(res.statusCode).toBe(200);
    const expected = await reference([main.schemeId]);
    expect(res.json().kpis).toEqual(expected);
    expect(expected.trustCashCents).toBe(30_000); // the receipt
    expect(expected.pendingInvoicesCount).toBe(1);
    expect(expected.unreconciledBankCount).toBe(2);
    expect(expected.totalLots).toBe(3);
  });

  it('across every scheme of the tenant, with schemes ranked by arrears', async () => {
    const res = await mgr('GET', `/strata/dashboard?asAt=${today}`);
    expect(res.json().kpis).toEqual(await reference([main.schemeId, other.schemeId]));
    const top = res.json().topSchemesByArrears as Array<{ schemeId: string; arrearsCents: number }>;
    expect(top.map((s) => s.schemeId).sort()).toEqual([main.schemeId, other.schemeId].sort());
    expect(top[0]!.arrearsCents).toBeGreaterThanOrEqual(top[1]!.arrearsCents);
    const perScheme = async (id: string) => (await reference([id])).arrearsTotalCents;
    for (const s of top) expect(s.arrearsCents).toBe(await perScheme(s.schemeId));
    expect(top[0]!.arrearsCents + top[1]!.arrearsCents).toBe(res.json().kpis.arrearsTotalCents);
  });
});

describe('scheme scope and tenant isolation', () => {
  it('limits both reports to the schemes the caller can reach', async () => {
    const scoped = await h.identity([{ role: 'strata_manager', scopeType: 'scheme', scopeId: other.schemeId }]);
    expect((await h.call('GET', `/strata/reports/aged-debtors?schemeId=${main.schemeId}`, { token: scoped.token })).statusCode).toBe(404);
    expect((await h.call('GET', `/strata/reports/aged-debtors?schemeId=${other.schemeId}`, { token: scoped.token })).statusCode).toBe(200);
    expect((await h.call('GET', `/strata/dashboard?schemeId=${main.schemeId}`, { token: scoped.token })).statusCode).toBe(404);
    const dash = (await h.call('GET', `/strata/dashboard?asAt=${today}`, { token: scoped.token })).json();
    expect(dash.kpis).toEqual(await (async () => (await mgr('GET', `/strata/dashboard?schemeId=${other.schemeId}&asAt=${today}`)).json().kpis)());
    expect(dash.topSchemesByArrears.map((s: { schemeId: string }) => s.schemeId)).toEqual([other.schemeId]);

    expect((await h.call('GET', `/strata/reports/aged-debtors?schemeId=${main.schemeId}`, { role: 'strata_manager', tenant: 1 })).statusCode).toBe(404);
    const otherTenant = (await h.call('GET', '/strata/dashboard', { role: 'strata_manager', tenant: 1 })).json();
    expect(otherTenant.kpis).toMatchObject({ totalLots: 0, arrearsTotalCents: 0, trustCashCents: 0 });
    expect(otherTenant.topSchemesByArrears).toEqual([]);
  });
});

describe('BACKEND_AUDIT M1: a sundry charge retried with the same Idempotency-Key is created once', () => {
  it('refuses a charge without a key and creates one charge for a retried key', async () => {
    const own = await seedScheme('M1 Idempotency', ['1']);
    const body = { schemeId: own.schemeId, lotId: own.lots['1'], description: 'M1 key replacement', amount: { amountCents: 4_500 }, dueDate: addDays(today, 14) };
    const post = (key?: string) => h.call('POST', '/strata/charges', { role: 'strata_manager', body, headers: key ? { 'idempotency-key': key } : undefined });
    expect((await post()).statusCode).toBe(400);
    const key = `chg-${randomUUID()}`;
    const first = await post(key);
    expect(first.statusCode).toBe(201);
    const retry = await post(key);
    expect(retry.statusCode).toBe(201);
    expect(retry.headers['idempotent-replayed']).toBe('true');
    const n = (await asTenant(h.db, h.tenants[0]!, "SELECT count(*)::int AS n FROM strata.charges WHERE lot_id = $1 AND description = 'M1 key replacement'", [own.lots['1']])).rows[0].n;
    expect(n).toBe(1);
  });
});