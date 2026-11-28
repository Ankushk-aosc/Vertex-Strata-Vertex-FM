/**
 * BRD SF-03 (docs/17-brd): GET /search returns only records the caller could open through the normal API.
 * Each entity type needs its read permission and the same reach as its own routes:
 *   scheme strata.scheme.read, lot strata.lot.read (scheme/lot scope or own lots), contact strata.contact.manage
 *   (SF-01 reach), property fm.property.manage, asset fm.asset.read, work order fm.workorder.read (property /
 *   region / client scope or own jobs), document: staff who read every document today (SF-04 tightens that).
 *  - owner: their own contact and the lot they own; schemes no wider than GET /strata/schemes gives them (that
 *    route's own owner scope is BRD SF-14); no other contacts, lots or FM records;
 *  - scheme-scoped manager: their scheme, its lots and contacts (plus unlinked ones), nothing from scheme B;
 *  - client-scoped fm_client: its client's work orders only; no contacts, schemes or properties;
 *  - tenant-wide staff: everything; tenant isolation A → B and B → A.
 * The owner, scheme and client cases failed on the earlier code, which filtered only by role-assignment scope
 * keys, so any tenant-scoped role (the invite default) saw every indexed record of the tenant.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
type Method = 'GET' | 'POST';
const call = (role: string, method: Method, url: string, body?: unknown, tenant = 0) => h.call(method, url, { role, body, tenant });
const mgr = (method: Method, url: string, body?: unknown, tenant = 0) => call('strata_manager', method, url, body, tenant);
const q = (text: string, params: unknown[], tenant = 0) => asTenant(h.db, h.tenants[tenant]!, text, params);
const WORD = 'Zebracorn';

async function contact(first: string, tenant = 0) {
  const r = await mgr('POST', '/contacts', { kind: 'person', firstName: first, lastName: WORD }, tenant);
  expect(r.statusCode, r.body).toBe(201);
  return r.json().id as string;
}
async function scheme(name: string, tenant = 0) {
  const r = await mgr('POST', '/strata/schemes', { name: `${WORD} ${name}`, registrationNo: `SP-${Math.floor(10000 + Math.random() * 89999)}`, jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' }, tenant);
  expect(r.statusCode, r.body).toBe(201);
  const schemeId = r.json().id as string;
  const lr = await mgr('POST', `/strata/schemes/${schemeId}/lots`, { lotNumber: '1', entitlement: 1, unitLabel: `${WORD} ${name} unit 1` }, tenant);
  expect(lr.statusCode, lr.body).toBe(201);
  return { schemeId, lotId: lr.json().id as string };
}
async function login(role: string, contactId: string | null, scope: { scopeType?: string; scopeId?: string } = {}, tenant = 0) {
  const u = await h.identity([{ role, ...scope }], tenant);
  if (contactId) await q('UPDATE platform.contacts SET user_id = $1 WHERE id = $2', [u.userId, contactId], tenant);
  return u.token;
}
async function search(token: string) {
  const r = await h.call('GET', `/search?q=${WORD}&limit=50`, { token });
  expect(r.statusCode, r.body).toBe(200);
  return (r.json().items as Array<{ entityType: string; entityId: string }>).map((i) => `${i.entityType}:${i.entityId}`).sort();
}
const keys = (type: string, ...ids: string[]) => ids.map((id) => `${type}:${id}`);

let A: { schemeId: string; lotId: string };
let B: { schemeId: string; lotId: string };
let olive: string; // owns A's lot
let oscar: string; // owns B's lot
let una: string; // unlinked
let propA: string;
let propB: string;
let woA: string;
let woB: string;
let clientId: string;
let other: { schemeId: string; lotId: string };

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  A = await scheme('A');
  B = await scheme('B');
  [olive, oscar, una] = [await contact('Olive'), await contact('Oscar'), await contact('Una')];
  for (const [lot, c] of [[A.lotId, olive], [B.lotId, oscar]] as const) {
    expect((await mgr('POST', `/strata/lots/${lot}/ownerships`, { contactId: c, validFrom: '2020-01-01' })).statusCode).toBe(201);
  }
  clientId = (await call('fm_manager', 'POST', '/fm/clients', { name: `${WORD} client` })).json().id as string;
  propA = (await call('fm_manager', 'POST', '/fm/properties', { name: `${WORD} property A`, clientId })).json().id as string;
  propB = (await call('fm_manager', 'POST', '/fm/properties', { name: `${WORD} property B` })).json().id as string;
  const wo = async (propertyId: string, d: string) => {
    const r = await call('fm_coordinator', 'POST', '/fm/work-orders', { propertyId, priority: 'P2', category: 'plumbing', description: `${WORD} leak ${d}` });
    expect(r.statusCode, r.body).toBe(201);
    return r.json().id as string;
  };
  [woA, woB] = [await wo(propA, 'A'), await wo(propB, 'B')];
  other = await scheme('Other', 1);
  for (const t of [0, 1]) expect((await call('tenant_admin', 'POST', '/search/reindex', undefined, t)).statusCode).toBeLessThan(300);
}, 180_000);
afterAll(async () => h?.close());

describe('SF-03: search returns only what the caller may open', () => {
  it('an owner finds their own contact and lot, and no more schemes than GET /strata/schemes gives them', async () => {
    const token = await login('owner', olive);
    const seen = await search(token);
    expect(seen.filter((k) => !k.startsWith('scheme:'))).toEqual([...keys('contact', olive), ...keys('lot', A.lotId)].sort());
    expect(seen).toContain(`scheme:${A.schemeId}`);
    // Search never shows more than the scheme API does for the same caller. That API currently lists every scheme
    // to a tenant-scoped owner (BRD SF-14, separate fix), so this checks consistency, not R(scheme).
    const api = (await h.call('GET', '/strata/schemes?limit=100', { token })).json().data.map((s: { id: string }) => `scheme:${s.id}`);
    for (const k of seen.filter((x) => x.startsWith('scheme:'))) expect(api).toContain(k);
  });

  it('a scheme-A manager finds scheme A, its lot and contacts (and unlinked ones), nothing of scheme B', async () => {
    const seen = await search(await login('strata_manager', null, { scopeType: 'scheme', scopeId: A.schemeId }));
    expect(seen).toEqual(expect.arrayContaining([...keys('scheme', A.schemeId), ...keys('lot', A.lotId), ...keys('contact', olive, una)]));
    for (const k of [...keys('scheme', B.schemeId), ...keys('lot', B.lotId), ...keys('contact', oscar)]) expect(seen).not.toContain(k);
    expect(seen.some((k) => k.startsWith('work_order:') || k.startsWith('property:'))).toBe(false);
  });

  it('a client-scoped fm_client finds only its client’s work orders', async () => {
    const seen = await search(await login('fm_client', null, { scopeType: 'client', scopeId: clientId }));
    expect(seen).toEqual(keys('work_order', woA));
  });

  it('a tenant admin finds every record of the tenant', async () => {
    const seen = await search(await login('tenant_admin', null));
    expect(seen).toEqual(expect.arrayContaining([...keys('scheme', A.schemeId, B.schemeId), ...keys('lot', A.lotId, B.lotId), ...keys('contact', olive, oscar, una), ...keys('property', propA, propB), ...keys('work_order', woA, woB)]));
  });

  it('tenant isolation: neither tenant finds the other’s records', async () => {
    const t0 = await search(await login('tenant_admin', null));
    const t1 = await search(await login('tenant_admin', null, {}, 1));
    expect(t0).not.toContain(`scheme:${other.schemeId}`);
    expect(t1).toContain(`scheme:${other.schemeId}`);
    expect(t1).not.toContain(`scheme:${A.schemeId}`);
    expect(t1.some((k) => k.endsWith(olive))).toBe(false);
  });
});
