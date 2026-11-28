/**
 * BACKEND_AUDIT M8 (Strata reports RPT-ST-02..10, FR-ST-01/15/30, RR-01/07/10) against real Postgres and the ledger.
 * One scheme with an approved budget for the current fiscal year, a levy run, a part payment, an approved (unpaid,
 * overdue) supplier invoice and a bank reconciliation. Each report's figures are checked against the ledger (trial
 * balance, lot ledger) or the known inputs; every 2xx JSON response is also checked against OPENAPI.yaml.
 * Access: strata.report.run over the scheme; the committee runs its scheme's reports but not owner statements; other
 * schemes, other tenants and roles without the permission are refused.
 */
import { randomUUID } from 'node:crypto';
import { localDate } from '@vertex/domain-kit';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { TenantTransaction } from '../../src/core/database';
import { ChannelSenders } from '../../src/platform/notifications/channels';
import { FinanceService } from '../../src/strata/finance/finance.service';
import { fiscalYearOf } from '../../src/strata/invoices/invoices.service';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let schemeId: string;
let otherSchemeId: string;
const lots: Array<{ id: string; crn: string }> = [];
const today = localDate(new Date(), 'Australia/Brisbane');
const addDays = (d: string, days: number) => new Date(Date.parse(`${d}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const fy = fiscalYearOf(today, 7);
let bankAccountId: string;
let invoiceId: string;

type Method = 'GET' | 'POST' | 'PUT';
const call = (method: Method, url: string, role: string, body?: unknown) => h.call(method, url, { role, body, headers: method === 'POST' ? { 'idempotency-key': randomUUID() } : undefined });
const acc = (method: Method, url: string, body?: unknown) => call(method, url, 'strata_accountant', body);
const mgr = (method: Method, url: string, body?: unknown) => call(method, url, 'strata_manager', body);
const report = async (path: string, role = 'strata_accountant') => {
  const r = await h.call('GET', `/strata/reports/${path}`, { role });
  expect(r.statusCode, r.body).toBe(200);
  return r.json();
};
type Row = Record<string, string | number | null>;
const rowsOf = (r: { sections: Array<{ rows: Row[] }> }) => r.sections.flatMap((s) => s.rows);

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  vi.spyOn(h.app.get(ChannelSenders), 'email').mockResolvedValue({ providerId: 'mail_ok' });
  const s = (await h.call('POST', '/strata/schemes', { role: 'tenant_admin', body: { name: 'Report Heights', registrationNo: `SP ${Math.floor(10000 + Math.random() * 89999)}`, jurisdiction: 'AU-NSW', address: { line1: '1 Beach Rd', suburb: 'Manly', state: 'NSW', postcode: '2095' }, levyFrequency: 'quarterly', firstDueDate: addDays(today, 20) } })).json();
  schemeId = s.id;
  otherSchemeId = (await h.call('POST', '/strata/schemes', { role: 'tenant_admin', body: { name: 'Elsewhere', registrationNo: `SP ${Math.floor(10000 + Math.random() * 89999)}`, jurisdiction: 'AU-NSW', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' } })).json().id;
  for (const [i, ent] of [10, 30].entries()) {
    const lot = (await h.call('POST', `/strata/schemes/${schemeId}/lots`, { role: 'tenant_admin', body: { lotNumber: String(i + 1), unitLabel: `Unit ${i + 1}`, entitlement: ent } })).json();
    lots.push({ id: lot.id, crn: lot.crn });
    const c = (await h.call('POST', '/contacts', { role: 'tenant_admin', body: { kind: 'person', firstName: `Owner${i + 1}`, lastName: 'Report', email: `owner${i + 1}-${randomUUID().slice(0, 6)}@example.test`, ...(i === 0 ? { postalAddress: { line1: '9 Post St', suburb: 'Sydney', state: 'NSW', postcode: '2000' } } : {}) } })).json();
    expect((await h.call('POST', `/strata/lots/${lot.id}/ownerships`, { role: 'tenant_admin', body: { contactId: c.id, validFrom: '2020-01-01' } })).statusCode).toBe(201);
  }
  // Approved budget for the current fiscal year → schedule → the first instalments are issued.
  const budget = (await mgr('POST', `/strata/schemes/${schemeId}/budgets`, { fiscalYear: fy.year, lines: [{ fund: 'admin', accountCode: '5100', amountCents: 400_000 }, { fund: 'admin', accountCode: '5200', amountCents: 200_000 }, { fund: 'capital_works', accountCode: '5200', amountCents: 400_000 }] })).json();
  expect((await mgr('POST', `/strata/budgets/${budget.id}/propose`)).statusCode).toBe(200);
  expect((await mgr('POST', `/strata/budgets/${budget.id}/approve`)).statusCode).toBe(200);
  const runs = await h.app.get(TenantTransaction).run(() => h.app.get(FinanceService).runDueLevies(), { tenantId: h.tenants[0] });
  expect(runs.length).toBeGreaterThanOrEqual(1);
  // A part payment on lot 1.
  expect((await acc('POST', '/strata/payments', { schemeId, lotId: lots[0]!.id, amount: { amountCents: 10_000 } })).statusCode).toBe(201);
  // An approved, unpaid supplier invoice, due 40 days ago (repairs, admin fund).
  const sup = (await h.call('POST', '/suppliers', { role: 'fm_manager', body: { name: 'Ace Repairs', trades: ['plumbing'] } })).json().id;
  await asTenant(h.db, h.tenants[0]!, "UPDATE common.suppliers SET compliance_status = 'compliant' WHERE id = $1", [sup]);
  const admin = (await mgr('GET', `/strata/schemes/${schemeId}/funds`)).json().data.find((f: { type: string }) => f.type === 'admin').id;
  const repairs = (await acc('GET', `/strata/schemes/${schemeId}/gl-accounts`)).json().data.find((a: { code: string }) => a.code === '5200').id;
  invoiceId = (await acc('POST', `/strata/schemes/${schemeId}/invoices`, { supplierId: sup, invoiceNo: 'RPT-1', invoiceDate: addDays(today, -45), dueDate: addDays(today, -40), amountCents: 55_000, gstCents: 5_000 })).json().id;
  expect((await acc('POST', `/strata/invoices/${invoiceId}/code`, { fundId: admin, accountId: repairs })).statusCode).toBe(201);
  const approvalId = (await acc('POST', `/strata/invoices/${invoiceId}/submit`)).json().approvalId;
  expect((await h.call('POST', `/approvals/${approvalId}/decision`, { role: 'strata_manager', body: { decision: 'approve' } })).statusCode).toBe(200);
  bankAccountId = (await acc('GET', `/strata/schemes/${schemeId}/bank-accounts`)).json().data[0].id;
});
afterAll(async () => {
  vi.restoreAllMocks();
  await h?.close();
});

describe('BACKEND_AUDIT M8: ledger reports reconcile to the ledger', () => {
  it('trial balance equals the ledger trial balance and balances (RPT-ST-04)', async () => {
    const r = await report(`trial-balance?schemeId=${schemeId}`);
    expect(r).toMatchObject({ key: 'trial-balance', schemeName: 'Report Heights', address: '1 Beach Rd, Manly, NSW, 2095', currency: 'AUD', parameters: { asAt: today } });
    const tb = (await acc('GET', `/strata/schemes/${schemeId}/trial-balance?asAt=${today}`)).json();
    const byCode = Object.fromEntries(rowsOf(r).map((x) => [x.code, x]));
    for (const a of tb.accounts as Array<{ code: string; debitCents: number; creditCents: number }>) expect(byCode[a.code]).toMatchObject({ debit: a.debitCents, credit: a.creditCents });
    expect(r.total).toMatchObject({ debit: tb.totalDebitCents, credit: tb.totalCreditCents });
    expect(r.total.debit).toBe(r.total.credit);
    expect(r.notes[0]).toBe('Total debits equal total credits.');
  });

  it('income and expenditure: levy income, the approved invoice and the budget, per fund (RPT-ST-05)', async () => {
    const r = await report(`income-expenditure?schemeId=${schemeId}`);
    expect(r.parameters).toMatchObject({ fiscalYear: fy.year, from: fy.start, to: fy.end, budgetApproved: true });
    const admin = r.sections.find((s: { title: string }) => s.title === 'Administrative fund');
    const capital = r.sections.find((s: { title: string }) => s.title === 'Capital works fund');
    expect(admin.rows.find((x: Row) => x.code === '5200')).toMatchObject({ type: 'Expense', actual: 50_000, budget: 200_000, variance: 150_000 }); // net of GST
    expect(admin.rows.find((x: Row) => x.code === '5100')).toMatchObject({ actual: 0, budget: 400_000 });
    expect(capital.rows.find((x: Row) => x.code === '5200')).toMatchObject({ actual: 0, budget: 400_000 });
    // levy income equals the levy charges issued, and the CR on 4000 in the trial balance
    const levied = Number((await asTenant(h.db, h.tenants[0]!, "SELECT sum(amount_cents)::bigint AS s FROM strata.charges WHERE scheme_id = $1 AND type = 'levy'", [schemeId])).rows[0].s);
    const income = rowsOf(r).filter((x) => x.type === 'Income').reduce((s, x) => s + Number(x.actual), 0);
    expect(levied).toBeGreaterThan(0);
    expect(income).toBe(levied);
    const tb4000 = rowsOf(await report(`trial-balance?schemeId=${schemeId}`)).find((x) => x.code === '4000')!;
    expect(income).toBe(Number(tb4000.credit) - Number(tb4000.debit));
    expect(r.total.actual).toBe(income - 50_000); // surplus = income − expenses
    expect(r.total.budget).toBe(-1_000_000);
  });

  it('balance sheet: net assets equal owners’ funds, and assets match the trial balance (RPT-ST-06)', async () => {
    const r = await report(`balance-sheet?schemeId=${schemeId}`);
    const [assets, liabilities, equity] = r.sections;
    expect(r.notes[0]).toBe("Net assets equal owners' funds.");
    expect(r.total.total).toBe(assets.total.total - liabilities.total.total);
    expect(r.total.total).toBe(equity.total.total);
    const tb = rowsOf(await report(`trial-balance?schemeId=${schemeId}`));
    const tbAssets = tb.filter((x) => x.type === 'asset').reduce((s, x) => s + Number(x.debit) - Number(x.credit), 0);
    expect(assets.total.total).toBe(tbAssets);
    // the creditor: 2000 payable holds the invoice gross of GST
    expect(liabilities.rows.find((x: Row) => x.code === '2000')).toMatchObject({ total: 55_000 });
    // receipts carry no fund: the trust cash is in the Unassigned column, and the notes say so
    expect(assets.rows.find((x: Row) => x.code === '1000')).toMatchObject({ unassigned: 10_000, total: 10_000 });
    expect(r.notes[1]).toContain('Unassigned');
  });

  it('budget vs actual: budget, actual, remaining and used % per line; open works orders in a note (RPT-ST-07)', async () => {
    const r = await report(`budget-vs-actual?schemeId=${schemeId}&fiscalYear=${fy.year}`);
    const admin = r.sections.find((s: { title: string }) => s.title === 'Administrative fund');
    expect(admin.rows.find((x: Row) => x.code === '5200')).toMatchObject({ budget: 200_000, actual: 50_000, remaining: 150_000, usedPct: 25 });
    expect(admin.total).toMatchObject({ account: 'Expenditure total', budget: 600_000, actual: 50_000, remaining: 550_000 });
    expect(r.notes[1]).toMatch(/^Committed: 0 open works order\(s\)/);
    // another year has no approved budget
    const other = await report(`budget-vs-actual?schemeId=${schemeId}&fiscalYear=${fy.year + 5}`);
    expect(other.parameters.budgetApproved).toBe(false);
    expect(other.notes).toContain('No approved budget for this fiscal year: budget figures are 0.');
  });
});

describe('BACKEND_AUDIT M8: register reports', () => {
  it('levy register: every levy charge, paid from allocations, outstanding (RPT-ST-02)', async () => {
    const r = await report(`levy-register?schemeId=${schemeId}`);
    expect(r.parameters).toMatchObject({ from: fy.start, to: fy.end });
    const rows = rowsOf(r);
    const charges = (await asTenant(h.db, h.tenants[0]!, "SELECT count(*)::int AS n, sum(amount_cents)::bigint AS a, sum(outstanding_cents)::bigint AS o FROM strata.charges WHERE scheme_id = $1 AND type = 'levy'", [schemeId])).rows[0];
    expect(rows).toHaveLength(charges.n);
    expect(r.total).toMatchObject({ amount: Number(charges.a), outstanding: Number(charges.o), paid: 10_000 });
    expect(rows[0]).toMatchObject({ lot: '1', unit: 'Unit 1', owner: 'Owner1 Report', instalment: 1 });
    expect(['Administrative fund', 'Capital works fund']).toContain(rows[0]!.fund);
    // a period with nothing due
    expect(rowsOf(await report(`levy-register?schemeId=${schemeId}&from=2001-01-01&to=2001-12-31`))).toEqual([]);
  });

  it('owner statement: the lot ledger with opening and closing balance and the payment reference (RPT-ST-03)', async () => {
    const r = await report(`owner-statement?lotId=${lots[0]!.id}`);
    const ledger = (await acc('GET', `/strata/lots/${lots[0]!.id}/ledger`)).json();
    expect(r.parameters).toMatchObject({ lot: '1', owner: 'Owner1 Report', paymentReference: lots[0]!.crn });
    expect(rowsOf(r)).toHaveLength(ledger.lines.length + 1);
    expect(r.sections[0].total).toMatchObject({ description: 'Closing balance', balance: ledger.closingBalance.amountCents });
    expect(r.notes[0]).toContain(lots[0]!.crn);
  });

  it('creditors aged: the approved unpaid invoice in its bucket (RPT-ST-09)', async () => {
    const r = await report(`creditors-aged?schemeId=${schemeId}`);
    expect(r.sections).toHaveLength(1);
    expect(r.sections[0]).toMatchObject({ title: 'Ace Repairs', rows: [{ invoiceNo: 'RPT-1', status: 'approved', current: 0, d31to60: 55_000, total: 55_000 }] });
    expect(r.total).toMatchObject({ invoiceNo: 'Grand total', total: 55_000 });
    // as at a date before the invoice: nothing owed yet
    expect((await report(`creditors-aged?schemeId=${schemeId}&asAt=${addDays(today, -50)}`)).sections).toEqual([]);
  });

  it('strata roll: lots, entitlements, owners and their address for service (RPT-ST-10)', async () => {
    const r = await report(`strata-roll?schemeId=${schemeId}`);
    const rows = rowsOf(r);
    expect(rows.map((x) => x.lot)).toEqual(['1', '2']);
    expect(rows[0]).toMatchObject({ unit: 'Unit 1', entitlement: 10, lotType: 'residential', addressForService: '9 Post St, Sydney, NSW, 2000' });
    expect(String(rows[0]!.owners)).toMatch(/^Owner1 Report \(100%, owner-occupier, since 2020-01-01\)$/);
    expect(String(rows[1]!.addressForService)).toMatch(/@example\.test$/); // no postal address: the email
    expect(r.total).toMatchObject({ lot: '2 lots', entitlement: 40 });
  });

  it('bank reconciliation: 404 until one is built, then the stored figures and open lines (RPT-ST-08)', async () => {
    const month = today.slice(0, 7);
    expect((await h.call('GET', `/strata/reports/bank-reconciliation?bankAccountId=${bankAccountId}&period=${month}`, { role: 'strata_accountant' })).statusCode).toBe(404);
    expect((await acc('POST', `/strata/bank-accounts/${bankAccountId}/reconciliations`, { period: month })).statusCode).toBeLessThan(300);
    const r = await report(`bank-reconciliation?bankAccountId=${bankAccountId}&period=${month}`);
    expect(r.parameters).toMatchObject({ period: month });
    expect(r.sections.map((s: { title: string }) => s.title)).toEqual(['Summary', 'Bank lines not yet matched']);
    expect(r.sections[0].rows[0]).toMatchObject({ item: 'Statement closing balance' });
    expect(r.sections[0].rows[2]).toMatchObject({ amount: 10_000 }); // the receipt, not yet on the bank
    // the report reads; it never builds or changes a reconciliation
    const before = (await asTenant(h.db, h.tenants[0]!, 'SELECT count(*)::int AS n FROM strata.reconciliations WHERE bank_account_id = $1', [bankAccountId])).rows[0].n;
    await report(`bank-reconciliation?bankAccountId=${bankAccountId}&period=${month}`);
    expect((await asTenant(h.db, h.tenants[0]!, 'SELECT count(*)::int AS n FROM strata.reconciliations WHERE bank_account_id = $1', [bankAccountId])).rows[0].n).toBe(before);
  });
});

describe('BACKEND_AUDIT M8: formats, validation and access', () => {
  it('every report renders as CSV and PDF (RR-01)', async () => {
    const month = today.slice(0, 7);
    for (const path of [`levy-register?schemeId=${schemeId}`, `owner-statement?lotId=${lots[0]!.id}`, `trial-balance?schemeId=${schemeId}`, `income-expenditure?schemeId=${schemeId}`, `balance-sheet?schemeId=${schemeId}`, `budget-vs-actual?schemeId=${schemeId}`, `bank-reconciliation?bankAccountId=${bankAccountId}&period=${month}`, `creditors-aged?schemeId=${schemeId}`, `strata-roll?schemeId=${schemeId}`]) {
      const csv = await h.call('GET', `/strata/reports/${path}&format=csv`, { role: 'strata_accountant' });
      expect(csv.statusCode, path).toBe(200);
      expect(csv.headers['content-type']).toContain('text/csv');
      expect(csv.headers['content-disposition']).toMatch(/attachment; filename="[a-z-]+-report-heights-\d{4}-\d{2}-\d{2}\.csv"/);
      expect(csv.body.split('\n')[0]).toMatch(/^row_type,section,/);
      const pdf = await h.call('GET', `/strata/reports/${path}&format=pdf`, { role: 'strata_accountant' });
      expect(pdf.statusCode, path).toBe(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      expect(pdf.rawPayload.subarray(0, 8).toString()).toBe('%PDF-1.4');
    }
  });

  it('validates parameters', async () => {
    for (const path of [`levy-register?schemeId=${schemeId}&from=2026-02-01&to=2026-01-01`, `trial-balance?schemeId=${schemeId}&asAt=28/11/2026`, `bank-reconciliation?bankAccountId=${bankAccountId}&period=2026-11-01`, `income-expenditure?schemeId=${schemeId}&fiscalYear=1999`, 'strata-roll', `strata-roll?schemeId=${schemeId}&extra=1`]) {
      expect((await h.call('GET', `/strata/reports/${path}`, { role: 'strata_accountant' })).statusCode, path).toBe(422);
    }
  });

  it('the committee runs its scheme’s reports but not owner statements; others are refused', async () => {
    const committee = await h.identity([{ role: 'committee_member', scopeType: 'scheme', scopeId: schemeId }]);
    const as = (path: string, token = committee.token) => h.call('GET', `/strata/reports/${path}`, { token });
    for (const path of [`trial-balance?schemeId=${schemeId}`, `income-expenditure?schemeId=${schemeId}`, `balance-sheet?schemeId=${schemeId}`, `budget-vs-actual?schemeId=${schemeId}`, `levy-register?schemeId=${schemeId}`, `strata-roll?schemeId=${schemeId}`]) {
      expect((await as(path)).statusCode, path).toBe(200);
    }
    expect((await as(`owner-statement?lotId=${lots[0]!.id}`)).statusCode).toBe(404); // one owner's full ledger
    expect((await as(`trial-balance?schemeId=${otherSchemeId}`)).statusCode).toBe(404); // another scheme
    // a scheme-scoped manager reaches only their scheme, owner statements included
    const scoped = await h.identity([{ role: 'strata_manager', scopeType: 'scheme', scopeId: schemeId }]);
    expect((await as(`owner-statement?lotId=${lots[0]!.id}`, scoped.token)).statusCode).toBe(200);
    expect((await as(`strata-roll?schemeId=${otherSchemeId}`, scoped.token)).statusCode).toBe(404);
    // roles without strata.report.run
    for (const role of ['owner', 'occupier', 'fm_manager', 'contractor']) {
      expect((await h.call('GET', `/strata/reports/trial-balance?schemeId=${schemeId}`, { role })).statusCode, role).toBe(403);
    }
  });

  it('tenant isolation: A → A allowed, A → B and B → A 404', async () => {
    const month = today.slice(0, 7);
    const b = (await h.call('POST', '/strata/schemes', { role: 'tenant_admin', tenant: 1, body: { name: 'Tenant B', registrationNo: 'SP 1', jurisdiction: 'AU-NSW', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' } })).json().id;
    for (const path of [`trial-balance?schemeId=${schemeId}`, `strata-roll?schemeId=${schemeId}`, `owner-statement?lotId=${lots[0]!.id}`, `bank-reconciliation?bankAccountId=${bankAccountId}&period=${month}`, `creditors-aged?schemeId=${schemeId}`]) {
      expect((await h.call('GET', `/strata/reports/${path}`, { role: 'strata_accountant', tenant: 1 })).statusCode, path).toBe(404);
    }
    expect((await h.call('GET', `/strata/reports/trial-balance?schemeId=${b}`, { role: 'strata_accountant' })).statusCode).toBe(404);
    expect((await h.call('GET', `/strata/reports/trial-balance?schemeId=${b}`, { role: 'strata_accountant', tenant: 1 })).statusCode).toBe(200);
  });
});
