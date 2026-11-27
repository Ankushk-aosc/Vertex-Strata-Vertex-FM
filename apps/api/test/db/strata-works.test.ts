/**
 * BACKEND_AUDIT M2 (Strata Works, WF-10, FR-ST-18) against real Postgres and the approvals engine:
 *  - quote request → quotes compared → accepted → works order (approved amount = quote total inc GST) → issued →
 *    accepted and completed by the contractor → invoiced → closed; the other quotes are declined;
 *  - BR-ST-17: above the threshold an acceptance needs two received quotes (422 QUOTES_REQUIRED);
 *  - above the committee threshold the acceptance goes to the committee: approve awards it, reject declines that quote;
 *  - BR-SUP-01: non-compliant suppliers cannot be invited or quoted; expired quotes cannot be accepted;
 *  - an awarded works order lets its invoice auto-approve (BR-ST-14), so the approved amount is real;
 *  - a contractor sees and moves only its own supplier's orders, and only accept / complete;
 *  - scheme scope and tenant isolation (A → A allowed, A → B and B → A 404).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let t0: string;
const mgr = (method: 'GET' | 'POST', url: string, body?: unknown, tenant = 0) => h.call(method, url, { role: 'strata_manager', body, tenant });
const q = (text: string, params: unknown[] = []) => asTenant(h.db, t0, text, params);

async function scheme(name: string, tenant = 0) {
  const s = (await h.call('POST', '/strata/schemes', { role: 'strata_manager', tenant, body: { name, registrationNo: `SP-${Math.floor(10000 + Math.random() * 89999)}`, jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' } })).json();
  return s.id as string;
}

async function supplier(name: string, opts: { compliant?: boolean; tenant?: number } = {}) {
  const s = (await h.call('POST', '/suppliers', { role: 'fm_manager', tenant: opts.tenant ?? 0, body: { name, trades: ['plumbing'] } })).json();
  // Compliance records and their review are VX-042's; here the computed status is set directly (as in strata-invoices).
  if (opts.compliant !== false) await asTenant(h.db, h.tenants[opts.tenant ?? 0]!, "UPDATE common.suppliers SET compliance_status = 'compliant' WHERE id = $1", [s.id]);
  return s.id as string;
}

async function request(schemeId: string, supplierIds: string[], extra: Record<string, unknown> = {}) {
  const res = await mgr('POST', `/strata/schemes/${schemeId}/quote-requests`, { title: 'Repaint stairwell', scope: 'Prepare and repaint stairwell A, levels 1–4', supplierIds, ...extra });
  expect(res.statusCode, res.body).toBe(201);
  return res.json();
}
const quote = (requestId: string, body: Record<string, unknown>) => mgr('POST', `/strata/quote-requests/${requestId}/quotes`, body);
const accept = (quoteId: string, tenant = 0) => mgr('POST', `/strata/quotes/${quoteId}/accept`, undefined, tenant);
const move = (id: string, to: string, opts: { role?: string; token?: string } = { role: 'strata_manager' }) => h.call('POST', `/strata/work-orders/${id}/transitions`, { ...opts, body: { to } });

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  t0 = h.tenants[0]!;
});
afterAll(async () => h?.close());

describe('Strata Works (M2)', () => {
  it('runs request → quotes → award → works order → issue → contractor accept/complete → invoiced → closed', async () => {
    const s = await scheme('Works One');
    const [a, b] = [await supplier('Brush & Co'), await supplier('Roller Bros')];
    const req = await request(s, [a, b], { estimateCents: 300_000, dueDate: '2027-01-31' });
    expect(req).toMatchObject({ status: 'open', estimate: { amountCents: 300_000, currency: 'AUD' } });
    expect(req.quotes.map((x: { status: string }) => x.status)).toEqual(['invited', 'invited']);

    const qa = await quote(req.id, { supplierId: a, amountCents: 200_000, gstCents: 20_000, validUntil: '2099-12-31' });
    expect(qa.statusCode).toBe(201);
    expect(qa.json()).toMatchObject({ status: 'received', amount: { amountCents: 200_000 }, gst: { amountCents: 20_000 }, total: { amountCents: 220_000 }, supplierName: 'Brush & Co' });
    const detail = (await mgr('GET', `/strata/quote-requests/${req.id}`)).json();
    expect(detail.rules).toMatchObject({ quotesReceived: 1, quotesRequired: 1 });
    expect((await mgr('GET', `/strata/schemes/${s}/quote-requests`)).json().data[0]).toMatchObject({ id: req.id, quotesReceived: 1, suppliersInvited: 2 });

    const awarded = await accept(qa.json().id);
    expect(awarded.statusCode, awarded.body).toBe(200);
    expect(awarded.json()).toMatchObject({ status: 'awarded', approvalId: null, workOrder: { status: 'draft', supplierId: a, approvedAmount: { amountCents: 220_000 }, number: expect.stringMatching(/^SWO-\d{6}$/) } });
    const wo = awarded.json().workOrder;
    const after = (await mgr('GET', `/strata/quote-requests/${req.id}`)).json();
    expect(after.status).toBe('awarded');
    expect(Object.fromEntries(after.quotes.map((x: { supplierId: string; status: string }) => [x.supplierId, x.status]))).toEqual({ [a]: 'accepted', [b]: 'declined' });
    expect((await q("SELECT count(*)::int AS n FROM platform.audit_events WHERE entity_id = $1 AND action = 'strata.quote.accepted'", [qa.json().id])).rows[0].n).toBe(1);

    expect((await move(wo.id, 'issued')).json().status).toBe('issued');
    const contractor = await h.identity([{ role: 'contractor', scopeType: 'supplier', scopeId: a }]);
    expect((await h.call('GET', '/strata/work-orders', { token: contractor.token })).json().data.map((w: { id: string }) => w.id)).toEqual([wo.id]);
    expect((await move(wo.id, 'accepted', { token: contractor.token })).json().status).toBe('accepted');
    expect((await move(wo.id, 'completed', { token: contractor.token })).json().status).toBe('completed');
    expect((await move(wo.id, 'closed', { token: contractor.token })).statusCode).toBe(403);
    expect((await move(wo.id, 'invoiced')).json().status).toBe('invoiced');
    expect((await move(wo.id, 'issued')).statusCode).toBe(409);
    expect((await move(wo.id, 'closed')).json().status).toBe('closed');
  });

  it('BR-ST-17: above the threshold acceptance needs two received quotes; above the committee threshold it needs the committee', async () => {
    const s = await scheme('Works Two');
    const [a, b] = [await supplier('Big Roof Co'), await supplier('Top Roof Co')];
    const req = await request(s, [a, b], { estimateCents: 800_000 });
    const qa = (await quote(req.id, { supplierId: a, amountCents: 600_000, gstCents: 60_000 })).json();
    const one = await accept(qa.id);
    expect(one.statusCode).toBe(422);
    expect(one.json().errors[0]).toMatchObject({ path: '/quotes', code: 'QUOTES_REQUIRED' });

    const qb = (await quote(req.id, { supplierId: b, amountCents: 700_000, gstCents: 70_000 })).json();
    const pending = await accept(qa.id);
    expect(pending.json()).toMatchObject({ status: 'pending_approval', workOrder: null, quote: { status: 'pending_approval' } });
    // a second acceptance while one awaits the committee is refused
    expect((await accept(qb.id)).statusCode).toBe(409);
    // the strata manager is not the approver; a committee member of the scheme is
    expect((await h.call('POST', `/approvals/${pending.json().approvalId}/decision`, { role: 'strata_manager', body: { decision: 'approve' } })).statusCode).toBe(403);
    const member = await h.identity([{ role: 'committee_member', scopeType: 'scheme', scopeId: s }]);
    expect((await h.call('POST', `/approvals/${pending.json().approvalId}/decision`, { token: member.token, body: { decision: 'approve' } })).statusCode).toBe(200);
    const wo = (await mgr('GET', `/strata/work-orders?schemeId=${s}`)).json().data;
    expect(wo).toEqual([expect.objectContaining({ quoteId: qa.id, approvedAmount: { amountCents: 660_000, currency: 'AUD' }, status: 'draft' })]);
    expect((await mgr('GET', `/strata/quote-requests/${req.id}`)).json().status).toBe('awarded');
  });

  it('a committee rejection declines that quote and leaves the request open', async () => {
    const s = await scheme('Works Three');
    const [a, b] = [await supplier('Lift One'), await supplier('Lift Two')];
    const req = await request(s, [a, b]);
    const qa = (await quote(req.id, { supplierId: a, amountCents: 900_000 })).json();
    await quote(req.id, { supplierId: b, amountCents: 950_000 });
    const pending = (await accept(qa.id)).json();
    const member = await h.identity([{ role: 'committee_member', scopeType: 'scheme', scopeId: s }]);
    expect((await h.call('POST', `/approvals/${pending.approvalId}/decision`, { token: member.token, body: { decision: 'reject' } })).statusCode).toBe(200);
    const after = (await mgr('GET', `/strata/quote-requests/${req.id}`)).json();
    expect(after.status).toBe('open');
    expect(after.quotes.find((x: { id: string }) => x.id === qa.id).status).toBe('declined');
    expect((await mgr('GET', `/strata/work-orders?schemeId=${s}`)).json().data).toEqual([]);
  });

  it('BR-SUP-01 and validity: non-compliant suppliers cannot be invited or quoted; an expired quote cannot be accepted', async () => {
    const s = await scheme('Works Four');
    const ok = await supplier('Good Standing');
    const bad = await supplier('Lapsed Cover', { compliant: false });
    const refused = await mgr('POST', `/strata/schemes/${s}/quote-requests`, { title: 'Gutters', scope: 'Clean gutters', supplierIds: [ok, bad] });
    expect(refused.statusCode).toBe(422);
    expect(refused.json().errors).toEqual([expect.objectContaining({ path: '/supplierIds/1', code: 'SUPPLIER_NON_COMPLIANT' })]);
    const req = await request(s, [ok]);
    expect((await quote(req.id, { supplierId: bad, amountCents: 1000 })).statusCode).toBe(422);
    const stale = (await quote(req.id, { supplierId: ok, amountCents: 50_000, validUntil: '2020-01-31' })).json();
    const res = await accept(stale.id);
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('QUOTE_EXPIRED');
    expect((await quote(req.id, { supplierId: ok, amountCents: 10, gstCents: 11 })).statusCode).toBe(422);
    // cancelling withdraws the open quotes
    expect((await mgr('POST', `/strata/quote-requests/${req.id}/cancel`)).json()).toMatchObject({ status: 'cancelled', quotes: [expect.objectContaining({ status: 'withdrawn' })] });
    expect((await accept(stale.id)).statusCode).toBe(409);
  });

  it('an awarded works order lets its invoice auto-approve (BR-ST-14)', async () => {
    const s = await scheme('Works Five');
    const sup = await supplier('Gate Fixers');
    const req = await request(s, [sup], { estimateCents: 90_000 });
    const qa = (await quote(req.id, { supplierId: sup, amountCents: 80_000, gstCents: 8_000 })).json();
    const wo = (await accept(qa.id)).json().workOrder;
    await move(wo.id, 'issued');
    await move(wo.id, 'accepted');
    await move(wo.id, 'completed');

    const acct = (method: 'GET' | 'POST', url: string, body?: unknown) => h.call(method, url, { role: 'strata_accountant', body });
    const fund = (await mgr('GET', `/strata/schemes/${s}/funds`)).json().data.find((f: { type: string }) => f.type === 'admin');
    const repairs = ((await acct('GET', `/strata/schemes/${s}/gl-accounts`)).json().data as Array<{ id: string; code: string }>).find((x) => x.code === '5200')!;
    const inv = (await acct('POST', `/strata/schemes/${s}/invoices`, { supplierId: sup, invoiceNo: 'GF-1', invoiceDate: '2026-11-20', amountCents: 88_000, gstCents: 8_000 })).json();
    expect((await acct('POST', `/strata/invoices/${inv.id}/code`, { fundId: fund.id, accountId: repairs.id, workOrderId: wo.id })).statusCode).toBe(201);
    expect((await acct('POST', `/strata/invoices/${inv.id}/submit`)).json()).toMatchObject({ status: 'approved', route: 'auto', approvalId: null });
  });

  it('contractors see only their own orders; scheme scope and tenant isolation hold', async () => {
    const s = await scheme('Works Six');
    const other = await scheme('Works Seven');
    const [a, b] = [await supplier('Alpha Trades'), await supplier('Beta Trades')];
    const req = await request(s, [a]);
    const wo = (await accept((await quote(req.id, { supplierId: a, amountCents: 40_000 })).json().id)).json().workOrder;
    await move(wo.id, 'issued');

    const contractorB = await h.identity([{ role: 'contractor', scopeType: 'supplier', scopeId: b }]);
    expect((await h.call('GET', `/strata/work-orders/${wo.id}`, { token: contractorB.token })).statusCode).toBe(404);
    expect((await move(wo.id, 'accepted', { token: contractorB.token })).statusCode).toBe(404);
    expect((await h.call('GET', '/strata/work-orders', { token: contractorB.token })).json().data).toEqual([]);
    // a contractor cannot raise or read quote requests (scheme routes are staff-only)
    expect((await h.call('GET', `/strata/quote-requests/${req.id}`, { token: contractorB.token })).statusCode).toBe(404);

    // a manager scoped to another scheme does not reach this one
    const scoped = await h.identity([{ role: 'strata_manager', scopeType: 'scheme', scopeId: other }]);
    expect((await h.call('GET', `/strata/quote-requests/${req.id}`, { token: scoped.token })).statusCode).toBe(404);
    expect((await h.call('GET', `/strata/work-orders/${wo.id}`, { token: scoped.token })).statusCode).toBe(404);
    expect((await h.call('GET', `/strata/work-orders?schemeId=${s}`, { token: scoped.token })).json().data).toEqual([]);

    // tenant B → A: 404; A → A: 200
    expect((await mgr('GET', `/strata/quote-requests/${req.id}`, undefined, 1)).statusCode).toBe(404);
    expect((await mgr('GET', `/strata/work-orders/${wo.id}`, undefined, 1)).statusCode).toBe(404);
    expect((await move(wo.id, 'cancelled', { role: 'strata_manager', token: undefined })).statusCode).toBe(200);
    // tenant A → B: B's request is invisible to A
    const sB = await scheme('Other Tenant Works', 1);
    const supB = await supplier('Tenant B Trades', { tenant: 1 });
    const reqB = (await h.call('POST', `/strata/schemes/${sB}/quote-requests`, { role: 'strata_manager', tenant: 1, body: { title: 'B job', scope: 'B scope', supplierIds: [supB] } })).json();
    expect((await mgr('GET', `/strata/quote-requests/${reqB.id}`)).statusCode).toBe(404);
    expect((await mgr('POST', `/strata/schemes/${sB}/quote-requests`, { title: 'x', scope: 'y', supplierIds: [a] })).statusCode).toBe(404);
    // and at the database: tenant A's session cannot read tenant B's rows (forced RLS)
    expect((await q('SELECT count(*)::int AS n FROM strata.quote_requests WHERE id = $1', [reqB.id])).rows[0].n).toBe(0);
  });
});
