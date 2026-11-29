/**
 * QA audit 2026-11-29, fixed after sign-off from the repository owner ("Yes, fix both"):
 *  - QA-D11 / APISEC-44 segregation of duties: one person holding the accountant and manager roles created, coded,
 *    submitted and approved the same supplier invoice. Now whoever created or submitted it gets 403
 *    SECOND_APPROVER_REQUIRED; another approver still can approve, and rejecting is not restricted.
 *  - QA-D10 / APISEC-56: a manual receipt of 9,007,199,254,740,991 cents was accepted and posted. Receipts, sundry
 *    charges and supplier invoices are now limited to MAX_TRANSACTION_CENTS ($10,000,000.00, default not signed off).
 * Both cases failed on the earlier code (QA probes QA-356 and QA-368).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_TRANSACTION_CENTS } from '../../src/core/money-limits';
import { type Harness, startHarness } from '../support/api-harness';
import { seedFixtures } from '../support/fixtures';

let h: Harness;
const A: Record<string, string> = {};
let fund: string;
let account: string;

beforeAll(async () => {
  h = await startHarness({ tenants: 1 });
  await seedFixtures(h, 0, A, 'SoD');
  fund = (await h.call('GET', `/strata/schemes/${A.scheme}/funds`, { role: 'strata_manager' })).json().data.find((f: { type: string }) => f.type === 'admin').id;
  account = (await h.call('GET', `/strata/schemes/${A.scheme}/gl-accounts`, { role: 'strata_accountant' })).json().data.find((a: { code: string }) => a.code === '5200').id;
}, 180_000);
afterAll(async () => h?.close());

type Token = { token: string };
const as = (u: Token, method: 'GET' | 'POST', url: string, body?: unknown, headers?: Record<string, string>) => h.call(method, url, { token: u.token, body, headers });

/** Creates (as `creator`) and codes + submits (as `submitter`) a $500 invoice routed to the strata manager. */
async function submittedInvoice(creator: Token, submitter: Token) {
  const inv = await as(creator, 'POST', `/strata/schemes/${A.scheme}/invoices`, { supplierId: A.supplier, invoiceNo: `SOD-${randomUUID().slice(0, 8)}`, invoiceDate: '2026-11-21', amountCents: 50_000 });
  expect(inv.statusCode, inv.body).toBe(201);
  expect((await as(submitter, 'POST', `/strata/invoices/${inv.json().id}/code`, { fundId: fund, accountId: account })).statusCode).toBeLessThan(300);
  const submitted = await as(submitter, 'POST', `/strata/invoices/${inv.json().id}/submit`);
  expect(submitted.statusCode, submitted.body).toBeLessThan(300);
  return { invoiceId: inv.json().id as string, approvalId: submitted.json().approvalId as string };
}

describe('QA-D11: segregation of duties on supplier invoices', () => {
  it('the person who created and submitted an invoice cannot approve it; another manager can', async () => {
    const both = await h.identity([{ role: 'strata_accountant' }, { role: 'strata_manager' }]);
    const { invoiceId, approvalId } = await submittedInvoice(both, both);
    const own = await as(both, 'POST', `/approvals/${approvalId}/decision`, { decision: 'approve' });
    expect(own.statusCode, own.body).toBe(403);
    expect(own.json().code).toBe('SECOND_APPROVER_REQUIRED');
    // Nothing changed: still pending, invoice not approved.
    expect((await h.call('GET', `/approvals/${approvalId}`, { role: 'strata_manager' })).json().status).toBe('pending');
    const other = await h.identity([{ role: 'strata_manager' }]);
    const ok = await as(other, 'POST', `/approvals/${approvalId}/decision`, { decision: 'approve' });
    expect(ok.statusCode, ok.body).toBe(200);
    const list = (await h.call('GET', `/strata/schemes/${A.scheme}/invoices`, { role: 'strata_accountant' })).json().items as Array<{ id: string; status: string }>;
    expect(list.find((i) => i.id === invoiceId)?.status).toBe('approved');
  });

  it('the creator cannot approve even when a colleague submitted it', async () => {
    const creator = await h.identity([{ role: 'strata_accountant' }, { role: 'strata_manager' }]);
    const colleague = await h.identity([{ role: 'strata_accountant' }]);
    const { approvalId } = await submittedInvoice(creator, colleague);
    const r = await as(creator, 'POST', `/approvals/${approvalId}/decision`, { decision: 'approve' });
    expect(r.statusCode, r.body).toBe(403);
    expect(r.json().code).toBe('SECOND_APPROVER_REQUIRED');
  });

  it('the requester may still reject (withdraw) their own invoice', async () => {
    const both = await h.identity([{ role: 'strata_accountant' }, { role: 'strata_manager' }]);
    const { approvalId } = await submittedInvoice(both, both);
    const r = await as(both, 'POST', `/approvals/${approvalId}/decision`, { decision: 'reject', comment: 'entered twice' });
    expect(r.statusCode, r.body).toBe(200);
  });
});

describe('QA-D10: one transaction is at most MAX_TRANSACTION_CENTS', () => {
  const receipt = (amountCents: number) =>
    h.call('POST', '/strata/payments', { role: 'strata_accountant', body: { schemeId: A.scheme, lotId: A.lot, amount: { amountCents } }, headers: { 'idempotency-key': randomUUID() } });

  it('refuses a receipt above the limit (and 2^53-1) with 422 on /amount/amountCents; nothing is posted', async () => {
    const before = (await h.call('GET', `/strata/lots/${A.lot}/ledger`, { role: 'strata_manager' })).json().lines.length;
    for (const amountCents of [MAX_TRANSACTION_CENTS + 1, Number.MAX_SAFE_INTEGER]) {
      const r = await receipt(amountCents);
      expect(r.statusCode, r.body).toBe(422);
      expect(r.json().errors.map((e: { path: string }) => e.path)).toContain('/amount/amountCents');
    }
    expect((await h.call('GET', `/strata/lots/${A.lot}/ledger`, { role: 'strata_manager' })).json().lines.length).toBe(before);
  });

  it('accepts a receipt of exactly the limit', async () => {
    const r = await receipt(MAX_TRANSACTION_CENTS);
    expect(r.statusCode, r.body).toBe(201);
  });

  it('refuses a supplier invoice and a sundry charge above the limit', async () => {
    const inv = await h.call('POST', `/strata/schemes/${A.scheme}/invoices`, { role: 'strata_accountant', body: { supplierId: A.supplier, invoiceNo: 'SOD-BIG', invoiceDate: '2026-11-21', amountCents: MAX_TRANSACTION_CENTS + 1 } });
    expect(inv.statusCode, inv.body).toBe(422);
    const sundry = await h.call('POST', '/strata/charges', { role: 'strata_accountant', body: { schemeId: A.scheme, lotId: A.lot, description: 'big', amount: { amountCents: MAX_TRANSACTION_CENTS + 1 }, dueDate: '2026-12-31' }, headers: { 'idempotency-key': randomUUID() } });
    expect(sundry.statusCode, sundry.body).toBe(422);
    expect(sundry.json().errors.map((e: { path: string }) => e.path)).toContain('/amount/amountCents');
  });
});
