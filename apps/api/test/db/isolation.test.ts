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
import { asTenant } from '../support/test-issuer';

let h: Harness;
const B: Record<string, string> = {};
const A: Record<string, string> = {};

async function seed(tenant: number, into: Record<string, string>, label: string) {
  const c = (method: 'POST' | 'PUT', url: string, body: unknown, role = 'tenant_admin') => h.call(method, url, { role, tenant, body });
  const ok = async (p: ReturnType<typeof c>) => {
    const r = await p;
    if (r.statusCode >= 300) throw new Error(`${r.statusCode} ${r.body}`);
    return r.json();
  };
  into.scheme = (await ok(c('POST', '/strata/schemes', { name: `${label} Harbour View`, registrationNo: 'CTS 50123', jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-07-01' }))).id;
  into.lot = (await ok(c('POST', `/strata/schemes/${into.scheme}/lots`, { lotNumber: '1', entitlement: 10 }))).id;
  into.lot2 = (await ok(c('POST', `/strata/schemes/${into.scheme}/lots`, { lotNumber: '2', entitlement: 10 }))).id;
  into.contact = (await ok(c('POST', '/contacts', { kind: 'person', firstName: label, lastName: 'Owner' }))).id;
  into.ownership = (await ok(c('POST', `/strata/lots/${into.lot}/ownerships`, { contactId: into.contact, validFrom: '2020-01-01' }))).id;
  into.region = (await ok(c('POST', '/fm/regions', { name: `${label} Metro` }))).id;
  into.client = (await ok(c('POST', '/fm/clients', { name: `${label} Acme` }))).id;
  into.property = (await ok(c('POST', '/fm/properties', { name: `${label} Site`, regionId: into.region, clientId: into.client }))).id;
  into.location = (await ok(c('POST', `/fm/properties/${into.property}/locations`, { name: 'Building', type: 'building' }))).id;
  into.assetType = (await ok(c('POST', '/fm/asset-types', { name: `${label} Pump`, category: 'Hydraulics', defaultUsefulLifeYears: 15 }, 'fm_manager'))).id;
  into.asset = (await ok(c('POST', '/fm/assets', { propertyId: into.property, assetTypeId: into.assetType, code: `${label}-A1`, name: 'Pump' }, 'fm_manager'))).id;
  into.supplier = (await ok(c('POST', '/suppliers', { name: `${label} Electrical`, trades: ['electrical'] }))).id;
  into.request = (await ok(c('POST', '/fm/service-requests', { propertyId: into.property, category: 'plumbing', description: `${label} leak` }, 'fm_coordinator'))).id;
  into.workOrder = (await ok(c('POST', '/fm/work-orders', { propertyId: into.property, priority: 'P3', category: 'plumbing', description: `${label} job`, nte: { amountCents: 10_000 } }, 'fm_coordinator'))).id;
  into.approval = (await ok(c('POST', `/fm/work-orders/${into.workOrder}/approval-requests`, { costEstimate: { amountCents: 20_000 } }, 'fm_coordinator'))).approval.id;
  into.budget = (await ok(c('POST', `/strata/schemes/${into.scheme}/budgets`, { fiscalYear: 2027, lines: [{ fund: 'admin', accountCode: '5100', amountCents: 400_000 }] }, 'strata_manager'))).id;
  await ok(c('POST', `/strata/budgets/${into.budget}/propose`, {}, 'strata_manager'));
  await ok(c('POST', `/strata/budgets/${into.budget}/approve`, {}, 'strata_manager'));
  const levyRunRes = await ok(c('POST', `/strata/schemes/${into.scheme}/levy-runs`, { periodDueDate: '2026-07-01' }, 'strata_manager'));
  into.levyRun = levyRunRes.id;
  into.levyNotice = levyRunRes.notices[0].id;
  into.bankAccount = (await h.call('GET', `/strata/schemes/${into.scheme}/bank-accounts`, { role: 'strata_accountant', tenant })).json().data[0].id;
  into.conversation = (await ok(c('POST', '/ai/conversations', { product: 'strata' }, 'strata_manager'))).id;
  into.assetPlan = (await ok(c('POST', '/fm/asset-plans', { name: `${label} 10yr`, startYear: 2026, propertyId: into.property }, 'fm_manager'))).id;
  into.document = (await ok(c('POST', '/documents', { title: `${label} by-laws`, kind: 'by_law', mime: 'application/pdf', sizeBytes: 10, sha256: 'a'.repeat(64), links: [{ entityType: 'scheme', entityId: into.scheme }] }))).document.id;
  const aiOwner = await h.identity([{ role: 'tenant_admin' }], tenant);
  into.draft = randomUUID();
  into.extraction = randomUUID();
  into.evalRun = randomUUID();
  into.bylaw = randomUUID();
  await asTenant(h.db, h.tenants[tenant]!, `INSERT INTO ai.drafts
    (id, tenant_id, user_id, source_message, draft, status) VALUES ($1, $2, $3, $4, 'Test reply draft', 'generated')`,
  [into.draft, h.tenants[tenant], aiOwner.userId, JSON.stringify({ email: { from: `${label.toLowerCase()}@example.test`, body: 'Test' } })]);
  await asTenant(h.db, h.tenants[tenant]!, `INSERT INTO ai.extractions
    (id, tenant_id, document_id, kind, fields, confidence, status) VALUES ($1, $2, $3, 'invoice', '{}', '{}', 'extracted')`,
  [into.extraction, h.tenants[tenant], into.document]);
  await asTenant(h.db, h.tenants[tenant]!, `INSERT INTO ai.eval_runs
    (id, tenant_id, trigger_type, total_items, passed_items, failed_items, metrics, duration_ms)
    VALUES ($1, $2, 'manual', 1, 1, 0, '{}', 1)`, [into.evalRun, h.tenants[tenant]]);
  await asTenant(h.db, h.tenants[tenant]!, `INSERT INTO ai.bylaw_documents
    (id, tenant_id, community_id, title, status)
    VALUES ($1, $2, $3, 'Tenant by-laws', 'indexed')`, [into.bylaw, h.tenants[tenant], into.scheme]);
}

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  await seed(0, A, 'T1');
  await seed(1, B, 'T2'); // look-alike names on purpose (SEED_DATA.md: T2 has a "Harbour View")
});
afterAll(async () => h?.close());

/** The resource an :id belongs to, from the path segment before it. Unknown segments fail the coverage check. */
const SEGMENT: Record<string, string> = { schemes: 'scheme', lots: 'lot', contacts: 'contact', properties: 'property', locations: 'location', assets: 'asset', 'asset-plans': 'assetPlan', suppliers: 'supplier', documents: 'document', ownerships: 'ownership', 'work-orders': 'workOrder', 'service-requests': 'request', notifications: 'notification', tasks: 'task', approvals: 'approval', budgets: 'budget', 'levy-runs': 'levyRun', 'levy-notices': 'levyNotice', 'bank-accounts': 'bankAccount', conversations: 'conversation', drafts: 'draft', extractions: 'extraction', evaluations: 'evalRun', bylaws: 'bylaw' };
// Dataset metadata is shared, read-only evaluation fixture data rather than tenant-owned data.
const TENANT_ISOLATION_EXEMPT = new Set(['/ai/evaluations/datasets/:name']);
/** A role holding the route's permission with full access, so a 404 proves isolation rather than a missing permission. */
function roleFor(permission?: string): string {
  const roles = Object.entries(GRANTS as Record<string, Record<string, { access: string }>>);
  return roles.find(([r, g]) => r === 'tenant_admin' && g[permission ?? '']?.access === 'full')?.[0] ?? roles.find(([, g]) => g[permission ?? '']?.access === 'full')?.[0] ?? 'tenant_admin';
}
const EXTRA_QUERY: Record<string, (ids: Record<string, string>) => string> = {
  '/suppliers/:id/assignability': (ids) => `?propertyId=${ids.property}&date=2026-12-01`,
};

describe('TEN-01: GET by id across tenants (generated over every route)', () => {
  it('every GET /…/:id route returns 404 for another tenant’s id, and every such route is covered', async () => {
    // /pay/:token is public and bearer-token scoped by design (the token names its tenant and lot; SEC-18 is tested in
    // strata-finance.test.ts), so a caller's tenant does not apply to it.
    const routes = listRoutes(h.app).filter((r) => r.method === 'GET' && r.path.includes('/:') && !r.path.startsWith('/pay/'));
    expect(routes.length).toBeGreaterThan(10);
    const unmapped: string[] = [];
    const leaks: string[] = [];
    for (const r of routes) {
      if (TENANT_ISOLATION_EXEMPT.has(r.path)) continue;
      const params = [...r.path.matchAll(/([a-z-]+)\/:(\w+)/g)];
      let url = r.path;
      let mapped = true;
      for (const [, seg, name] of params) {
        const kind = SEGMENT[seg!];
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
