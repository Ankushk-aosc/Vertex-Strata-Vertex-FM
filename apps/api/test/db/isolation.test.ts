/**
 * VX-007 acceptance: tenant isolation and RBAC scope (docs/12-testing/SECURITY_TESTS.md TEN, RBAC.md RBAC-N).
 *  TEN-01  generated over every GET route with an :id — tenant A asking for tenant B's ids gets 404.
 *  TEN-02  every list route as tenant A never returns a tenant B id.
 *  RBAC-N01 an owner asking for another lot's ledger in the same scheme gets 404.
 *  Scope: scheme-scoped staff, client-scoped fm_client. RBAC-N04 (work orders) is covered in work-orders.test.ts (VX-043).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GRANTS } from '../../src/auth/rbac/catalog.generated';
import { listRoutes } from '../../src/auth/rbac/route-coverage';
import { type Harness, startHarness } from '../support/api-harness';
import { seedFixtures } from '../support/fixtures';
import { asTenant } from '../support/test-issuer';

let h: Harness;
const B: Record<string, string> = {};
const A: Record<string, string> = {};

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  await seedFixtures(h, 0, A, 'T1');
  await seedFixtures(h, 1, B, 'T2'); // look-alike names on purpose (SEED_DATA.md: T2 has a "Harbour View")
  // SEC-19: GET /identity/members/:membershipId. Any membership of tenant B (the fixtures' users).
  B.membership = (await asTenant(h.db, h.tenants[1]!, 'SELECT id FROM platform.memberships ORDER BY created_at LIMIT 1')).rows[0]!.id as string;
  // FX-07 and TD-01: one inspection and one term deposit of tenant B, made through the API.
  const asB = (role: string, method: 'POST', url: string, body: unknown) => h.call(method, url, { role, tenant: 1, body, headers: { 'idempotency-key': randomUUID() } });
  const tpl = await asB('fm_manager', 'POST', '/fm/inspection-templates', { name: 'T2 check', items: [{ label: 'Item' }] });
  const ins = await asB('fm_manager', 'POST', '/fm/inspections', { propertyId: B.property, templateId: tpl.json().id });
  expect(ins.statusCode, ins.body).toBe(201);
  B.inspection = ins.json().id as string;
  const day = new Date().toISOString().slice(0, 10);
  const receipt = await asB('strata_accountant', 'POST', '/strata/payments', { schemeId: B.scheme, lotId: B.lot, amount: { amountCents: 100_000 }, receivedAt: day });
  expect(receipt.statusCode, receipt.body).toBe(201);
  const td = await asB('strata_accountant', 'POST', `/strata/schemes/${B.scheme}/term-deposits`, { fund: 'admin', bank: 'NAB', accountRef: 'T2-TD', principal: { amountCents: 50_000 }, rateBps: 400, placedOn: day, maturesOn: new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10) });
  expect(td.statusCode, td.body).toBe(201);
  B.termDeposit = td.json().id as string;
});
afterAll(async () => h?.close());

/** The resource an :id belongs to, from the path segment before it. Unknown segments fail the coverage check. */
const SEGMENT: Record<string, string> = { schemes: 'scheme', lots: 'lot', contacts: 'contact', properties: 'property', locations: 'location', assets: 'asset', 'asset-plans': 'assetPlan', 'maintenance-plans': 'maintenancePlan', suppliers: 'supplier', documents: 'document', ownerships: 'ownership', 'work-orders': 'workOrder', 'service-requests': 'request', requests: 'request', notifications: 'notification', tasks: 'task', approvals: 'approval', budgets: 'budget', 'quote-requests': 'quoteRequest', meetings: 'meeting', motions: 'motion', campaigns: 'campaign', 'insurance-policies': 'insurancePolicy', 'compliance-items': 'complianceItem', 'payment-batches': 'paymentBatch', technicians: 'technician', 'levy-runs': 'levyRun', 'levy-notices': 'levyNotice', 'bank-accounts': 'bankAccount', conversations: 'conversation', members: 'membership', 'sla-policies': 'slaPolicy', inspections: 'inspection', 'term-deposits': 'termDeposit' };
/** A role holding the route's permission with full access, so a 404 proves isolation rather than a missing permission. */
function roleFor(permission?: string): string {
  const roles = Object.entries(GRANTS as Record<string, Record<string, { access: string }>>);
  return (
    roles.find(([r, g]) => r === 'tenant_admin' && g[permission ?? '']?.access === 'full')?.[0] ??
    roles.find(([, g]) => g[permission ?? '']?.access === 'full')?.[0] ??
    // permissions granted only as "own" (e.g. strata.vote.cast): a role that holds them at all
    roles.find(([, g]) => g[permission ?? ''])?.[0] ??
    'tenant_admin'
  );
}
const EXTRA_QUERY: Record<string, (ids: Record<string, string>) => string> = {
  '/suppliers/:id/assignability': (ids) => `?propertyId=${ids.property}&date=2026-12-01`,
};

describe('TEN-01: GET by id across tenants (generated over every route)', () => {
  it('every GET /…/:id route returns 404 for another tenant’s id, and every such route is covered', async () => {
    // /pay/:token is public and bearer-token scoped by design; /platform/tenants/:id is platform_admin cross-tenant by design (TENANCY.md).
    const routes = listRoutes(h.app).filter((r) => r.method === 'GET' && r.path.includes('/:') && !r.path.startsWith('/pay/') && !r.path.startsWith('/platform/tenants/'));
    expect(routes.length).toBeGreaterThan(10);
    const unmapped: string[] = [];
    const leaks: string[] = [];
    for (const r of routes) {
      const params = [...r.path.matchAll(/([a-z-]+)\/:(\w+)/g)];
      let url = r.path;
      let mapped = true;
      for (const [, seg, name] of params) {
        // /strata/work-orders/:id is a strata works order, not the FM work order with the same segment name.
        const kind = r.path.startsWith('/strata/work-orders/') && seg === 'work-orders' ? 'strataWorkOrder' : SEGMENT[seg!];
        if (!kind || !B[kind]) {
          mapped = false;
          break;
        }
        url = url.replace(`:${name}`, B[kind]!);
      }
      if (!mapped) {
        unmapped.push(r.path);
        continue;
      }
      url += EXTRA_QUERY[r.path]?.(B) ?? '';
      const res = await h.call('GET', url, { role: roleFor(r.permission), tenant: 0 });
      if (res.statusCode !== 404) leaks.push(`${r.path} (${roleFor(r.permission)}) → ${res.statusCode}`);
    }
    expect(unmapped).toEqual([]);
    expect(leaks).toEqual([]);
    // sanity: the same routes work for the owning tenant
    expect((await h.call('GET', `/strata/schemes/${B.scheme}`, { role: 'tenant_admin', tenant: 1 })).statusCode).toBe(200);
  });
});

describe('TEN-02: list endpoints never include another tenant’s rows', () => {
  it('no list route returns a tenant B id to tenant A', async () => {
    // SSE streams never complete; /notifications/stream is checked for isolation in notifications.test.ts.
    const lists = listRoutes(h.app).filter((r) => r.method === 'GET' && !r.path.includes('/:') && r.path !== '/health' && !r.path.endsWith('/stream'));
    const queries: Record<string, string> = { '/documents': `?entityType=scheme&entityId=${B.scheme}` };
    const bIds = Object.values(B);
    const problems: string[] = [];
    for (const r of lists) {
      const res = await h.call('GET', r.path + (queries[r.path] ?? ''), { role: roleFor(r.permission), tenant: 0 });
      if (res.statusCode >= 500) problems.push(`${r.path} → ${res.statusCode}`);
      for (const id of bIds) if (res.body.includes(id)) problems.push(`${r.path} leaks ${id}`);
    }
    expect(problems).toEqual([]);
    // and tenant B's own lists do contain them
    expect((await h.call('GET', '/strata/schemes', { role: 'tenant_admin', tenant: 1 })).body).toContain(B.scheme);
  });
});

describe('RBAC scope (RBAC.md model)', () => {
  it('RBAC-N01: an owner gets their own lot ledger (200) but 404 for another lot in the same scheme', async () => {
    const owner = await h.identity([{ role: 'owner' }]); // tenant-scoped owner: "O(lot)" ⇒ only lots owned via their contact
    const t = h.tenants[0]!;
    await asTenant(h.db, t, 'UPDATE platform.contacts SET user_id = $1 WHERE id = $2', [owner.userId, A.contact]);
    expect((await h.call('GET', `/strata/lots/${A.lot}/ledger`, { token: owner.token })).statusCode).toBe(200);
    expect((await h.call('GET', `/strata/lots/${A.lot2}/ledger`, { token: owner.token })).statusCode).toBe(404);
    expect((await h.call('GET', `/strata/lots/${A.lot2}`, { token: owner.token })).statusCode).toBe(404);
    // the owner sees their scheme (R(scheme)) but not other schemes
    const schemes = (await h.call('GET', '/strata/schemes', { token: owner.token })).json().data.map((s: { id: string }) => s.id);
    expect(schemes).toEqual([A.scheme]);
    const lots = (await h.call('GET', `/strata/schemes/${A.scheme}/lots`, { token: owner.token })).json().data.map((l: { id: string }) => l.id);
    expect(lots).toEqual([A.lot]);
  });

  it('a scheme-scoped strata manager reaches only that scheme', async () => {
    const other = (await h.call('POST', '/strata/schemes', { role: 'tenant_admin', body: { name: 'Other', registrationNo: 'SP 1', jurisdiction: 'AU-NSW', address: {}, levyFrequency: 'monthly', firstDueDate: '2026-07-01' } })).json().id;
    const mgr = await h.identity([{ role: 'strata_manager', scopeType: 'scheme', scopeId: A.scheme }]);
    expect((await h.call('GET', `/strata/schemes/${A.scheme}`, { token: mgr.token })).statusCode).toBe(200);
    expect((await h.call('GET', `/strata/schemes/${other}`, { token: mgr.token })).statusCode).toBe(404);
    expect((await h.call('POST', `/strata/schemes/${other}/lots`, { token: mgr.token, body: { lotNumber: '5', entitlement: 1 } })).statusCode).toBe(404);
    expect((await h.call('GET', '/strata/schemes', { token: mgr.token })).json().data.map((s: { id: string }) => s.id)).toEqual([A.scheme]);
  });

  it('a client-scoped fm_client reads only its client’s assets (RBAC-N07 pattern)', async () => {
    const otherClient = (await h.call('POST', '/fm/clients', { role: 'tenant_admin', body: { name: 'Other client' } })).json().id;
    const otherProp = (await h.call('POST', '/fm/properties', { role: 'tenant_admin', body: { name: 'Other site', clientId: otherClient } })).json().id;
    const otherAsset = (await h.call('POST', '/fm/assets', { role: 'fm_manager', body: { propertyId: otherProp, assetTypeId: A.assetType, code: 'OTHER-1', name: 'x' } })).json().id;
    const client = await h.identity([{ role: 'fm_client', scopeType: 'client', scopeId: A.client }]);
    expect((await h.call('GET', `/fm/assets/${A.asset}`, { token: client.token })).statusCode).toBe(200);
    expect((await h.call('GET', `/fm/assets/${otherAsset}`, { token: client.token })).statusCode).toBe(404);
    const listed = (await h.call('GET', '/fm/assets?limit=100', { token: client.token })).json().data.map((a: { id: string }) => a.id);
    expect(listed).toContain(A.asset);
    expect(listed).not.toContain(otherAsset);
  });

});
