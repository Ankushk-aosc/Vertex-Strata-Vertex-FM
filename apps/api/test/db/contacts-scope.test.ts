/**
 * BRD SF-01 (docs/17-brd): contacts are limited to what the caller may reach (docs/04-shared-platform/RBAC.md,
 * strata.contact.manage: tenant_admin / strata_manager / strata_accountant ✔, owner and occupier O(profile)).
 *  - owner / occupier: their own contact only (the one linked to their login). List, read and update it; no other
 *    contact is listed, read (404) or changed (404); they cannot create contacts (403);
 *  - scheme-scoped staff: contacts linked to a scheme they reach (ownership, occupancy or committee seat, current or
 *    past) plus contacts not linked to any scheme yet (so a new owner can be created and then added to a lot);
 *    contacts linked only to other schemes are not listed, read (404) or changed (404);
 *  - tenant-wide staff: every contact of the tenant;
 *  - tenant isolation: A → A allowed, A → B and B → A 404.
 * Every case here failed on the earlier code, which returned every contact of the tenant to any holder of the
 * permission at any access level.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
type Method = 'GET' | 'POST' | 'PATCH';
const mgr = (method: Method, url: string, body?: unknown, tenant = 0) => h.call(method, url, { role: 'strata_manager', body, tenant });
const as = (token: string, method: Method, url: string, body?: unknown, headers?: Record<string, string>) => h.call(method, url, { token, body, headers });
const q = (text: string, params: unknown[], tenant = 0) => asTenant(h.db, h.tenants[tenant]!, text, params);

async function contact(first: string, tenant = 0): Promise<string> {
  const r = await mgr('POST', '/contacts', { kind: 'person', firstName: first, lastName: 'Scope', email: `${first.toLowerCase()}-${randomUUID().slice(0, 6)}@example.test` }, tenant);
  expect(r.statusCode, r.body).toBe(201);
  return r.json().id as string;
}
async function scheme(name: string, tenant = 0) {
  const r = await mgr('POST', '/strata/schemes', { name, registrationNo: `SP-${Math.floor(10000 + Math.random() * 89999)}`, jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' }, tenant);
  expect(r.statusCode, r.body).toBe(201);
  const schemeId = r.json().id as string;
  const lotId = (await mgr('POST', `/strata/schemes/${schemeId}/lots`, { lotNumber: '1', entitlement: 1 }, tenant)).json().id as string;
  return { schemeId, lotId };
}
const own = async (lotId: string, contactId: string, tenant = 0) => expect((await mgr('POST', `/strata/lots/${lotId}/ownerships`, { contactId, validFrom: '2020-01-01' }, tenant)).statusCode).toBe(201);
/** A login holding `role`, linked to `contactId` (as an owner's portal account is). */
async function login(role: string, contactId: string | null, scope: { scopeType?: string; scopeId?: string } = {}, tenant = 0) {
  const u = await h.identity([{ role, ...scope }], tenant);
  if (contactId) await q('UPDATE platform.contacts SET user_id = $1 WHERE id = $2', [u.userId, contactId], tenant);
  return u.token;
}
const ids = (r: { json: () => { data: Array<{ id: string }> } }) => r.json().data.map((c) => c.id);
const listAll = (token: string) => as(token, 'GET', '/contacts?limit=100');
const etag = async (token: string, id: string) => (await as(token, 'GET', `/contacts/${id}`)).headers.etag as string;

let A: { schemeId: string; lotId: string };
let B: { schemeId: string; lotId: string };
let olive: string; // owner of A's lot, has a login
let oscar: string; // owner of B's lot
let cora: string; // committee member of A, owns nothing
let una: string; // unlinked
let other: string; // tenant 1

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  A = await scheme('Scope A');
  B = await scheme('Scope B');
  [olive, oscar, cora, una] = [await contact('Olive'), await contact('Oscar'), await contact('Cora'), await contact('Una')];
  await own(A.lotId, olive);
  await own(B.lotId, oscar);
  await q('INSERT INTO strata.committee_memberships (id, tenant_id, scheme_id, contact_id, position, valid_from) VALUES ($1, $2, $3, $4, $5, $6)', [randomUUID(), h.tenants[0], A.schemeId, cora, 'secretary', '2020-01-01']);
  other = await contact('Tilly', 1);
}, 120_000);
afterAll(async () => h?.close());

describe('SF-01: owners and occupiers reach only their own contact (O(profile))', () => {
  it('an owner lists, reads and updates only their own contact', async () => {
    const token = await login('owner', olive);
    const list = await listAll(token);
    expect(list.statusCode, list.body).toBe(200);
    expect(ids(list)).toEqual([olive]);
    expect((await as(token, 'GET', `/contacts?q=Oscar`)).json().data).toEqual([]);

    expect((await as(token, 'GET', `/contacts/${olive}`)).statusCode).toBe(200);
    for (const id of [oscar, cora, una]) expect((await as(token, 'GET', `/contacts/${id}`)).statusCode).toBe(404);

    const mine = await as(token, 'PATCH', `/contacts/${olive}`, { phone: '0400 111 222' }, { 'if-match': await etag(token, olive) });
    expect(mine.statusCode, mine.body).toBe(200);
    expect(mine.json().phone).toBe('0400 111 222');
    const theirs = await as(token, 'PATCH', `/contacts/${oscar}`, { phone: '0400 999 999' }, { 'if-match': '"1"' });
    expect(theirs.statusCode).toBe(404);
    expect((await mgr('GET', `/contacts/${oscar}`)).json().phone).toBeNull();
  });

  it('an owner cannot create contacts', async () => {
    const token = await login('owner', null);
    const r = await as(token, 'POST', '/contacts', { kind: 'person', firstName: 'Fake', lastName: 'Owner' });
    expect(r.statusCode).toBe(403);
  });

  it('an occupier sees only their own contact; a login without a contact sees none', async () => {
    const occ = await contact('Ollie');
    expect((await mgr('POST', `/strata/lots/${A.lotId}/occupancies`, { contactId: occ, validFrom: '2020-01-01' })).statusCode).toBe(201);
    expect(ids(await listAll(await login('occupier', occ)))).toEqual([occ]);
    expect(ids(await listAll(await login('owner', null)))).toEqual([]);
  });
});

describe('SF-01: scheme-scoped staff reach contacts of their schemes and unlinked contacts', () => {
  it('a manager of scheme A sees A’s owners and committee and unlinked contacts, not B’s owners', async () => {
    const token = await login('strata_manager', null, { scopeType: 'scheme', scopeId: A.schemeId });
    const seen = ids(await listAll(token));
    expect(seen).toEqual(expect.arrayContaining([olive, cora, una]));
    expect(seen).not.toContain(oscar);
    expect((await as(token, 'GET', `/contacts/${olive}`)).statusCode).toBe(200);
    expect((await as(token, 'GET', `/contacts/${oscar}`)).statusCode).toBe(404);
    expect((await as(token, 'PATCH', `/contacts/${oscar}`, { phone: '0400 000 001' }, { 'if-match': '"1"' })).statusCode).toBe(404);
  });

  it('a contact the scheme manager creates stays reachable after it is added to their lot', async () => {
    const token = await login('strata_manager', null, { scopeType: 'scheme', scopeId: A.schemeId });
    const created = await as(token, 'POST', '/contacts', { kind: 'person', firstName: 'Newbie', lastName: 'Scope' });
    expect(created.statusCode, created.body).toBe(201);
    const id = created.json().id as string;
    expect(ids(await listAll(token))).toContain(id);
    const lot2 = (await mgr('POST', `/strata/schemes/${A.schemeId}/lots`, { lotNumber: '2', entitlement: 1 })).json().id as string;
    await own(lot2, id);
    expect((await as(token, 'GET', `/contacts/${id}`)).statusCode).toBe(200);
  });

  it('a tenant-wide manager sees every contact of the tenant', async () => {
    const seen = ids(await mgr('GET', '/contacts?limit=100'));
    expect(seen).toEqual(expect.arrayContaining([olive, oscar, cora, una]));
  });
});

describe('SF-01: tenant isolation', () => {
  it('A → B and B → A are 404; neither list shows the other tenant', async () => {
    expect((await mgr('GET', `/contacts/${other}`)).statusCode).toBe(404);
    expect((await mgr('GET', `/contacts/${olive}`, undefined, 1)).statusCode).toBe(404);
    expect(ids(await mgr('GET', '/contacts?limit=100'))).not.toContain(other);
    expect(ids(await mgr('GET', '/contacts?limit=100', undefined, 1))).toEqual([other]);
  });
});
