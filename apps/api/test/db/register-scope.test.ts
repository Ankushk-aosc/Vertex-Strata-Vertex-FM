/**
 * BRD SF-02 (docs/17-brd): the ownership and occupancy register is staff-only (RBAC.md strata.contact.manage:
 * tenant_admin / strata_manager / strata_accountant ✔; owner and occupier O(profile) reach only their own contact).
 *  - owner / occupier: every ownership and occupancy route is 403, including on a lot they own, and nothing changes;
 *  - scheme-scoped staff: lots outside their schemes are 404; they can only put contacts they reach (SF-01) on a lot,
 *    so another scheme's owner cannot be pulled into view by adding them to a lot (422, as for a missing contact);
 *  - tenant-wide staff: allowed;
 *  - tenant isolation: A → B and B → A 404.
 * The owner and contact-reach cases failed on the earlier code (owners could transfer their own lot).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
type Method = 'GET' | 'POST';
const mgr = (method: Method, url: string, body?: unknown, tenant = 0) => h.call(method, url, { role: 'strata_manager', body, tenant });
const as = (token: string, method: Method, url: string, body?: unknown) => h.call(method, url, { token, body });
const q = (text: string, params: unknown[], tenant = 0) => asTenant(h.db, h.tenants[tenant]!, text, params);

async function contact(first: string, tenant = 0): Promise<string> {
  const r = await mgr('POST', '/contacts', { kind: 'person', firstName: first, lastName: 'Register' }, tenant);
  expect(r.statusCode, r.body).toBe(201);
  return r.json().id as string;
}
async function scheme(name: string, tenant = 0) {
  const r = await mgr('POST', '/strata/schemes', { name, registrationNo: `SP-${Math.floor(10000 + Math.random() * 89999)}`, jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' }, tenant);
  expect(r.statusCode, r.body).toBe(201);
  const schemeId = r.json().id as string;
  const lot = async (n: string) => (await mgr('POST', `/strata/schemes/${schemeId}/lots`, { lotNumber: n, entitlement: 1 }, tenant)).json().id as string;
  return { schemeId, lot };
}
async function own(lotId: string, contactId: string, tenant = 0): Promise<string> {
  const r = await mgr('POST', `/strata/lots/${lotId}/ownerships`, { contactId, validFrom: '2020-01-01' }, tenant);
  expect(r.statusCode, r.body).toBe(201);
  return r.json().id as string;
}
async function login(role: string, contactId: string | null, scope: { scopeType?: string; scopeId?: string } = {}, tenant = 0) {
  const u = await h.identity([{ role, ...scope }], tenant);
  if (contactId) await q('UPDATE platform.contacts SET user_id = $1 WHERE id = $2', [u.userId, contactId], tenant);
  return u.token;
}
const ownersOf = async (lotId: string) => (await mgr('GET', `/strata/lots/${lotId}/ownerships`)).json().data as Array<{ id: string; contactId: string; validTo: string | null }>;

let A: Awaited<ReturnType<typeof scheme>>;
let B: Awaited<ReturnType<typeof scheme>>;
let a1: string;
let b1: string;
let olive: string; // owns a1
let oliveOwnership: string;
let oscar: string; // owns b1 only
let oscarOwnership: string;

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  A = await scheme('Register A');
  B = await scheme('Register B');
  [a1, b1] = [await A.lot('1'), await B.lot('1')];
  [olive, oscar] = [await contact('Olive'), await contact('Oscar')];
  oliveOwnership = await own(a1, olive);
  oscarOwnership = await own(b1, oscar);
}, 120_000);
afterAll(async () => h?.close());

describe('SF-02: owners and occupiers cannot change the register', () => {
  it('an owner cannot transfer, end or add occupants to their own lot, or read its register', async () => {
    const token = await login('owner', olive);
    const buyer = await contact('Buyer');
    expect((await as(token, 'POST', `/strata/lots/${a1}/ownerships`, { contactId: buyer, validFrom: '2026-02-01' })).statusCode).toBe(403);
    expect((await as(token, 'POST', `/strata/ownerships/${oliveOwnership}/end`, { validTo: '2026-02-01' })).statusCode).toBe(403);
    expect((await as(token, 'POST', `/strata/lots/${a1}/occupancies`, { contactId: buyer, validFrom: '2026-02-01' })).statusCode).toBe(403);
    expect((await as(token, 'GET', `/strata/lots/${a1}/ownerships`)).statusCode).toBe(403);
    expect((await as(token, 'GET', `/strata/lots/${a1}/occupancies`)).statusCode).toBe(403);
    const owners = await ownersOf(a1);
    expect(owners.map((o) => [o.contactId, o.validTo])).toEqual([[olive, null]]);
    expect((await mgr('GET', `/strata/lots/${a1}/occupancies`)).json().data).toEqual([]);
  });

  it('an occupier cannot add occupants', async () => {
    const occ = await contact('Ollie');
    expect((await mgr('POST', `/strata/lots/${a1}/occupancies`, { contactId: occ, validFrom: '2020-01-01' })).statusCode).toBe(201);
    const token = await login('occupier', occ);
    expect((await as(token, 'POST', `/strata/lots/${a1}/occupancies`, { contactId: occ, validFrom: '2026-01-01' })).statusCode).toBe(403);
  });
});

describe('SF-02: scheme-scoped staff work only on their schemes and contacts they reach', () => {
  it('a manager of scheme A cannot touch scheme B’s register', async () => {
    const token = await login('strata_manager', null, { scopeType: 'scheme', scopeId: A.schemeId });
    const someone = await contact('Sam');
    expect((await as(token, 'POST', `/strata/lots/${b1}/ownerships`, { contactId: someone, validFrom: '2026-02-01' })).statusCode).toBe(404);
    expect((await as(token, 'POST', `/strata/ownerships/${oscarOwnership}/end`, { validTo: '2026-02-01' })).statusCode).toBe(404);
    expect((await as(token, 'POST', `/strata/lots/${b1}/occupancies`, { contactId: someone, validFrom: '2026-02-01' })).statusCode).toBe(404);
    expect((await as(token, 'GET', `/strata/lots/${b1}/ownerships`)).statusCode).toBe(404);
    expect((await ownersOf(b1)).map((o) => o.validTo)).toEqual([null]);
  });

  it('cannot add another scheme’s owner to their lot, but can add an unlinked contact', async () => {
    const token = await login('strata_manager', null, { scopeType: 'scheme', scopeId: A.schemeId });
    const a2 = await A.lot('2');
    const pulled = await as(token, 'POST', `/strata/lots/${a2}/ownerships`, { contactId: oscar, validFrom: '2026-02-01' });
    expect(pulled.statusCode, pulled.body).toBe(422);
    expect(pulled.json().errors?.[0]?.path).toBe('/contactId');
    expect((await as(token, 'POST', `/strata/lots/${a2}/occupancies`, { contactId: oscar, validFrom: '2026-02-01' })).statusCode).toBe(422);
    const fresh = (await as(token, 'POST', '/contacts', { kind: 'person', firstName: 'Fresh', lastName: 'Owner' })).json().id as string;
    const ok = await as(token, 'POST', `/strata/lots/${a2}/ownerships`, { contactId: fresh, validFrom: '2026-02-01' });
    expect(ok.statusCode, ok.body).toBe(201);
    expect((await as(token, 'GET', `/strata/lots/${a2}/ownerships`)).statusCode).toBe(200);
  });

  it('a tenant-wide manager can transfer any lot', async () => {
    const buyer = await contact('Bianca');
    const r = await mgr('POST', `/strata/lots/${b1}/ownerships`, { contactId: buyer, validFrom: '2026-03-01' });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json().ended.map((e: { id: string }) => e.id)).toEqual([oscarOwnership]);
  });
});

describe('SF-02: tenant isolation', () => {
  it('A → B and B → A are 404', async () => {
    const T = await scheme('Register T1', 1);
    const t1 = await T.lot('1');
    const tilly = await contact('Tilly', 1);
    const tillyOwnership = await own(t1, tilly, 1);
    expect((await mgr('POST', `/strata/lots/${t1}/ownerships`, { contactId: olive, validFrom: '2026-02-01' })).statusCode).toBe(404);
    expect((await mgr('POST', `/strata/ownerships/${tillyOwnership}/end`, { validTo: '2026-02-01' })).statusCode).toBe(404);
    expect((await mgr('GET', `/strata/lots/${a1}/ownerships`, undefined, 1)).statusCode).toBe(404);
    expect((await mgr('POST', `/strata/ownerships/${oliveOwnership}/end`, { validTo: '2026-02-01' }, 1)).statusCode).toBe(404);
  });
});
