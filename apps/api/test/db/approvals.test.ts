/**
 * VX-010 acceptance: API-STATE-02 (decided twice → 409), RBAC-N06 (APPROVAL_LIMIT_EXCEEDED), RBAC-N16 (committee member
 * sees only their scheme's approvals), BR-FM-10 7-day expiry, approval.requested names the approvers.
 * VX-045 (variation part): FT-FM-15 cost above NTE blocks the WO until the client approves; approval resumes it;
 * rejection cancels it; RBAC-N07 / RBAC-N13 another client can neither see nor approve.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApprovalsService, type ApproverScope } from '../../src/common/approvals/approvals.service';
import { TenantTransaction } from '../../src/core/database';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let approvals: ApprovalsService;
let tenantTx: TenantTransaction;
let schemeA: string;
let schemeB: string;

const request = (input: { subjectType?: 'supplier_invoice' | 'variation'; amountCents: number; scope: ApproverScope; title?: string }) =>
  tenantTx.run(() => approvals.request({ subjectType: input.subjectType ?? 'supplier_invoice', subjectId: randomUUID(), amountCents: input.amountCents, title: input.title ?? 'Roof repair invoice', approverScope: input.scope }), { tenantId: h.tenants[0] });
const decide = (who: { token: string }, id: string, decision: 'approve' | 'reject', comment?: string) => h.call('POST', `/approvals/${id}/decision`, { token: who.token, body: { decision, comment } });

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  approvals = h.app.get(ApprovalsService);
  tenantTx = h.app.get(TenantTransaction);
  const mk = async (name: string) => {
    const res = await h.call('POST', '/strata/schemes', { role: 'tenant_admin', body: { name, registrationNo: `CTS ${name.length}${name.slice(0, 3)}`, jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-07-01' } });
    if (res.statusCode !== 201) throw new Error(`scheme: ${res.statusCode} ${res.body}`);
    return res.json().id as string;
  };
  schemeA = await mk('Harbour View');
  schemeB = await mk('Garden Terrace');
});
afterAll(async () => h?.close());

describe('approvals engine (VX-010)', () => {
  it('API-STATE-02: deciding an already-decided request returns 409; the requester and approvers are named in the event', async () => {
    const manager = await h.identity([{ role: 'strata_manager' }]);
    const a = await request({ amountCents: 120_000, scope: { roles: ['strata_manager'], scopeType: 'scheme', scopeId: schemeA } });
    expect(a.status).toBe('pending');
    const ev = (await asTenant(h.db, h.tenants[0]!, "SELECT payload FROM platform.outbox_events WHERE type = 'approval.requested' AND payload->>'approvalId' = $1", [a.id])).rows[0];
    expect(ev.payload.approverUserIds).toContain(manager.userId);
    const ok = await decide(manager, a.id, 'approve', 'Looks right');
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ status: 'approved', decidedBy: manager.userId, comment: 'Looks right' });
    const again = await decide(manager, a.id, 'reject');
    expect(again.statusCode).toBe(409);
    expect(again.json().code).toBe('INVALID_STATE_TRANSITION');
  });

  it('RBAC-N06: an accountant approving above their limit gets 403 APPROVAL_LIMIT_EXCEEDED; within the limit succeeds', async () => {
    const accountant = await h.identity([{ role: 'strata_accountant', approvalLimitCents: 100_000 }]);
    const big = await request({ amountCents: 250_000, scope: { roles: ['strata_accountant'], scopeType: 'scheme', scopeId: schemeA } });
    const res = await decide(accountant, big.id, 'approve');
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'APPROVAL_LIMIT_EXCEEDED' });
    expect((await decide(accountant, big.id, 'reject')).json().status).toBe('rejected'); // rejecting is not limited
    const small = await request({ amountCents: 80_000, scope: { roles: ['strata_accountant'], scopeType: 'scheme', scopeId: schemeA } });
    expect((await decide(accountant, small.id, 'approve')).json().status).toBe('approved');
  });

  it('RBAC-N16: a committee member sees and decides only their scheme’s approvals', async () => {
    const member = await h.identity([{ role: 'committee_member', scopeType: 'scheme', scopeId: schemeA }]);
    const mine = await request({ amountCents: 50_000, scope: { roles: ['committee_member'], scopeType: 'scheme', scopeId: schemeA }, title: 'Harbour View lift service' });
    const theirs = await request({ amountCents: 50_000, scope: { roles: ['committee_member'], scopeType: 'scheme', scopeId: schemeB }, title: 'Garden Terrace pool' });
    const list = (await h.call('GET', '/approvals?status=pending&mine=true', { token: member.token })).json().data.map((x: { id: string }) => x.id);
    expect(list).toContain(mine.id);
    expect(list).not.toContain(theirs.id);
    expect((await h.call('GET', `/approvals/${theirs.id}`, { token: member.token })).statusCode).toBe(404);
    expect((await decide(member, theirs.id, 'approve')).statusCode).toBe(404);
    expect((await decide(member, mine.id, 'approve')).json().status).toBe('approved');
    expect((await h.call('GET', `/approvals/${mine.id}`, { role: 'tenant_admin', tenant: 1 })).statusCode).toBe(404);
  });

  it('BR-FM-10: pending requests expire after 7 days and can no longer be decided', async () => {
    const manager = await h.identity([{ role: 'strata_manager' }]);
    const a = await request({ amountCents: 10_000, scope: { roles: ['strata_manager'], scopeType: 'tenant' } });
    const expired = await tenantTx.run(() => approvals.expireDue(new Date(Date.now() + 8 * 86_400_000)), { tenantId: h.tenants[0] });
    expect(expired).toBeGreaterThanOrEqual(1);
    expect((await h.call('GET', `/approvals/${a.id}`, { token: manager.token })).json().status).toBe('expired');
    expect((await decide(manager, a.id, 'approve')).statusCode).toBe(409);
    const ev = (await asTenant(h.db, h.tenants[0]!, "SELECT 1 FROM platform.outbox_events WHERE type = 'approval.expired' AND payload->>'approvalId' = $1", [a.id])).rowCount;
    expect(ev).toBe(1);
  });

  it('a user with no qualifying role is refused; unauthenticated is 401', async () => {
    const tech = await h.identity([{ role: 'technician' }]);
    const a = await request({ amountCents: 10_000, scope: { roles: ['strata_manager'], scopeType: 'tenant' } });
    expect((await decide(tech, a.id, 'approve')).statusCode).toBe(404); // not visible to them at all
    expect((await h.app.inject({ method: 'GET', url: '/api/v1/approvals' })).statusCode).toBe(401);
  });
});

describe('FM variation approvals (VX-045, FT-FM-15)', () => {
  let clientA: string;
  let clientB: string;
  let property: string;
  beforeAll(async () => {
    const fm = (method: 'POST', url: string, body: unknown) => h.call(method, url, { role: 'fm_manager', body });
    clientA = (await fm('POST', '/fm/clients', { name: 'Acme Care Group' })).json().id;
    clientB = (await fm('POST', '/fm/clients', { name: 'Other Client' })).json().id;
    property = (await fm('POST', '/fm/properties', { name: 'Acme Care Northside', clientId: clientA })).json().id;
  });

  const newWo = async () =>
    (await h.call('POST', '/fm/work-orders', { role: 'fm_coordinator', body: { propertyId: property, priority: 'P3', category: 'hvac', description: 'Replace compressor', nte: { amountCents: 50_000 } } })).json();
  const variation = (id: string, cents: number) => h.call('POST', `/fm/work-orders/${id}/approval-requests`, { role: 'fm_coordinator', body: { costEstimate: { amountCents: cents }, reason: 'Compressor is seized' } });

  it('a cost above NTE blocks the work order until the client approves; approval resumes it with the new NTE', async () => {
    const wo = await newWo();
    const below = await variation(wo.id, 40_000);
    expect(below.statusCode).toBe(422);
    const res = await variation(wo.id, 80_000);
    expect(res.statusCode).toBe(201);
    const { workOrder, approval } = res.json();
    expect(workOrder.status).toBe('awaiting_approval');
    expect(approval).toMatchObject({ subjectType: 'variation', status: 'pending', amount: { amountCents: 80_000 } });
    expect((await variation(wo.id, 90_000)).statusCode).toBe(409);
    // the work order cannot be assigned while it waits
    expect((await h.call('POST', `/fm/work-orders/${wo.id}/transitions`, { role: 'fm_coordinator', body: { to: 'new', clientEventId: randomUUID() } })).statusCode).toBe(409);

    const otherClient = await h.identity([{ role: 'fm_client', scopeType: 'client', scopeId: clientB }]);
    expect((await h.call('GET', `/approvals/${approval.id}`, { token: otherClient.token })).statusCode).toBe(404); // RBAC-N13
    expect((await decide(otherClient, approval.id, 'approve')).statusCode).toBe(404);
    expect((await h.call('GET', `/fm/work-orders/${wo.id}`, { token: otherClient.token })).statusCode).toBe(404); // RBAC-N07

    const client = await h.identity([{ role: 'fm_client', scopeType: 'client', scopeId: clientA }]);
    expect((await h.call('GET', '/approvals?mine=true', { token: client.token })).json().data.map((a: { id: string }) => a.id)).toContain(approval.id);
    expect((await decide(client, approval.id, 'approve')).json().status).toBe('approved');
    const after = (await h.call('GET', `/fm/work-orders/${wo.id}`, { role: 'fm_coordinator' })).json();
    expect(after).toMatchObject({ status: 'new', nte: { amountCents: 80_000 } });
  });

  it('a rejected variation cancels the work order', async () => {
    const wo = await newWo();
    const { approval } = (await variation(wo.id, 70_000)).json();
    const client = await h.identity([{ role: 'fm_client', scopeType: 'client', scopeId: clientA }]);
    expect((await decide(client, approval.id, 'reject', 'Too expensive — re-quote')).json().status).toBe('rejected');
    expect((await h.call('GET', `/fm/work-orders/${wo.id}`, { role: 'fm_coordinator' })).json().status).toBe('cancelled');
  });
});
