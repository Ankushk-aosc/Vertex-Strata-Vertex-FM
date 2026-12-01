/**
 * VX-023 / VX-024 acceptance (docs/03-strata/LEVY_ENGINE.md, TRUST_ACCOUNTING.md):
 *  BR-ST-02 only an approved budget generates a schedule · FIN-01 schedule sums equal the budget ·
 *  FT-ST-05 one notice per lot (email + pay link), a re-run creates nothing · levy posts DR 1200 / CR 4000, TB balances ·
 *  FT-ST-08 a $50 overpayment becomes credit and auto-applies to the next levy · INT-T-06 duplicate webhook → one payment ·
 *  SEC-18 a pay link for lot A cannot pay lot B · FT-ST-10 statement auto-match (CRN / fee / suggestion / unmatched) ·
 *  FT-ST-11 a reconciliation locks only at difference 0, then the period rejects postings.
 *  FIX-09 a bank credit for a receipt already booked matches that receipt (no second receipt); a line needs a unique
 *  Transaction Id (422, not 500).
 * Email is spied (no mail leaves the test); the payments provider is stubbed.
 */
import { createHmac, randomUUID } from 'node:crypto';
import { localDate } from '@vertex/domain-kit';
import { type MockInstance, afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { TenantTransaction } from '../../src/core/database';
import { ChannelSenders } from '../../src/platform/notifications/channels';
import { PaymentsProvider } from '../../src/strata/finance/finance.controller';
import { FinanceService } from '../../src/strata/finance/finance.service';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let scheme: { id: string; registrationNo: string };
const lots: Array<{ id: string; crn: string; number: number }> = [];
const today = localDate(new Date(), 'Australia/Brisbane');
const addDays = (d: string, days: number) => new Date(Date.parse(`${d}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const firstDue = addDays(today, 20); // inside the 30-day lead → the daily job issues it
let budgetId: string;
let email: MockInstance<ChannelSenders['email']>;

type Method = 'GET' | 'POST' | 'PUT';
const acc = (method: Method, url: string, body?: unknown, role = 'strata_accountant') => h.call(method, url, { role, body, headers: method === 'POST' ? { 'idempotency-key': randomUUID() } : undefined });
const mgr = (method: Method, url: string, body?: unknown) => acc(method, url, body, 'strata_manager');

async function lotLedger(lotId: string) {
  return (await acc('GET', `/strata/lots/${lotId}/ledger`)).json();
}

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  email = vi.spyOn(h.app.get(ChannelSenders), 'email').mockResolvedValue({ providerId: 'mail_ok' });
  vi.spyOn(h.app.get(PaymentsProvider), 'createCheckout').mockImplementation(async (input) => ({ id: 'cs_test', url: `http://mock/payments/checkout/cs_test?amount=${input.amountCents}` }));
  const s = (await h.call('POST', '/strata/schemes', { role: 'tenant_admin', body: { name: 'Harbour View', registrationNo: 'CTS 50123', jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: firstDue } })).json();
  scheme = { id: s.id, registrationNo: 'CTS 50123' };
  for (const [i, ent] of [10, 20, 30, 40].entries()) {
    const lot = (await h.call('POST', `/strata/schemes/${scheme.id}/lots`, { role: 'tenant_admin', body: { lotNumber: String(i + 1), entitlement: ent } })).json();
    lots.push({ id: lot.id, crn: lot.crn, number: i + 1 });
    const c = (await h.call('POST', '/contacts', { role: 'tenant_admin', body: { kind: 'person', firstName: `Owner${i + 1}`, lastName: 'Test', email: `owner${i + 1}@example.test` } })).json();
    await h.call('POST', `/strata/lots/${lot.id}/ownerships`, { role: 'tenant_admin', body: { contactId: c.id, validFrom: '2020-01-01' } });
  }
});
afterAll(async () => {
  vi.restoreAllMocks();
  await h?.close();
});

describe('budgets and levies (VX-023)', () => {
  it('BR-ST-02: only an approved budget generates a schedule; the preview sums to the budget (FIN-01)', async () => {
    const b = await mgr('POST', `/strata/schemes/${scheme.id}/budgets`, {
      fiscalYear: 2027,
      lines: [
        { fund: 'admin', accountCode: '5100', amountCents: 2_000_000, note: 'Insurance' },
        { fund: 'admin', accountCode: '5300', amountCents: 400_001 },
        { fund: 'capital_works', accountCode: '5200', amountCents: 1_000_000 },
      ],
    });
    expect(b.statusCode).toBe(201);
    budgetId = b.json().id;
    expect(b.json()).toMatchObject({ status: 'draft', totals: { admin: { amountCents: 2_400_001 }, capital_works: { amountCents: 1_000_000 } } });
    const preview = (await mgr('GET', `/strata/budgets/${budgetId}/levy-preview`)).json();
    for (const f of preview.funds) expect(f.items.reduce((s: number, i: { amountCents: number }) => s + i.amountCents, 0)).toBe(f.total.amountCents);
    expect(preview.funds[0].items).toHaveLength(16); // 4 lots × 4 quarterly instalments
    expect((await mgr('POST', `/strata/budgets/${budgetId}/approve`)).statusCode).toBe(409); // still a draft
    expect((await mgr('POST', `/strata/schemes/${scheme.id}/levy-runs`, { periodDueDate: firstDue })).statusCode).toBe(422); // nothing scheduled yet
    expect((await mgr('POST', `/strata/budgets/${budgetId}/propose`)).json().status).toBe('proposed');
    expect((await mgr('PUT', `/strata/budgets/${budgetId}/lines`, { lines: [] })).statusCode).toBe(409);
    expect((await acc('POST', `/strata/budgets/${budgetId}/approve`)).statusCode).toBe(403); // accountants do not approve budgets
    const approved = await mgr('POST', `/strata/budgets/${budgetId}/approve`);
    expect(approved.statusCode).toBe(200);
    expect(approved.json()).toMatchObject({ budget: { status: 'approved' }, items: 32 });
    const schedules = (await acc('GET', `/strata/schemes/${scheme.id}/levy-schedules`)).json().data;
    expect(schedules[0].instalments[0]).toMatchObject({ dueDate: firstDue });
  });

  it('FT-ST-05: when the issue date arrives each lot gets exactly one notice, and a re-run creates nothing', async () => {
    const finance = h.app.get(FinanceService);
    const tenantTx = h.app.get(TenantTransaction);
    const runs = await tenantTx.run(() => finance.runDueLevies(), { tenantId: h.tenants[0] });
    expect(runs).toHaveLength(1);
    const run = (await acc('GET', `/strata/levy-runs/${runs[0]}`)).json();
    expect(run).toMatchObject({ periodDueDate: firstDue, status: 'completed', stats: { charges: 8, lots: 4, notices: 4, ownersNotified: 4 } });
    expect(run.notices.map((n: { lotNumber: string }) => n.lotNumber)).toEqual(['1', '2', '3', '4']);
    expect(run.notices[0].payLinkUrl).toMatch(/^http:\/\/localhost:5173\/pay\/[\w-]+\.[\w-]+$/);
    expect(email).toHaveBeenCalledTimes(4);
    expect(email.mock.calls[0]![0]).toMatchObject({ to: 'owner1@example.test' });
    expect(String(email.mock.calls[0]![0].text)).toContain(run.notices[0].payLinkUrl);
    // a re-run (job or manual) creates nothing
    expect(await tenantTx.run(() => finance.runDueLevies(), { tenantId: h.tenants[0] })).toEqual([]);
    const manual = await acc('POST', `/strata/schemes/${scheme.id}/levy-runs`, { periodDueDate: firstDue }, 'strata_manager');
    expect(manual.statusCode).toBe(200);
    expect(manual.json().id).toBe(run.id);
    const charges = (await asTenant(h.db, h.tenants[0]!, "SELECT count(*)::int AS n FROM strata.charges WHERE scheme_id = $1 AND type = 'levy'", [scheme.id])).rows[0].n;
    expect(charges).toBe(8);
    expect(email).toHaveBeenCalledTimes(4);
  });

  it('levy charges post DR 1200 / CR 4000 and the trial balance stays balanced', async () => {
    const tb = (await acc('GET', `/strata/schemes/${scheme.id}/trial-balance`)).json();
    const row = (code: string) => tb.accounts.find((a: { code: string }) => a.code === code);
    const issued = (await asTenant(h.db, h.tenants[0]!, "SELECT sum(amount_cents)::int AS s FROM strata.charges WHERE scheme_id = $1 AND type = 'levy'", [scheme.id])).rows[0].s;
    expect(row('1200').debitCents).toBe(issued);
    expect(row('4000').creditCents).toBe(issued);
    expect(tb.balanced).toBe(true);
    expect(tb.totalDebitCents).toBe(tb.totalCreditCents);
  });
});

describe('payments (VX-024)', () => {
  it('FT-ST-08: a $50 overpayment becomes credit and auto-applies to the next levy', async () => {
    const lot = lots[0]!;
    const owing = (await lotLedger(lot.id)).closingBalance.amountCents as number;
    const p = await acc('POST', '/strata/payments', { schemeId: scheme.id, lotId: lot.id, amount: { amountCents: owing + 5_000 }, receivedAt: today });
    expect(p.statusCode).toBe(201);
    expect(p.json()).toMatchObject({ status: 'succeeded', credit: { amountCents: 5_000 } });
    expect((await lotLedger(lot.id)).closingBalance.amountCents).toBe(-5_000);
    const second = (await acc('GET', `/strata/schemes/${scheme.id}/levy-schedules`)).json().data[0].instalments.find((i: { instalment: number }) => i.instalment === 2).dueDate;
    expect((await mgr('POST', `/strata/schemes/${scheme.id}/levy-runs`, { periodDueDate: second })).json().stats.creditAppliedCents).toBe(5_000);
    const open = (await asTenant(h.db, h.tenants[0]!, "SELECT sum(amount_cents - outstanding_cents)::int AS paid FROM strata.charges WHERE lot_id = $1 AND due_date = $2", [lot.id, second])).rows[0].paid;
    expect(open).toBe(5_000);
  });

  it('INT-T-06: a duplicate payment webhook creates a single payment', async () => {
    const lot = lots[1]!;
    const event = { id: `evt_${randomUUID().slice(0, 8)}`, type: 'payment.succeeded', created: new Date().toISOString(), data: { paymentId: `pay_${randomUUID().slice(0, 8)}`, amountCents: 12_345, currency: 'AUD', reference: lot.crn, metadata: { tenantId: h.tenants[0], lotId: lot.id } } };
    const body = JSON.stringify(event);
    const send = () => {
      const ts = String(Math.floor(Date.now() / 1000));
      const sig = `v1=${createHmac('sha256', 'dev-only-mock-payments-secret').update(`${ts}.`).update(body).digest('hex')}`;
      return h.app.inject({ method: 'POST', url: '/api/v1/integrations/payments/mock/webhook', headers: { 'content-type': 'application/json', 'x-signature-timestamp': ts, 'x-signature': sig }, payload: body });
    };
    expect((await send()).statusCode).toBe(204);
    expect((await send()).statusCode).toBe(204);
    const rows = (await asTenant(h.db, h.tenants[0]!, 'SELECT method, status FROM strata.payments WHERE provider_ref = $1', [event.data.paymentId])).rows;
    expect(rows).toEqual([{ method: 'pay_link', status: 'succeeded' }]);
    const ev = (await asTenant(h.db, h.tenants[0]!, 'SELECT status FROM platform.integration_events WHERE provider_event_id = $1', [event.id])).rows;
    expect(ev).toEqual([{ status: 'processed' }]);
  });

  it('SEC-18: a pay link shows and pays only its own lot; a tampered token is refused', async () => {
    const run = (await asTenant(h.db, h.tenants[0]!, 'SELECT pay_link_url, lot_id FROM strata.levy_notices WHERE lot_id = $1 ORDER BY total_cents LIMIT 1', [lots[2]!.id])).rows[0];
    const token = String(run.pay_link_url).split('/pay/')[1]!;
    const view = await h.app.inject({ method: 'GET', url: `/api/v1/pay/${token}` });
    expect(view.statusCode).toBe(200);
    expect(view.json()).toMatchObject({ lotNumber: '3', crn: lots[2]!.crn });
    const otherLotCharge = (await asTenant(h.db, h.tenants[0]!, 'SELECT id FROM strata.charges WHERE lot_id = $1 AND outstanding_cents > 0 LIMIT 1', [lots[3]!.id])).rows[0].id;
    const steal = await h.app.inject({ method: 'POST', url: `/api/v1/pay/${token}/checkout`, payload: { chargeIds: [otherLotCharge] } });
    expect(steal.statusCode).toBe(403);
    const pay = await h.app.inject({ method: 'POST', url: `/api/v1/pay/${token}/checkout`, payload: {} });
    expect(pay.statusCode).toBe(201);
    expect(pay.json().amount.amountCents).toBe(view.json().total.amountCents);
    const tampered = `${token.split('.')[0]}x.${token.split('.')[1]}`;
    expect((await h.app.inject({ method: 'GET', url: `/api/v1/pay/${tampered}` })).statusCode).toBe(404);
  });
});

describe('bank reconciliation (VX-024)', () => {
  let bankAccountId: string;
  let reconciliationId: string;
  const swap = (c: string) => c.slice(0, -3) + c.at(-2) + c.at(-3) + c.at(-1);

  it('FT-ST-10: auto-matches CRN receipts and the bank fee, suggests a transposed CRN, leaves an unknown deposit', async () => {
    bankAccountId = (await acc('GET', `/strata/schemes/${scheme.id}/bank-accounts`, undefined, 'strata_accountant')).json().data[0].id;
    const lines: Array<[string, string, number]> = [];
    for (let i = 0; i < 20; i++) lines.push([`BPAY Payer ${i + 1}`, lots[i % 4]!.crn, 10_000 + i * 100]);
    lines.push(['DIRECT CREDIT Payer X', swap(lots[3]!.crn), 4_200]);
    lines.push(['ACCOUNT FEE', '', -1_250]);
    lines.push(['DEPOSIT UNKNOWN PAYER', 'REF 000000', 33_333]);
    let bal = 1_000_000;
    const money = (c: number) => `${c < 0 ? '-' : ''}${Math.floor(Math.abs(c) / 100)}.${String(Math.abs(c) % 100).padStart(2, '0')}`;
    const csv = ['Date,Description,Reference,Amount,Balance,Transaction Id', ...lines.map(([d, r, a], i) => `${today},${d},${r},${money(a)},${money((bal += a))},BTX-${i + 1}`)].join('\n');
    const res = await acc('POST', `/strata/bank-accounts/${bankAccountId}/statements`, { format: 'csv', content: csv });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ lines: 23, matched: 21, suggested: 1, unmatched: 1 });
    expect((await acc('POST', `/strata/bank-accounts/${bankAccountId}/statements`, { format: 'csv', content: csv })).statusCode).toBe(409);
    const suggested = (await acc('GET', `/strata/bank-accounts/${bankAccountId}/transactions?status=suggested`)).json().data;
    expect(suggested).toHaveLength(1);
    expect(suggested[0]).toMatchObject({ matchRule: 'crn_transposed', matchedType: 'lot', matchedId: lots[3]!.id });
  });

  it('FT-ST-11: locks only at difference 0 with no open lines; the period then rejects postings', async () => {
    const period = today.slice(0, 7);
    const rec = await acc('POST', `/strata/bank-accounts/${bankAccountId}/reconciliations`, { period });
    expect(rec.json()).toMatchObject({ status: 'draft', openLines: 2 });
    reconciliationId = rec.json().id;
    const locked = await acc('POST', `/strata/reconciliations/${reconciliationId}/lock`);
    expect(locked.statusCode).toBe(409);
    expect(locked.json().code).toBe('RECONCILIATION_NOT_BALANCED');
    const [suggested] = (await acc('GET', `/strata/bank-accounts/${bankAccountId}/transactions?status=suggested`)).json().data;
    expect((await acc('POST', `/strata/bank-transactions/${suggested.id}/match`, {})).json().status).toBe('matched');
    const [unknown] = (await acc('GET', `/strata/bank-accounts/${bankAccountId}/transactions?status=unmatched`)).json().data;
    expect((await acc('POST', `/strata/bank-transactions/${unknown.id}/match`, { lotId: lots[0]!.id })).json().status).toBe('matched'); // staff identified the payer
    const balanced = (await acc('POST', `/strata/bank-accounts/${bankAccountId}/reconciliations`, { period })).json();
    expect(balanced).toMatchObject({ status: 'balanced', differenceCents: 0, openLines: 0 });
    const ok = await acc('POST', `/strata/reconciliations/${reconciliationId}/lock`);
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ status: 'locked', periodClosed: true });
    const late = await acc('POST', '/strata/payments', { schemeId: scheme.id, lotId: lots[1]!.id, amount: { amountCents: 1_000 }, receivedAt: today });
    expect(late.statusCode).toBe(409);
    expect(late.json().code).toBe('PERIOD_CLOSED');
  });

  it('another tenant cannot see the scheme’s budgets, runs or bank data', async () => {
    // roles that hold each route's permission, so 404 proves isolation rather than a missing permission
    const other = (url: string, role: string) => h.call('GET', url, { role, tenant: 1 });
    expect((await other(`/strata/budgets/${budgetId}`, 'strata_manager')).statusCode).toBe(404);
    expect((await other(`/strata/bank-accounts/${bankAccountId}/transactions`, 'strata_accountant')).statusCode).toBe(404);
    expect((await other(`/strata/schemes/${scheme.id}/levy-schedules`, 'strata_accountant')).statusCode).toBe(404);
  });
});

describe('BACKEND_AUDIT M1: money-moving POSTs need an Idempotency-Key and run once', () => {
  const post = (url: string, body: unknown, key?: string) =>
    h.call('POST', url, { role: 'strata_accountant', body, headers: key ? { 'idempotency-key': key } : undefined });
  const nextMonth = `${addDays(`${today.slice(0, 7)}-01`, 45).slice(0, 7)}-05`;
  const count = async (sql: string, params: unknown[]) => (await asTenant(h.db, h.tenants[0]!, sql, params)).rows[0].n as number;

  it('a receipt without a key is refused, a retry with the same key posts once and replays, and a reused key with another body is refused', async () => {
    const lot = lots[3]!;
    // Dated next month: the reconciliation tests above lock the current period, which refuses postings (409).
    const body = { schemeId: scheme.id, lotId: lot.id, amount: { amountCents: 7_77 }, receivedAt: nextMonth };
    expect((await post('/strata/payments', body)).statusCode).toBe(400);

    const key = `rcpt-${randomUUID()}`;
    const first = await post('/strata/payments', body, key);
    const retry = await post('/strata/payments', body, key);
    expect(first.statusCode).toBe(201);
    expect(retry.statusCode).toBe(201);
    expect(retry.headers['idempotent-replayed']).toBe('true');
    expect(retry.json().id).toBe(first.json().id);
    expect(await count('SELECT count(*)::int AS n FROM strata.payments WHERE lot_id = $1 AND amount_cents = 777', [lot.id])).toBe(1);

    const reused = await post('/strata/payments', { ...body, amount: { amountCents: 8_88 } }, key);
    expect(reused.statusCode).toBe(409);
    expect(reused.json().code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(await count('SELECT count(*)::int AS n FROM strata.payments WHERE lot_id = $1 AND amount_cents = 888', [lot.id])).toBe(0);
  });

  it('an arrears referral without a key is refused before anything is sent', async () => {
    const res = await h.call('POST', `/strata/arrears-cases/${randomUUID()}/refer`, { role: 'strata_manager' });
    expect(res.statusCode).toBe(400);
  });
});

describe('FIX-09: a bank credit for a receipt already booked does not record it twice', () => {
  const money = (c: number) => `${c < 0 ? '-' : ''}${Math.floor(Math.abs(c) / 100)}.${String(Math.abs(c) % 100).padStart(2, '0')}`;
  const csvOf = (rows: Array<[string, string, number, string]>, opening = 500_000) => {
    let bal = opening;
    return ['Date,Description,Reference,Amount,Balance,Transaction Id', ...rows.map(([d, r, a, id]) => `${today},${d},${r},${money(a)},${money((bal += a))},${id}`)].join('\n');
  };

  it('matches the booked receipt, records only the unbooked deposit, and matches a named receipt by hand', async () => {
    const s = (await h.call('POST', '/strata/schemes', { role: 'tenant_admin', body: { name: 'Dup Receipt Check', registrationNo: 'CTS 77001', jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: firstDue } })).json();
    const lot = (await h.call('POST', `/strata/schemes/${s.id}/lots`, { role: 'tenant_admin', body: { lotNumber: '1', entitlement: 10 } })).json();
    const account = (await acc('GET', `/strata/schemes/${s.id}/bank-accounts`)).json().data[0].id as string;
    const payments = async () => (await asTenant(h.db, h.tenants[0]!, 'SELECT id, amount_cents::int AS amount, status FROM strata.payments WHERE lot_id = $1 ORDER BY created_at', [lot.id])).rows;

    // Staff booked the owner's cheque and an EFT before the statement arrived.
    const cheque = await acc('POST', '/strata/payments', { schemeId: s.id, lotId: lot.id, amount: { amountCents: 25_000 }, receivedAt: today });
    expect(cheque.statusCode, cheque.body).toBe(201);
    const eft = await acc('POST', '/strata/payments', { schemeId: s.id, lotId: lot.id, amount: { amountCents: 9_999 }, receivedAt: today, method: 'bank_transfer' });
    expect(eft.statusCode).toBe(201);

    const res = await acc('POST', `/strata/bank-accounts/${account}/statements`, {
      format: 'csv',
      content: csvOf([
        ['BPAY Owner', lot.crn, 25_000, 'DUP-1'], // the cheque: already booked
        ['BPAY Owner again', lot.crn, 25_000, 'DUP-2'], // a second payment, not booked
        ['DIRECT CREDIT', 'NO REF', 9_999, 'DUP-3'], // the EFT, unknown reference
      ]),
    });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toMatchObject({ lines: 3, matched: 2, unmatched: 1 });
    const txns = (await acc('GET', `/strata/bank-accounts/${account}/transactions`)).json().data as Array<{ id: string; bankRef: string; matchRule: string; matchedId: string }>;
    const byRef = Object.fromEntries(txns.map((t) => [t.bankRef, t]));
    expect(byRef['DUP-1']).toMatchObject({ matchRule: 'existing_receipt', matchedId: cheque.json().id });
    expect(byRef['DUP-2']!.matchRule).toBe('crn');
    let rows = await payments();
    expect(rows.map((r) => r.amount)).toEqual([25_000, 9_999, 25_000]); // one new receipt, not two
    expect(rows[0]!.status).toBe('reconciled');

    // By hand: the wrong amount is refused; the booked EFT is matched and nothing new is recorded.
    const wrong = await acc('POST', `/strata/bank-transactions/${byRef['DUP-3']!.id}/match`, { paymentId: cheque.json().id });
    expect(wrong.statusCode).toBe(422);
    expect(wrong.json().errors[0].code).toBe('NOT_OPEN'); // the cheque is already reconciled
    const both = await acc('POST', `/strata/bank-transactions/${byRef['DUP-3']!.id}/match`, { paymentId: eft.json().id, lotId: lot.id });
    expect(both.statusCode).toBe(422);
    const ok = await acc('POST', `/strata/bank-transactions/${byRef['DUP-3']!.id}/match`, { paymentId: eft.json().id });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json()).toMatchObject({ status: 'matched', matchRule: 'manual_receipt', matchedId: eft.json().id });
    rows = await payments();
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.status === 'reconciled')).toBe(true);

    // The month reconciles: bank 59,999 c = ledger 59,999 c, nothing outstanding.
    const rec = (await acc('POST', `/strata/bank-accounts/${account}/reconciliations`, { period: today.slice(0, 7) })).json();
    expect(rec).toMatchObject({ status: 'balanced', differenceCents: 0, openLines: 0, ledgerMovementCents: 59_999, outstandingDepositsCents: 0 });
  });

  it('a line without a Transaction Id, or with one repeated in the file, is a 422 and nothing is imported', async () => {
    const account = (await acc('GET', `/strata/schemes/${scheme.id}/bank-accounts`)).json().data[0].id as string;
    const before = (await acc('GET', `/strata/bank-accounts/${account}/transactions`)).json().data.length;
    const empty = await acc('POST', `/strata/bank-accounts/${account}/statements`, { format: 'csv', content: csvOf([['A', 'x', 100, 'E-1'], ['B', 'y', 200, '']]) });
    expect(empty.statusCode).toBe(422);
    expect(empty.json().errors[0]).toMatchObject({ code: 'REQUIRED', path: '/content/3/transactionId' });
    const twice = await acc('POST', `/strata/bank-accounts/${account}/statements`, { format: 'csv', content: csvOf([['A', 'x', 100, 'E-2'], ['B', 'y', 200, 'E-2']]) });
    expect(twice.statusCode).toBe(422);
    expect(twice.json().errors[0].code).toBe('DUPLICATE_IN_FILE');
    expect((await acc('GET', `/strata/bank-accounts/${account}/transactions`)).json().data).toHaveLength(before);
  });
});
