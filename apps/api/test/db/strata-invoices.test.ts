/**
 * VX-026 acceptance criteria against real Postgres, the approvals engine and the ledger:
 *  - FT-ST-17/18: a $3,000 invoice routes to the strata manager, a $6,000 invoice to the committee (BR-ST-14);
 *    approval posts DR expense + DR 2200 GST / CR 2000 and the approver sees budget remaining (BR-ST-15).
 *  - At or below $1,000 with an approved work order the system approves; without one, staff approve.
 *  - FT-ST-19: the same supplier + invoice number (case-insensitive) is 409 DUPLICATE_INVOICE (BR-ST-13).
 *  - A payment batch with a non-approved invoice or a non-compliant supplier is 422 (BR-ST-16).
 *  - INT-T-04: when one bank payment of a batch fails, its invoice returns to approved; the rest are paid.
 *  - BACKEND_AUDIT M7 (SM-11): a batch is a draft until a second accountant approves it (the tenant can allow the
 *    drafter); approval sends it once; a draft can be cancelled; batches are listed and viewed within scope.
 *  - FIX-09: a bank answer that never arrives leaves the batch unconfirmed and its invoices scheduled (not payable
 *    again); confirm re-sends with the same Idempotency-Key and the bank's single payment is recorded once.
 *  - Scheme scope and tenant isolation.
 * The bank is a local fake speaking the mock bank's payables contract (POST /bank/payments).
 */
import { randomUUID } from 'node:crypto';
import { type IncomingMessage, type Server, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let t0: string;
let bank: Server;
const bankRequests: Array<Record<string, unknown>> = [];
const rejectAccounts = new Set<string>();
/** FIX-09: the bank makes the payment but its first answer is lost (503), as on a timeout. */
const lostAnswerAccounts = new Set<string>();
/** FIX-09: the bank is down for these accounts: 503 and nothing is paid. */
const downAccounts = new Set<string>();
/** Payments the fake bank made, by Idempotency-Key (a repeat with the key returns the same payment). */
const bankPaid = new Map<string, { id: string; status: string; amountCents: number }>();

const mgr = (method: 'GET' | 'POST' | 'PUT', url: string, body?: unknown) => h.call(method, url, { role: 'strata_manager', body });
const acct = (method: 'GET' | 'POST', url: string, body?: unknown, headers?: Record<string, string>) => h.call(method, url, { role: 'strata_accountant', body, headers });
const q = (text: string, params: unknown[] = []) => asTenant(h.db, t0, text, params);
const key = () => ({ 'idempotency-key': `batch-${randomUUID()}` });
/** A second strata accountant (a different user from `acct`), who may approve what `acct` drafted. */
let approver: { userId: string; token: string };
const approve = (batchId: string, token = approver.token, headers: Record<string, string> = key()) => h.call('POST', `/strata/payment-batches/${batchId}/approve`, { token, headers });
/** Draft as `acct`, approve as the second accountant: the old one-step send, now in two steps. */
async function draftAndApprove(invoiceIds: string[]) {
  const draft = await acct('POST', '/strata/payment-batches', { invoiceIds }, key());
  expect(draft.statusCode, draft.body).toBe(201);
  const sent = await approve(draft.json().id);
  expect(sent.statusCode, sent.body).toBe(200);
  return sent;
}

async function scheme(name: string) {
  const s = (await mgr('POST', '/strata/schemes', { name, registrationNo: `SP-${Math.floor(10000 + Math.random() * 89999)}`, jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' })).json();
  const fund = (await mgr('GET', `/strata/schemes/${s.id}/funds`)).json().data.find((f: { type: string }) => f.type === 'admin');
  const accounts = (await acct('GET', `/strata/schemes/${s.id}/gl-accounts`)).json().data as Array<{ id: string; code: string }>;
  return { schemeId: s.id as string, fundId: fund.id as string, repairs: accounts.find((a) => a.code === '5200')!.id, bankAccount: accounts.find((a) => a.code === '1000')!.id };
}

async function supplier(name: string, opts: { compliant?: boolean; accountNo?: string } = {}) {
  const s = (await h.call('POST', '/suppliers', { role: 'fm_manager', body: { name, trades: ['plumbing'] } })).json();
  if (opts.accountNo !== undefined) expect((await h.call('PUT', `/suppliers/${s.id}/bank-details`, { role: 'fm_manager', body: { bsb: '064-000', accountNo: opts.accountNo, accountName: name } })).statusCode).toBe(200);
  // Compliance records and their review are VX-042's; here the computed status is set directly.
  if (opts.compliant !== false) await q("UPDATE common.suppliers SET compliance_status = 'compliant' WHERE id = $1", [s.id]);
  return s.id as string;
}

type S = Awaited<ReturnType<typeof scheme>>;
async function codedInvoice(s: S, supplierId: string, invoiceNo: string, amountCents: number, gstCents = 0, workOrderId?: string) {
  const created = await acct('POST', `/strata/schemes/${s.schemeId}/invoices`, { supplierId, invoiceNo, invoiceDate: '2026-11-20', amountCents, gstCents });
  expect(created.statusCode).toBe(201);
  const coded = await acct('POST', `/strata/invoices/${created.json().id}/code`, { fundId: s.fundId, accountId: s.repairs, ...(workOrderId ? { workOrderId } : {}) });
  expect(coded.statusCode).toBe(201);
  return created.json().id as string;
}
const submit = (id: string) => acct('POST', `/strata/invoices/${id}/submit`);
const invoiceRow = async (id: string) => (await q('SELECT * FROM strata.supplier_invoices WHERE id = $1', [id])).rows[0];
const decide = (approvalId: string, opts: { role?: string; token?: string }) => h.call('POST', `/approvals/${approvalId}/decision`, { ...opts, body: { decision: 'approve' } });

async function approved(s: S, supplierId: string, invoiceNo: string, amountCents: number) {
  const id = await codedInvoice(s, supplierId, invoiceNo, amountCents);
  const r = (await submit(id)).json();
  expect((await decide(r.approvalId, { role: 'strata_manager' })).statusCode).toBe(200);
  return id;
}

beforeAll(async () => {
  bank = createServer((req: IncomingMessage, res: ServerResponse) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = JSON.parse(raw) as Record<string, unknown>;
      const idem = String(req.headers['idempotency-key'] ?? '');
      bankRequests.push({ url: req.url, idempotencyKey: idem, ...body });
      if (req.url !== '/bank/payments' || !body.bsb || !body.accountNo || !Number.isSafeInteger(body.amountCents)) return res.writeHead(422).end(JSON.stringify({ error: 'amountCents, bsb and accountNo are required' }));
      const account = String(body.accountNo);
      if (downAccounts.has(account)) return res.writeHead(503).end(JSON.stringify({ error: 'unavailable' }));
      const known = idem ? bankPaid.get(idem) : undefined;
      if (known) return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(known));
      const paid = { id: `bp_${bankRequests.length}`, status: rejectAccounts.has(account) ? 'rejected' : 'accepted', amountCents: body.amountCents as number };
      if (idem && paid.status === 'accepted') bankPaid.set(idem, paid);
      if (lostAnswerAccounts.has(account)) return res.writeHead(503).end(JSON.stringify({ error: 'gateway timeout' }));
      res.writeHead(201, { 'content-type': 'application/json' }).end(JSON.stringify(paid));
    });
  });
  await new Promise<void>((r) => bank.listen(0, '127.0.0.1', () => r()));
  process.env.BANK_PROVIDER_URL = `http://127.0.0.1:${(bank.address() as AddressInfo).port}/bank`;
  h = await startHarness({ tenants: 2 });
  t0 = h.tenants[0]!;
  approver = await h.identity([{ role: 'strata_accountant' }]);
});
afterAll(async () => {
  delete process.env.BANK_PROVIDER_URL;
  bank?.close();
  await h?.close();
});

describe('FT-ST-17/18: approval routing by amount', () => {
  it('routes $3,000 to the strata manager; approval posts the expense, GST and payable', async () => {
    const s = await scheme('Route One');
    const sup = await supplier('Manager Route Plumbing');
    await q("INSERT INTO strata.budgets (id, tenant_id, scheme_id, fiscal_year, status) VALUES ($1, $2, $3, 2026, 'approved')", [randomUUID(), t0, s.schemeId]);
    await q('INSERT INTO strata.budget_lines (id, tenant_id, budget_id, fund_id, account_id, amount_cents) SELECT $1, $2, id, $3, $4, 1000000 FROM strata.budgets WHERE scheme_id = $5', [randomUUID(), t0, s.fundId, s.repairs, s.schemeId]);

    const id = await codedInvoice(s, sup, 'R1-3000', 300_000, 27_273);
    const res = await submit(id);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ status: 'pending_approval', route: 'manager', budgetRemaining: { fiscalYear: 2026, budgetCents: 1_000_000, actualCents: 0, remainingCents: 1_000_000 } });
    const approval = (await q('SELECT * FROM common.approval_requests WHERE id = $1', [res.json().approvalId])).rows[0];
    expect(approval.approver_scope).toEqual({ roles: ['strata_manager'], scopeType: 'scheme', scopeId: s.schemeId });
    expect(approval.context.budgetRemaining.remainingCents).toBe(1_000_000);

    expect((await decide(res.json().approvalId, { role: 'strata_accountant' })).statusCode).toBe(403); // not on this route
    expect((await decide(res.json().approvalId, { role: 'strata_manager' })).statusCode).toBe(200);

    const inv = await invoiceRow(id);
    expect({ status: inv.status, route: inv.approval_route }).toEqual({ status: 'approved', route: 'manager' });
    const lines = (await q('SELECT a.code, l.debit_cents::int AS dr, l.credit_cents::int AS cr FROM strata.ledger_lines l JOIN strata.gl_accounts a ON a.id = l.account_id WHERE l.journal_entry_id = $1 ORDER BY a.code', [inv.journal_entry_id])).rows;
    expect(lines).toEqual([
      { code: '2000', dr: 0, cr: 300_000 },
      { code: '2200', dr: 27_273, cr: 0 },
      { code: '5200', dr: 272_727, cr: 0 },
    ]);
    expect((await acct('GET', `/strata/schemes/${s.schemeId}/trial-balance`)).json().balanced).toBe(true);

    // The next invoice on the same line sees the posted actuals.
    const next = await submit(await codedInvoice(s, sup, 'R1-0500', 50_000));
    expect(next.json().budgetRemaining).toMatchObject({ actualCents: 272_727, remainingCents: 727_273 });
  });

  it('routes $6,000 to the committee: a scheme committee member approves, the manager cannot', async () => {
    const s = await scheme('Route Two');
    const sup = await supplier('Committee Route Electrical');
    const res = await submit(await codedInvoice(s, sup, 'R2-6000', 600_000));
    expect(res.json()).toMatchObject({ status: 'pending_approval', route: 'committee' });
    // Requests are visible only to their approvers and requester, so a manager off this route gets 404.
    expect((await decide(res.json().approvalId, { role: 'strata_manager' })).statusCode).toBe(404);
    const other = await scheme('Route Two Elsewhere');
    const outsider = await h.identity([{ role: 'committee_member', scopeType: 'scheme', scopeId: other.schemeId }]);
    expect((await decide(res.json().approvalId, { token: outsider.token })).statusCode).toBe(404);
    const member = await h.identity([{ role: 'committee_member', scopeType: 'scheme', scopeId: s.schemeId }]);
    expect((await decide(res.json().approvalId, { token: member.token })).statusCode).toBe(200);
    expect((await invoiceRow(res.json().invoiceId)).status).toBe('approved');
  });

  it('auto-approves up to $1,000 with an approved work order; without one, staff approve', async () => {
    const s = await scheme('Route Three');
    const sup = await supplier('Small Jobs Co');
    const wo = randomUUID();
    await q("INSERT INTO strata.work_orders (id, tenant_id, scheme_id, number, supplier_id, scope, approved_amount_cents, status) VALUES ($1, $2, $3, $4, $5, 'Fix gate', 100000, 'completed')", [wo, t0, s.schemeId, `SWO-${wo.slice(0, 6)}`, sup]);

    const auto = await submit(await codedInvoice(s, sup, 'R3-800', 80_000, 0, wo));
    expect(auto.json()).toMatchObject({ status: 'approved', route: 'auto', approvalId: null });
    const autoRow = await invoiceRow(auto.json().invoiceId);
    expect(autoRow.journal_entry_id).not.toBeNull();
    expect((await q("SELECT count(*)::int AS n FROM common.approval_requests WHERE subject_id = $1", [autoRow.id])).rows[0].n).toBe(0);

    const staff = await submit(await codedInvoice(s, sup, 'R3-801', 80_000));
    expect(staff.json()).toMatchObject({ status: 'pending_approval', route: 'staff' });
    // Segregation of duties (QA-D11, owner sign-off 2026-11-29): the accountant who entered the invoice cannot
    // approve it; another staff member does.
    const own = await decide(staff.json().approvalId, { role: 'strata_accountant' });
    expect(own.statusCode).toBe(403);
    expect(own.json().code).toBe('SECOND_APPROVER_REQUIRED');
    expect((await decide(staff.json().approvalId, { token: approver.token })).statusCode).toBe(200);
  });

  it('refuses coding to a non-expense account', async () => {
    const s = await scheme('Route Four');
    const sup = await supplier('Coding Check');
    const id = (await acct('POST', `/strata/schemes/${s.schemeId}/invoices`, { supplierId: sup, invoiceNo: 'R4-1', invoiceDate: '2026-11-20', amountCents: 1000 })).json().id;
    const res = await acct('POST', `/strata/invoices/${id}/code`, { fundId: s.fundId, accountId: s.bankAccount });
    expect(res.statusCode).toBe(422);
    expect(res.json().errors[0]).toMatchObject({ path: '/accountId', code: 'NOT_EXPENSE' });
  });
});

describe('FT-ST-19: duplicate invoice', () => {
  it('returns 409 for the same supplier and invoice number, ignoring case', async () => {
    const s = await scheme('Dup Court');
    const a = await supplier('Dup A');
    const b = await supplier('Dup B');
    const body = { supplierId: a, invoiceNo: 'inv-77', invoiceDate: '2026-11-20', amountCents: 10_000 };
    expect((await acct('POST', `/strata/schemes/${s.schemeId}/invoices`, body)).statusCode).toBe(201);
    const dup = await acct('POST', `/strata/schemes/${s.schemeId}/invoices`, { ...body, invoiceNo: 'INV-77' });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().code).toBe('DUPLICATE_INVOICE');
    expect((await acct('POST', `/strata/schemes/${s.schemeId}/invoices`, { ...body, supplierId: b })).statusCode).toBe(201);
  });
});

describe('BR-ST-16: payment batch eligibility', () => {
  it('rejects a non-approved invoice or a non-compliant supplier with 422 and sends nothing to the bank', async () => {
    const s = await scheme('Batch Rules');
    const good = await supplier('Good Supplier', { accountNo: '11110001' });
    const bad = await supplier('Lapsed Supplier', { accountNo: '11110002' });
    const ok = await approved(s, good, 'BR-1', 120_000);
    const lapsed = await approved(s, bad, 'BR-2', 120_000);
    await q("UPDATE common.suppliers SET compliance_status = 'non_compliant' WHERE id = $1", [bad]);
    const pending = await codedInvoice(s, good, 'BR-3', 120_000);
    const sent = bankRequests.length;

    const r1 = await acct('POST', '/strata/payment-batches', { invoiceIds: [ok, pending] }, key());
    expect(r1.statusCode).toBe(422);
    expect(r1.json().errors).toEqual([expect.objectContaining({ path: '/invoiceIds/1', code: 'INVOICE_NOT_APPROVED' })]);

    const r2 = await acct('POST', '/strata/payment-batches', { invoiceIds: [ok, lapsed] }, key());
    expect(r2.statusCode).toBe(422);
    expect(r2.json().errors).toEqual([expect.objectContaining({ path: '/invoiceIds/1', code: 'SUPPLIER_NON_COMPLIANT' })]);

    const noBank = await supplier('No Bank Details');
    const r3 = await acct('POST', '/strata/payment-batches', { invoiceIds: [await approved(s, noBank, 'BR-4', 120_000)] }, key());
    expect(r3.json().errors[0].code).toBe('SUPPLIER_NO_BANK_DETAILS');

    expect(bankRequests.length).toBe(sent);
    expect((await invoiceRow(ok)).status).toBe('approved');
    expect((await acct('POST', '/strata/payment-batches', { invoiceIds: [ok] })).statusCode).toBe(400); // Idempotency-Key required
  });
});

describe('INT-T-04: per-item bank failure', () => {
  it('returns a failed invoice to approved, pays the rest, and lets the failed one go in a later batch', async () => {
    const s = await scheme('Batch Run');
    const paidSup = await supplier('Paid Supplier', { accountNo: '22220001' });
    const failSup = await supplier('Bounced Supplier', { accountNo: '22220002' });
    const a1 = await approved(s, paidSup, 'BP-1', 150_000);
    const a2 = await approved(s, paidSup, 'BP-2', 50_000);
    const f1 = await approved(s, failSup, 'BF-1', 120_000);
    rejectAccounts.add('22220002');
    const sent = bankRequests.length;

    const res = await draftAndApprove([a1, a2, f1]);
    expect(res.json()).toMatchObject({ status: 'partially_failed', totalCents: 320_000, count: 3 });
    const byId = Object.fromEntries((res.json().items as Array<{ invoiceId: string; status: string }>).map((i) => [i.invoiceId, i.status]));
    expect(byId).toEqual({ [a1]: 'processed', [a2]: 'processed', [f1]: 'failed' });

    // One payment per supplier, with the supplier's decrypted bank details.
    const calls = bankRequests.slice(sent);
    expect(calls).toHaveLength(2);
    expect(calls.find((c) => c.accountNo === '22220001')).toMatchObject({ url: '/bank/payments', bsb: '064-000', amountCents: 200_000 });

    expect((await invoiceRow(a1)).status).toBe('paid');
    expect((await invoiceRow(f1)).status).toBe('approved');
    const item = (await q('SELECT * FROM strata.payment_batch_items WHERE invoice_id = $1', [f1])).rows[0];
    expect(item.status).toBe('failed');
    expect(item.failure_reason).toContain('rejected');

    // Only the accepted payment reached the ledger: DR 2000 / CR 1000 for $2,000.
    const pay = (await q("SELECT a.code, sum(l.debit_cents)::int AS dr, sum(l.credit_cents)::int AS cr FROM strata.ledger_lines l JOIN strata.journal_entries je ON je.id = l.journal_entry_id JOIN strata.gl_accounts a ON a.id = l.account_id WHERE je.source_type = 'supplier_payment' AND je.scheme_id = $1 GROUP BY a.code ORDER BY a.code", [s.schemeId])).rows;
    expect(pay).toEqual([{ code: '1000', dr: 0, cr: 200_000 }, { code: '2000', dr: 200_000, cr: 0 }]);
    expect((await acct('GET', `/strata/schemes/${s.schemeId}/trial-balance`)).json().balanced).toBe(true);

    // A paid invoice cannot be batched again; the failed one can, once the bank accepts.
    expect((await acct('POST', '/strata/payment-batches', { invoiceIds: [a1] }, key())).statusCode).toBe(422);
    rejectAccounts.delete('22220002');
    const retry = await draftAndApprove([f1]);
    expect(retry.json()).toMatchObject({ status: 'processed', count: 1 });
    expect((await invoiceRow(f1)).status).toBe('paid');
  });
});

describe('FIX-09: a bank answer that never arrives cannot lead to a second payment', () => {
  const supplierPayments = async (schemeId: string) =>
    (await q("SELECT count(*)::int AS n, coalesce(sum(l.credit_cents), 0)::int AS cr FROM strata.ledger_lines l JOIN strata.journal_entries je ON je.id = l.journal_entry_id JOIN strata.gl_accounts a ON a.id = l.account_id WHERE je.source_type = 'supplier_payment' AND je.scheme_id = $1 AND a.code = '1000'", [schemeId])).rows[0];
  const confirm = (batchId: string, headers: Record<string, string> = key()) => h.call('POST', `/strata/payment-batches/${batchId}/confirm`, { token: approver.token, headers });

  it('lost answer: unconfirmed, invoice stays scheduled and cannot be re-batched; confirm records the one payment', async () => {
    const s = await scheme('Batch Lost Answer');
    const sup = await supplier('Lost Answer Supplier', { accountNo: '44440001' });
    const ok = await supplier('Answered Supplier', { accountNo: '44440002' });
    const lost = await approved(s, sup, 'LA-1', 140_000);
    const fine = await approved(s, ok, 'LA-2', 60_000);
    lostAnswerAccounts.add('44440001');
    const sent = bankRequests.length;

    const res = await draftAndApprove([lost, fine]);
    expect(res.json()).toMatchObject({ status: 'unconfirmed', count: 2 });
    const item = (res.json().items as Array<{ invoiceId: string; status: string; failureReason: string | null }>).find((i) => i.invoiceId === lost)!;
    expect(item.status).toBe('unconfirmed');
    expect(item.failureReason).toContain('503');
    // Not rejected: the invoice is still scheduled, so no other batch can take it, and nothing reached the ledger for it.
    expect((await invoiceRow(lost)).status).toBe('scheduled');
    expect((await invoiceRow(fine)).status).toBe('paid');
    const rebatch = await acct('POST', '/strata/payment-batches', { invoiceIds: [lost] }, key());
    expect(rebatch.statusCode).toBe(422);
    expect(await supplierPayments(s.schemeId)).toEqual({ n: 1, cr: 60_000 });
    // Every bank payment carried a stable key.
    const first = bankRequests.slice(sent).find((c) => c.accountNo === '44440001')!;
    expect(first.idempotencyKey).toMatch(/^vx-batch-/);

    // Confirm: the same key is re-sent, the bank returns the payment it made, and it is booked once.
    lostAnswerAccounts.delete('44440001');
    const before = bankRequests.length;
    const c = await confirm(res.json().id);
    expect(c.statusCode, c.body).toBe(200);
    expect(c.json().status).toBe('processed');
    const resent = bankRequests.slice(before);
    expect(resent).toHaveLength(1); // only the unconfirmed payment is asked about
    expect(resent[0]!.idempotencyKey).toBe(first.idempotencyKey);
    expect([...bankPaid.values()].filter((p) => p.amountCents === 140_000)).toHaveLength(1); // the bank paid once
    expect((await invoiceRow(lost)).status).toBe('paid');
    expect(await supplierPayments(s.schemeId)).toEqual({ n: 2, cr: 200_000 });
    expect((await acct('GET', `/strata/schemes/${s.schemeId}/trial-balance`)).json().balanced).toBe(true);
    // A processed batch cannot be confirmed again.
    expect((await confirm(res.json().id)).json().code).toBe('INVALID_STATE');
  });

  it('bank down: confirm keeps it unconfirmed until the bank answers; a definite rejection frees the invoice', async () => {
    const s = await scheme('Batch Bank Down');
    const sup = await supplier('Down Supplier', { accountNo: '44440003' });
    const inv = await approved(s, sup, 'BD-1', 75_000);
    downAccounts.add('44440003');
    const res = await draftAndApprove([inv]);
    expect(res.json().status).toBe('unconfirmed');
    expect((await confirm(res.json().id)).json().status).toBe('unconfirmed');
    expect((await invoiceRow(inv)).status).toBe('scheduled');
    expect((await confirm(res.json().id, {})).statusCode).toBe(400); // Idempotency-Key required

    downAccounts.delete('44440003');
    rejectAccounts.add('44440003');
    const c = await confirm(res.json().id);
    expect(c.json()).toMatchObject({ status: 'failed' });
    expect((await invoiceRow(inv)).status).toBe('approved');
    expect(await supplierPayments(s.schemeId)).toEqual({ n: 0, cr: 0 });
    rejectAccounts.delete('44440003');
  });

  it('confirm needs the payment permission and the batch in reach', async () => {
    const s = await scheme('Batch Confirm Scope');
    const sup = await supplier('Scope Supplier', { accountNo: '44440004' });
    const inv = await approved(s, sup, 'BS-1', 10_000);
    downAccounts.add('44440004');
    const id = (await draftAndApprove([inv])).json().id;
    downAccounts.delete('44440004');
    expect((await h.call('POST', `/strata/payment-batches/${id}/confirm`, { role: 'owner', headers: key() })).statusCode).toBe(403);
    expect((await h.call('POST', `/strata/payment-batches/${id}/confirm`, { role: 'strata_accountant', tenant: 1, headers: key() })).statusCode).toBe(404);
  });
});

describe('BACKEND_AUDIT M7: payment batch draft, second approver, cancel', () => {
  it('a draft sends nothing; its drafter cannot approve it; another accountant sends it once', async () => {
    const s = await scheme('Batch Approval');
    const sup = await supplier('Approval Supplier', { accountNo: '33330001' });
    const i1 = await approved(s, sup, 'BA-1', 110_000);
    const i2 = await approved(s, sup, 'BA-2', 90_000);
    const sent = bankRequests.length;

    const draft = await acct('POST', '/strata/payment-batches', { invoiceIds: [i1, i2] }, key());
    expect(draft.statusCode, draft.body).toBe(201);
    const id = draft.json().id;
    expect(draft.json()).toMatchObject({ status: 'draft', totalCents: 200_000, count: 2, createdByMe: true, requiresSecondApprover: true, canApprove: false, submittedAt: null });
    expect(draft.json().items.map((i: { status: string }) => i.status)).toEqual(['pending', 'pending']);
    expect(bankRequests.length).toBe(sent); // nothing sent yet
    expect((await invoiceRow(i1)).status).toBe('scheduled'); // SM-09 approved → scheduled
    // a scheduled invoice cannot go into another batch
    expect((await acct('POST', '/strata/payment-batches', { invoiceIds: [i1] }, key())).json().errors[0].code).toBe('INVOICE_NOT_APPROVED');

    // the drafter cannot approve (four eyes)
    const self = await acct('POST', `/strata/payment-batches/${id}/approve`, undefined, key());
    expect(self.statusCode).toBe(403);
    expect(self.json().code).toBe('SECOND_APPROVER_REQUIRED');
    expect(bankRequests.length).toBe(sent);
    // the second accountant sees it as approvable
    expect((await h.call('GET', `/strata/payment-batches/${id}`, { token: approver.token })).json()).toMatchObject({ status: 'draft', createdByMe: false, canApprove: true });
    expect((await approve(id, approver.token, {})).statusCode).toBe(400); // Idempotency-Key required

    const k = key();
    const ok = await approve(id, approver.token, k);
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json()).toMatchObject({ status: 'processed', submittedBy: approver.userId, canApprove: false });
    expect(ok.json().submittedAt).toBeTruthy();
    expect(bankRequests.length).toBe(sent + 1); // one payment for the supplier
    expect((await invoiceRow(i2)).status).toBe('paid');
    // the same key replays; a new key finds it already sent; nothing more reaches the bank
    expect((await approve(id, approver.token, k)).json().status).toBe('processed');
    const again = await approve(id);
    expect(again.statusCode).toBe(409);
    expect(again.json().code).toBe('INVALID_STATE');
    expect(bankRequests.length).toBe(sent + 1);
    const audit = (await q("SELECT after FROM platform.audit_events WHERE entity_id = $1 AND action = 'strata.payment_batch.submit'", [id])).rows;
    expect(audit).toHaveLength(1);
    expect(audit[0].after).toMatchObject({ approvedBy: approver.userId, status: 'processed' });
    expect((await acct('GET', `/strata/schemes/${s.schemeId}/trial-balance`)).json().balanced).toBe(true);
  });

  it('BR-ST-16 is checked again at approval: a supplier that lapsed since the draft blocks it', async () => {
    const s = await scheme('Batch Lapse');
    const sup = await supplier('Lapsing Supplier', { accountNo: '33330002' });
    const inv = await approved(s, sup, 'BL-1', 120_000);
    const id = (await acct('POST', '/strata/payment-batches', { invoiceIds: [inv] }, key())).json().id;
    await q("UPDATE common.suppliers SET compliance_status = 'non_compliant' WHERE id = $1", [sup]);
    const sent = bankRequests.length;
    const r = await approve(id);
    expect(r.statusCode).toBe(422);
    expect(r.json().errors[0].code).toBe('SUPPLIER_NON_COMPLIANT');
    expect(bankRequests.length).toBe(sent);
    expect((await acct('GET', `/strata/payment-batches/${id}`)).json().status).toBe('draft');
  });

  it('cancels a draft (invoices back to approved, free for a new batch); a sent batch cannot be cancelled', async () => {
    const s = await scheme('Batch Cancel');
    const sup = await supplier('Cancel Supplier', { accountNo: '33330003' });
    const inv = await approved(s, sup, 'BC-1', 130_000);
    const id = (await acct('POST', '/strata/payment-batches', { invoiceIds: [inv] }, key())).json().id;
    const c = await acct('POST', `/strata/payment-batches/${id}/cancel`);
    expect(c.statusCode, c.body).toBe(200);
    expect(c.json()).toMatchObject({ status: 'cancelled', items: [{ invoiceId: inv, status: 'cancelled' }] });
    expect(c.json().cancelledAt).toBeTruthy();
    expect((await invoiceRow(inv)).status).toBe('approved');
    expect((await approve(id)).statusCode).toBe(409);
    expect((await acct('POST', `/strata/payment-batches/${id}/cancel`)).statusCode).toBe(409);
    const next = await draftAndApprove([inv]);
    expect(next.json().status).toBe('processed');
    expect((await acct('POST', `/strata/payment-batches/${next.json().id}/cancel`)).statusCode).toBe(409);
  });

  it('lists and views batches within scope; another tenant, scheme or role gets 404 or 403', async () => {
    const s = await scheme('Batch List');
    const other = await scheme('Batch List Other');
    const sup = await supplier('List Supplier', { accountNo: '33330004' });
    const mine = (await acct('POST', '/strata/payment-batches', { invoiceIds: [await approved(s, sup, 'BLS-1', 100_000)] }, key())).json().id;
    const theirs = (await acct('POST', '/strata/payment-batches', { invoiceIds: [await approved(other, sup, 'BLS-2', 100_000)] }, key())).json().id;
    const drafts = (await acct('GET', '/strata/payment-batches?status=draft')).json().data.map((b: { id: string }) => b.id);
    expect(drafts).toEqual(expect.arrayContaining([mine, theirs]));
    expect((await acct('GET', '/strata/payment-batches?status=nope')).statusCode).toBe(422);
    // a scheme-scoped accountant reaches only batches whose every invoice is in their scheme
    const scoped = await h.identity([{ role: 'strata_accountant', scopeType: 'scheme', scopeId: s.schemeId }]);
    expect((await h.call('GET', `/strata/payment-batches/${mine}`, { token: scoped.token })).statusCode).toBe(200);
    expect((await h.call('GET', `/strata/payment-batches/${theirs}`, { token: scoped.token })).statusCode).toBe(404);
    expect((await h.call('POST', `/strata/payment-batches/${theirs}/approve`, { token: scoped.token, headers: key() })).statusCode).toBe(404);
    expect((await h.call('POST', `/strata/payment-batches/${theirs}/cancel`, { token: scoped.token })).statusCode).toBe(404);
    const listed = (await h.call('GET', '/strata/payment-batches', { token: scoped.token })).json().data.map((b: { id: string }) => b.id);
    expect(listed).toContain(mine);
    expect(listed).not.toContain(theirs);
    // roles without strata.payment_batch.submit (the manager approves invoices, not payments)
    for (const role of ['strata_manager', 'committee_member', 'owner', 'auditor']) expect((await h.call('GET', '/strata/payment-batches', { role })).statusCode, role).toBe(403);
    // tenant isolation: A → B and B → A
    expect((await h.call('GET', `/strata/payment-batches/${mine}`, { role: 'strata_accountant', tenant: 1 })).statusCode).toBe(404);
    expect((await h.call('POST', `/strata/payment-batches/${mine}/approve`, { role: 'strata_accountant', tenant: 1, headers: key() })).statusCode).toBe(404);
    expect((await h.call('GET', '/strata/payment-batches', { role: 'strata_accountant', tenant: 1 })).body).not.toContain(mine);
    expect((await asTenant(h.db, h.tenants[1]!, 'SELECT count(*)::int AS n FROM strata.payment_batches WHERE id = $1', [mine])).rows[0].n).toBe(0);
  });

  it('a tenant that switches the second approver off lets the drafter approve', async () => {
    await q(`UPDATE platform.tenants SET settings = settings || '{"payments":{"requireSecondApprover":false}}'::jsonb WHERE id = $1`, [t0]);
    try {
      const s = await scheme('Batch Solo');
      const sup = await supplier('Solo Supplier', { accountNo: '33330005' });
      const id = (await acct('POST', '/strata/payment-batches', { invoiceIds: [await approved(s, sup, 'BS-1', 100_000)] }, key())).json();
      expect(id).toMatchObject({ requiresSecondApprover: false, canApprove: true });
      const r = await acct('POST', `/strata/payment-batches/${id.id}/approve`, undefined, key());
      expect(r.statusCode, r.body).toBe(200);
      expect(r.json().status).toBe('processed');
    } finally {
      await q(`UPDATE platform.tenants SET settings = settings - 'payments' WHERE id = $1`, [t0]);
    }
  });
});

describe('scheme scope and tenant isolation', () => {
  it('hides invoices of schemes outside the caller scope and of other tenants', async () => {
    const s = await scheme('Scope Heights');
    const other = await scheme('Scope Elsewhere');
    const sup = await supplier('Scope Supplier');
    const id = await codedInvoice(s, sup, 'SC-1', 20_000);
    const scoped = await h.identity([{ role: 'strata_manager', scopeType: 'scheme', scopeId: other.schemeId }]);
    expect((await h.call('GET', `/strata/schemes/${s.schemeId}/invoices`, { token: scoped.token })).statusCode).toBe(404);
    expect((await h.call('POST', `/strata/invoices/${id}/submit`, { token: scoped.token })).statusCode).toBe(404);
    expect((await h.call('GET', `/strata/schemes/${other.schemeId}/invoices`, { token: scoped.token })).statusCode).toBe(200);
    expect((await h.call('GET', `/strata/schemes/${s.schemeId}/invoices`, { role: 'strata_manager', tenant: 1 })).statusCode).toBe(404);
    expect((await h.call('POST', `/strata/invoices/${id}/submit`, { role: 'strata_accountant', tenant: 1 })).statusCode).toBe(404);
  });
});
