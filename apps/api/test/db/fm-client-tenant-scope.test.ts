/**
 * fm_client with a tenant-wide assignment (BRD SF-14 pattern, FM side). RBAC.md gives fm_client "R(scope)": its own
 * client's (or property's) assets, work orders, analytics and variation approvals. A user is tied to a client only by a
 * role assignment scoped to that client; nothing else links a user to fm.clients. Invites default scopeType to
 * "tenant", and scopeOf / the approvals engine read a tenant-wide fm_client as every client of the tenant.
 * Now (INFERRED, not signed off) a tenant-wide fm_client assignment reaches no client: it sees no work orders, assets,
 * analytics or portal requests, raises no requests and approves no variations; inviting an fm_client needs a client
 * or property scope (422). Client- and property-scoped fm_clients are unchanged. Tenant isolation A → B and B → A.
 * The tenant-wide cases failed on the earlier code.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApprovalsService } from '../../src/common/approvals/approvals.service';
import { TenantTransaction } from '../../src/core/database';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
type Method = 'GET' | 'POST';
const mgr = (method: Method, url: string, body?: unknown, tenant = 0) => h.call(method, url, { role: 'fm_manager', body, tenant });
const as = (token: string, method: Method, url: string, body?: unknown) => h.call(method, url, { token, body });

let clientC: string;
let propA: string; // client C
let propB: string; // client D
let assetA: string;
let woA: string;
let woB: string;
let wide: string; // fm_client, tenant-wide
let scoped: string; // fm_client scoped to client C
let wideUser: string;
let scopedUser: string;

const variation = (clientId: string, tenant = 0) =>
  h.app.get(TenantTransaction).run(
    () => h.app.get(ApprovalsService).request({ subjectType: 'variation', subjectId: randomUUID(), amountCents: 90_000, title: 'Variation', approverScope: { roles: ['fm_client'], scopeType: 'client', scopeId: clientId } }),
    { tenantId: h.tenants[tenant] },
  );
const woIds = async (token: string) => {
  const r = await as(token, 'GET', '/fm/work-orders?limit=100');
  expect(r.statusCode, r.body).toBe(200);
  return (r.json().data as Array<{ id: string }>).map((w) => w.id);
};

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  clientC = (await mgr('POST', '/fm/clients', { name: 'Client C' })).json().id;
  const clientD = (await mgr('POST', '/fm/clients', { name: 'Client D' })).json().id;
  propA = (await mgr('POST', '/fm/properties', { name: 'Prop A', clientId: clientC })).json().id;
  propB = (await mgr('POST', '/fm/properties', { name: 'Prop B', clientId: clientD })).json().id;
  const type = (await mgr('POST', '/fm/asset-types', { name: 'Chiller', category: 'HVAC', defaultUsefulLifeYears: 20 })).json().id;
  const asset = await mgr('POST', '/fm/assets', { propertyId: propA, assetTypeId: type, code: 'CH-1', name: 'Chiller 1' });
  expect(asset.statusCode, asset.body).toBe(201);
  assetA = asset.json().id;
  const wo = async (propertyId: string) => {
    const r = await h.call('POST', '/fm/work-orders', { role: 'fm_coordinator', body: { propertyId, priority: 'P2', category: 'plumbing', description: 'Leak' } });
    expect(r.statusCode, r.body).toBe(201);
    return r.json().id as string;
  };
  [woA, woB] = [await wo(propA), await wo(propB)];
  const w = await h.identity([{ role: 'fm_client' }]);
  const sc = await h.identity([{ role: 'fm_client', scopeType: 'client', scopeId: clientC }]);
  [wide, wideUser, scoped, scopedUser] = [w.token, w.userId, sc.token, sc.userId];
});
afterAll(async () => h?.close());

describe('tenant-wide fm_client reaches no client', () => {
  it('sees no work orders, assets or analytics; a client-scoped fm_client sees its own client only', async () => {
    expect(await woIds(wide)).toEqual([]);
    expect((await as(wide, 'GET', `/fm/work-orders/${woA}`)).statusCode).toBe(404);
    expect((await as(wide, 'GET', `/fm/assets/${assetA}`)).statusCode).toBe(404);
    const ids = await woIds(scoped);
    expect(ids).toContain(woA);
    expect(ids).not.toContain(woB);
    expect((await as(scoped, 'GET', `/fm/assets/${assetA}`)).statusCode).toBe(200);
    const an = await as(wide, 'GET', '/fm/analytics');
    expect(an.statusCode, an.body).toBe(200);
    expect(JSON.stringify(an.json())).not.toContain('Prop A');
  });

  it('raises no requests and lists none', async () => {
    const r = await as(wide, 'POST', '/fm/portal/requests', { propertyId: propA, category: 'cleaning', description: 'Spill' });
    expect(r.statusCode, r.body).toBe(422);
    expect(r.json().errors[0]).toMatchObject({ path: '/propertyId', code: 'NOT_FOUND' });
    await h.call('POST', '/fm/service-requests', { role: 'fm_coordinator', body: { propertyId: propA, category: 'cleaning', description: 'Staff-raised' } });
    expect((await as(wide, 'GET', '/fm/portal/requests')).json().data).toEqual([]);
    expect((await as(scoped, 'GET', '/fm/portal/requests')).json().data.length).toBeGreaterThan(0);
  });

  it("approves no client's variation and is not told about it; the client-scoped fm_client is its approver", async () => {
    const v = await variation(clientC);
    expect((await as(wide, 'GET', `/approvals/${v.id}`)).statusCode).toBe(404);
    expect((await as(wide, 'POST', `/approvals/${v.id}/decision`, { decision: 'approve' })).statusCode).toBe(404);
    expect((await as(wide, 'GET', '/approvals?status=pending')).json().data.map((x: { id: string }) => x.id)).not.toContain(v.id);
    // (deciding runs the variation handler, which needs a real work order: the FT-FM-15 flow in approvals.test.ts)
    expect((await as(scoped, 'GET', `/approvals/${v.id}`)).statusCode).toBe(200);
    expect((await as(scoped, 'GET', '/approvals?status=pending&mine=true')).json().data.map((x: { id: string }) => x.id)).toContain(v.id);
    const recipients = (await asTenant(h.db, h.tenants[0]!, "SELECT payload FROM platform.outbox_events WHERE type = 'approval.requested' AND payload->>'approvalId' = $1", [v.id])).rows[0].payload.approverUserIds as string[];
    expect(recipients).toContain(scopedUser);
    expect(recipients).not.toContain(wideUser);
  });

  it('an fm_client invite needs a client or property scope', async () => {
    const invite = (scope: Record<string, unknown>) =>
      h.call('POST', '/identity/invites', { role: 'tenant_admin', body: { email: `c-${randomUUID().slice(0, 8)}@example.test`, name: 'Cleo', roles: [{ role: 'fm_client', ...scope }] } });
    const bad = await invite({});
    expect(bad.statusCode, bad.body).toBe(422);
    expect(bad.json().errors[0]).toMatchObject({ path: '/roles/0/scopeType' });
    expect((await invite({ scopeType: 'client', scopeId: clientC })).statusCode).toBe(201);
  });

  it('tenants never reach each other', async () => {
    const otherClient = (await mgr('POST', '/fm/clients', { name: 'Other' }, 1)).json().id;
    const otherProp = (await mgr('POST', '/fm/properties', { name: 'Other prop', clientId: otherClient }, 1)).json().id;
    const otherWo = (await h.call('POST', '/fm/work-orders', { role: 'fm_coordinator', tenant: 1, body: { propertyId: otherProp, priority: 'P2', category: 'plumbing', description: 'x' } })).json().id;
    expect(await woIds(scoped)).not.toContain(otherWo); // A → B
    const scopedB = (await h.identity([{ role: 'fm_client', scopeType: 'client', scopeId: otherClient }], 1)).token;
    expect(await woIds(scopedB)).toEqual([otherWo]); // B → B only
    expect((await as(scopedB, 'GET', `/fm/work-orders/${woA}`)).statusCode).toBe(404); // B → A
  });
});
