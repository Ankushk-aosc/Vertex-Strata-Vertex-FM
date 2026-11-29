/**
 * Supplier bank details: dual control (SECURITY_ARCHITECTURE.md "Supplier bank details | Fraudulent change (T) |
 * Step-up MFA, dual control (second user approves), notify supplier, 24 h payment hold after change"; API_CATALOG.md
 * PUT /suppliers/{id}/bank-details "(step-up MFA, dual control)"). Defaults used, not signed off:
 *  - a change (replacing existing details) does not apply at once: it becomes a pending change (encrypted, last 4 only)
 *    with an approval request (subject supplier_bank_change) to staff holding supplier.manage; the first details of a
 *    supplier still apply at once;
 *  - the requester cannot approve their own change (403 SECOND_APPROVER_REQUIRED) and the approver needs fresh MFA
 *    (403 STEP_UP_MFA_REQUIRED); a rejection leaves the old account; one pending change per supplier (409);
 *  - on approval the account is swapped, payments to the supplier are held for 24 hours (payment batch draft and approve
 *    refuse it: 422 SUPPLIER_PAYMENT_HOLD), and the supplier is emailed at its address on file;
 *  - tenant isolation A → B and B → A.
 * The change, approval and hold cases failed on the earlier code, which applied a change at once.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { toEnvelope } from '../../src/events/relay';
import { ChannelSenders } from '../../src/platform/notifications/channels';
import { NotificationsConsumer } from '../../src/platform/notifications/notifications.consumer';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
const now = () => Math.floor(Date.now() / 1000);
const q = (text: string, params: unknown[] = [], tenant = 0) => asTenant(h.db, h.tenants[tenant]!, text, params);
const key = () => ({ 'idempotency-key': `bank-${randomUUID()}` });
const account = (accountNo: string) => ({ bsb: '062-000', accountNo, accountName: 'Pipe Pty' });

let requester: { userId: string; token: string }; // strata_manager
let approver: { userId: string; token: string }; // a second strata_manager, fresh MFA
let staleApprover: string; // the same second user, MFA 20 minutes old
const as = (token: string, method: 'GET' | 'POST' | 'PUT', url: string, body?: unknown, headers?: Record<string, string>) => h.call(method, url, { token, body, headers });
const decide = (token: string, approvalId: string, decision: 'approve' | 'reject') => as(token, 'POST', `/approvals/${approvalId}/decision`, { decision });
const supplierRow = async (id: string) => (await q('SELECT bank_account_last4, bank_payment_hold_until FROM common.suppliers WHERE id = $1', [id])).rows[0];

async function supplier(name: string, firstAccount: string | null, tenant = 0) {
  const s = await h.call('POST', '/suppliers', { role: 'strata_manager', tenant, body: { name, email: `${name.replace(/\W/g, '').toLowerCase()}@example.test` } });
  expect(s.statusCode, s.body).toBe(201);
  const id = s.json().id as string;
  if (firstAccount) {
    const r = await h.call('PUT', `/suppliers/${id}/bank-details`, { role: 'strata_manager', tenant, body: account(firstAccount) });
    expect(r.statusCode, r.body).toBe(200);
  }
  await q("UPDATE common.suppliers SET compliance_status = 'compliant' WHERE id = $1", [id], tenant);
  return id;
}
/** Requests a change as `requester`; returns the pending change's approval id. */
async function requestChange(supplierId: string, accountNo: string) {
  const r = await as(requester.token, 'PUT', `/suppliers/${supplierId}/bank-details`, account(accountNo));
  expect(r.statusCode, r.body).toBe(200);
  return r.json().pendingBankChange.approvalId as string;
}
/** An approved invoice of `supplierId` in a fresh scheme, ready for a payment batch. */
async function approvedInvoice(supplierId: string) {
  const s = (await h.call('POST', '/strata/schemes', { role: 'strata_manager', body: { name: `Bank ${randomUUID().slice(0, 4)}`, registrationNo: `SP-${Math.floor(10000 + Math.random() * 89999)}`, jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' } })).json();
  const fund = (await h.call('GET', `/strata/schemes/${s.id}/funds`, { role: 'strata_manager' })).json().data.find((f: { type: string }) => f.type === 'admin');
  const repairs = (await h.call('GET', `/strata/schemes/${s.id}/gl-accounts`, { role: 'strata_accountant' })).json().data.find((a: { code: string }) => a.code === '5200');
  const inv = await h.call('POST', `/strata/schemes/${s.id}/invoices`, { role: 'strata_accountant', body: { supplierId, invoiceNo: `B-${randomUUID().slice(0, 6)}`, invoiceDate: '2026-11-20', amountCents: 100_000, gstCents: 0 } });
  expect(inv.statusCode, inv.body).toBe(201);
  const id = inv.json().id as string;
  expect((await h.call('POST', `/strata/invoices/${id}/code`, { role: 'strata_accountant', body: { fundId: fund.id, accountId: repairs.id } })).statusCode).toBe(201);
  const submitted = (await h.call('POST', `/strata/invoices/${id}/submit`, { role: 'strata_accountant' })).json();
  expect((await h.call('POST', `/approvals/${submitted.approvalId}/decision`, { role: 'strata_manager', body: { decision: 'approve' } })).statusCode).toBe(200);
  return id;
}

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  requester = await h.identity([{ role: 'strata_manager' }]);
  approver = await h.identity([{ role: 'strata_manager' }]);
  const sub = (await q('SELECT u.kc_subject FROM platform.users u WHERE u.id = $1', [approver.userId])).rows[0].kc_subject;
  staleApprover = await h.sign({ sub, tid: h.tenants[0], amr: ['pwd', 'otp'], auth_time: now() - 20 * 60 });
});
afterAll(async () => h?.close());

describe('supplier bank details: dual control', () => {
  it("a supplier's first bank details apply at once, as before", async () => {
    const id = await supplier('First Set', null);
    const r = await as(requester.token, 'PUT', `/suppliers/${id}/bank-details`, account('11112222'));
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ bankAccount: { last4: '2222' }, pendingBankChange: null });
  });

  it('a change waits for a second approver; the old account stays in use', async () => {
    const id = await supplier('Pending Pipe', '11110000');
    const r = await as(requester.token, 'PUT', `/suppliers/${id}/bank-details`, account('99998888'));
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().bankAccount.last4).toBe('0000');
    expect(r.json().pendingBankChange).toMatchObject({ last4: '8888' });
    expect((await supplierRow(id)).bank_account_last4).toBe('0000');
    const approval = await as(approver.token, 'GET', `/approvals/${r.json().pendingBankChange.approvalId}`);
    expect(approval.statusCode, approval.body).toBe(200);
    expect(approval.json()).toMatchObject({ subjectType: 'supplier_bank_change', status: 'pending' });
    expect(JSON.stringify(approval.json())).not.toContain('99998888');
    // one pending change per supplier
    expect((await as(requester.token, 'PUT', `/suppliers/${id}/bank-details`, account('77776666'))).statusCode).toBe(409);
  });

  it('the requester cannot approve; a second user needs fresh MFA; approval swaps the account and holds payments 24 h', async () => {
    const id = await supplier('Approve Pipe', '22220000');
    const approvalId = await requestChange(id, '33334444');
    const own = await decide(requester.token, approvalId, 'approve');
    expect(own.statusCode, own.body).toBe(403);
    expect(own.json().code).toBe('SECOND_APPROVER_REQUIRED');
    const stale = await decide(staleApprover, approvalId, 'approve');
    expect(stale.statusCode, stale.body).toBe(403);
    expect(stale.json().code).toBe('STEP_UP_MFA_REQUIRED');
    expect((await supplierRow(id)).bank_account_last4).toBe('0000');
    const ok = await decide(approver.token, approvalId, 'approve');
    expect(ok.statusCode, ok.body).toBe(200);
    const row = await supplierRow(id);
    expect(row.bank_account_last4).toBe('4444');
    const holdHours = (new Date(row.bank_payment_hold_until).getTime() - Date.now()) / 3_600_000;
    expect(holdHours).toBeGreaterThan(23.9);
    expect(holdHours).toBeLessThanOrEqual(24);
    const dto = (await as(requester.token, 'GET', `/suppliers/${id}`)).json();
    expect(dto).toMatchObject({ bankAccount: { last4: '4444' }, pendingBankChange: null });
    expect(dto.bankAccount.paymentHoldUntil).toBeTruthy();
  });

  it('a rejected change leaves the old account and allows a new request', async () => {
    const id = await supplier('Reject Pipe', '55550000');
    const approvalId = await requestChange(id, '55559999');
    expect((await decide(approver.token, approvalId, 'reject')).statusCode).toBe(200);
    expect((await supplierRow(id)).bank_account_last4).toBe('0000');
    expect((await as(requester.token, 'GET', `/suppliers/${id}`)).json().pendingBankChange).toBeNull();
    expect((await as(requester.token, 'PUT', `/suppliers/${id}/bank-details`, account('55551111'))).statusCode).toBe(200);
  });

  it('payment batches refuse a supplier on hold, at draft and at approval', async () => {
    const id = await supplier('Hold Pipe', '66660000');
    const inv = await approvedInvoice(id);
    await decide(approver.token, await requestChange(id, '66661111'), 'approve');
    const held = await h.call('POST', '/strata/payment-batches', { role: 'strata_accountant', body: { invoiceIds: [inv] }, headers: key() });
    expect(held.statusCode, held.body).toBe(422);
    expect(held.json().errors[0]).toMatchObject({ code: 'SUPPLIER_PAYMENT_HOLD' });
    // after the hold: a draft is accepted; a hold started after the draft still blocks its approval
    await q("UPDATE common.suppliers SET bank_payment_hold_until = now() - interval '1 minute' WHERE id = $1", [id]);
    const draft = await h.call('POST', '/strata/payment-batches', { role: 'strata_accountant', body: { invoiceIds: [inv] }, headers: key() });
    expect(draft.statusCode, draft.body).toBe(201);
    await q("UPDATE common.suppliers SET bank_payment_hold_until = now() + interval '1 hour' WHERE id = $1", [id]);
    const second = await h.identity([{ role: 'strata_accountant' }]);
    const send = await as(second.token, 'POST', `/strata/payment-batches/${draft.json().id}/approve`, undefined, key());
    expect(send.statusCode, send.body).toBe(422);
    expect(send.json().errors[0]).toMatchObject({ code: 'SUPPLIER_PAYMENT_HOLD' });
  });

  it('the supplier is emailed at its address on file when a change is approved', async () => {
    const id = await supplier('Notice Pipe', '77770000');
    await decide(approver.token, await requestChange(id, '77772222'), 'approve');
    const row = (await q("SELECT * FROM platform.outbox_events WHERE type = 'supplier.bank_details_changed' AND payload->>'supplierId' = $1 ORDER BY created_at DESC LIMIT 1", [id])).rows[0];
    expect(row).toBeDefined();
    const email = vi.spyOn(h.app.get(ChannelSenders), 'email').mockResolvedValue({ providerId: 'mail_ok' });
    expect(await h.app.get(NotificationsConsumer).process(toEnvelope(row))).toBe(true);
    expect(email).toHaveBeenCalledWith(expect.objectContaining({ to: 'noticepipe@example.test' }));
    const sent = email.mock.calls[0]![0] as { subject: string; text: string };
    expect(sent.text).toContain('2222');
    expect(sent.text).not.toContain('77772222');
    vi.restoreAllMocks();
  });

  it('tenants never reach each other', async () => {
    const id = await supplier('Tenant Pipe', '88880000');
    const approvalId = await requestChange(id, '88881111');
    const otherMgr = await h.identity([{ role: 'strata_manager' }], 1);
    expect((await as(otherMgr.token, 'GET', `/approvals/${approvalId}`)).statusCode).toBe(404); // B → A
    expect((await decide(otherMgr.token, approvalId, 'approve')).statusCode).toBe(404);
    const otherId = await supplier('Other Tenant Pipe', '12340000', 1);
    expect((await as(requester.token, 'PUT', `/suppliers/${otherId}/bank-details`, account('12349999'))).statusCode).toBe(404); // A → B
  });
});
