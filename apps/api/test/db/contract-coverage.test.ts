/**
 * BACKEND_AUDIT C3: calls, once and on the happy path, each documented operation the rest of the DB suite never
 * reaches, so its real response is checked against OPENAPI.yaml by the response-contract hook in the harness
 * (test/support/response-contract.ts). Each call uses a role that holds the route's permission.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GRANTS } from '../../src/auth/rbac/catalog.generated';
import { listRoutes } from '../../src/auth/rbac/route-coverage';
import { type Harness, startHarness } from '../support/api-harness';
import { seedFixtures } from '../support/fixtures';
import { randomUUID } from 'node:crypto';
import { asTenant } from '../support/test-issuer';

let h: Harness;
const A: Record<string, string> = {};
let permissionOf: Map<string, string | undefined>;

/** A role with full access to the permission (tenant_admin first), as in isolation.test.ts. */
function roleFor(permission?: string): string {
  const roles = Object.entries(GRANTS as Record<string, Record<string, { access: string }>>);
  return roles.find(([r, g]) => r === 'tenant_admin' && g[permission ?? '']?.access === 'full')?.[0] ?? roles.find(([, g]) => g[permission ?? '']?.access === 'full')?.[0] ?? 'tenant_admin';
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH';
/** Calls `route` (Nest path) with `url`, as a role holding its permission; returns the parsed body on 2xx. */
async function call(method: Method, route: string, url: string, opts: { body?: unknown; headers?: Record<string, string>; token?: string; role?: string } = {}) {
  const role = opts.role ?? roleFor(permissionOf.get(`${method} ${route}`));
  const res = await h.call(method, url, { ...opts, role });
  expect(res.statusCode, `${method} ${url} as ${role}: ${res.body}`).toBeLessThan(300);
  return { res, body: res.headers['content-type']?.toString().includes('json') ? res.json() : res.body };
}

/** PATCH with the entity's current version (If-Match), read from a GET first. */
async function patch(route: string, url: string, getUrl: string, body: unknown) {
  const current = await h.call('GET', getUrl, { role: roleFor(permissionOf.get(`PATCH ${route}`)) });
  const version = current.headers.etag?.toString() ?? `"${current.json().version}"`;
  return call('PATCH', route, url, { body, headers: { 'if-match': version } });
}

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  await seedFixtures(h, 0, A, 'C3');
  permissionOf = new Map(listRoutes(h.app).map((r) => [`${r.method} ${r.path}`, r.permission]));
});
afterAll(async () => h?.close());

describe('response contract coverage (C3): operations no other DB test reaches', () => {
  // POST /me/tenant-switch is not reached: its success path updates the Keycloak user, which the DB suite has no server for.
  it('platform: tenant detail, notifications read-all', async () => {
    await call('GET', '/platform/tenants/:id', `/platform/tenants/${h.tenants[0]}`);
    await call('POST', '/notifications/read-all', '/notifications/read-all');
  });

  it('strata register: scheme, lot, occupancy, contact, ownership end, buildings', async () => {
    await patch('/strata/schemes/:id', `/strata/schemes/${A.scheme}`, `/strata/schemes/${A.scheme}`, { name: 'C3 Harbour View East' });
    await call('GET', '/strata/lots/:id', `/strata/lots/${A.lot}`);
    await patch('/strata/lots/:id', `/strata/lots/${A.lot}`, `/strata/lots/${A.lot}`, { unitLabel: 'Unit 1' });
    const tenant = (await call('POST', '/contacts', '/contacts', { body: { kind: 'person', firstName: 'Tess', lastName: 'Tenant' } })).body.id;
    await call('POST', '/strata/lots/:id/occupancies', `/strata/lots/${A.lot}/occupancies`, { body: { contactId: tenant, validFrom: '2026-01-01' } });
    await call('GET', '/strata/lots/:id/occupancies', `/strata/lots/${A.lot}/occupancies`);
    await call('GET', '/contacts/:id', `/contacts/${A.contact}`);
    await patch('/contacts/:id', `/contacts/${A.contact}`, `/contacts/${A.contact}`, { phone: '0400 000 000' });
    await call('POST', '/strata/ownerships/:id/end', `/strata/ownerships/${A.ownership}/end`, { body: { validTo: '2026-12-31' } });
    await call('GET', '/strata/schemes/:id/buildings', `/strata/schemes/${A.scheme}/buildings`);
  });

  it('strata finance: budgets, GL accounts, arrears policy, bank transaction exclude', async () => {
    await call('GET', '/strata/schemes/:id/budgets', `/strata/schemes/${A.scheme}/budgets`);
    await call('GET', '/strata/budgets/:id', `/strata/budgets/${A.budget}`);
    const draft = (await call('POST', '/strata/schemes/:id/budgets', `/strata/schemes/${A.scheme}/budgets`, { body: { fiscalYear: 2028, lines: [{ fund: 'admin', accountCode: '5100', amountCents: 100_000 }] } })).body.id;
    await call('PUT', '/strata/budgets/:id/lines', `/strata/budgets/${draft}/lines`, { body: { lines: [{ fund: 'admin', accountCode: '5100', amountCents: 120_000 }] } });
    await call('POST', '/strata/schemes/:id/gl-accounts', `/strata/schemes/${A.scheme}/gl-accounts`, { body: { code: '6999', name: 'Contract coverage', type: 'expense' } });
    await call('GET', '/strata/schemes/:id/arrears-policy', `/strata/schemes/${A.scheme}/arrears-policy`);
    const today = new Date().toISOString().slice(0, 10);
    // An unknown deposit stays unmatched, so it can be excluded.
    const csv = ['Date,Description,Reference,Amount,Balance,Transaction Id', `${today},DEPOSIT UNKNOWN PAYER,REF 000000,333.33,1333.33,C3-1`].join('\n');
    await call('POST', '/strata/bank-accounts/:id/statements', `/strata/bank-accounts/${A.bankAccount}/statements`, { body: { format: 'csv', content: csv } });
    const tx = (await call('GET', '/strata/bank-accounts/:id/transactions', `/strata/bank-accounts/${A.bankAccount}/transactions?status=unmatched`)).body.data[0];
    await call('POST', '/strata/bank-transactions/:id/exclude', `/strata/bank-transactions/${tx.id}/exclude`, { body: { reason: 'not a levy payment' } });
  });

  it('suppliers: update, compliance records list and reject', async () => {
    await patch('/suppliers/:id', `/suppliers/${A.supplier}`, `/suppliers/${A.supplier}`, { phone: '07 3000 0000' });
    const rec = (await call('POST', '/suppliers/:id/compliance-records', `/suppliers/${A.supplier}/compliance-records`, { body: { typeCode: 'WORKERS_COMP', expiryDate: '2028-01-01' } })).body.id;
    await call('GET', '/suppliers/:id/compliance-records', `/suppliers/${A.supplier}/compliance-records`);
    await call('POST', '/compliance-records/:id/reject', `/compliance-records/${rec}/reject`);
  });

  it('fm: property, location, lifecycle plan, requests, work order update and materials', async () => {
    await patch('/fm/properties/:id', `/fm/properties/${A.property}`, `/fm/properties/${A.property}`, { name: 'C3 Site North' });
    await call('GET', '/fm/locations/:id', `/fm/locations/${A.location}`);
    await patch('/fm/locations/:id', `/fm/locations/${A.location}`, `/fm/locations/${A.location}`, { name: 'Building A' });
    await call('GET', '/fm/asset-plans/:id', `/fm/asset-plans/${A.assetPlan}`);
    await call('GET', '/fm/asset-plans/:id/export', `/fm/asset-plans/${A.assetPlan}/export?format=json`);
    const second = (await call('POST', '/fm/service-requests', '/fm/service-requests', { body: { propertyId: A.property, category: 'plumbing', description: 'C3 second leak' } })).body.id;
    await call('POST', '/fm/service-requests/:id/reject', `/fm/service-requests/${A.request}/reject`, { body: { reason: 'not a defect' } });
    await call('POST', '/fm/service-requests/:id/mark-duplicate', `/fm/service-requests/${second}/mark-duplicate`, { body: { reason: 'same leak' } });
    await patch('/fm/work-orders/:id', `/fm/work-orders/${A.workOrder}`, `/fm/work-orders/${A.workOrder}`, { description: 'C3 job (updated)' });
    // Materials are logged by the work order's assigned technician (the seeded one awaits approval, so use a new one).
    const job = (await call('POST', '/fm/work-orders', '/fm/work-orders', { role: 'fm_coordinator', body: { propertyId: A.property, priority: 'P3', category: 'plumbing', description: 'C3 washer job' } })).body.id;
    const tech = await h.identity([{ role: 'technician' }]);
    const technicianId = randomUUID();
    await asTenant(h.db, h.tenants[0]!, "INSERT INTO fm.technicians (id, tenant_id, user_id, trades, hourly_rate_cents) VALUES ($1, $2, $3, ARRAY['plumbing'], 9000)", [technicianId, h.tenants[0], tech.userId]);
    await call('POST', '/fm/work-orders/:id/assign', `/fm/work-orders/${job}/assign`, { role: 'fm_coordinator', body: { technicianId } });
    await call('POST', '/fm/work-orders/:id/materials', `/fm/work-orders/${job}/materials`, { token: tech.token, body: { description: 'Washer', qty: 2, unitCostCents: 150 } });
  });

  it('ai: discard a proposal', async () => {
    // The seed's conversation belongs to the strata manager who started it.
    const proposal = (await call('POST', '/ai/conversations/:id/proposals', `/ai/conversations/${A.conversation}/proposals`, { role: 'strata_manager', body: { action: 'create_task', args: { title: 'C3 follow-up' } } })).body.id;
    await call('POST', '/ai/proposals/:id/discard', `/ai/proposals/${proposal}/discard`, { role: 'strata_manager' });
  });
});
