/**
 * BRD SF-14: owners, occupiers and committee members hold scheme-level reads as R(scheme) in RBAC.md (catalog note
 * "scheme": strata.scheme.read for all three; strata.lot.read, strata.ledger.read "scheme summary" and
 * strata.report.run "scheme reports" for committee members). With the default tenant-wide role assignment, scopeOf
 * treated these as the whole tenant, so an owner of scheme A listed and opened scheme B.
 * Now a tenant-wide assignment of these roles reaches only their own schemes:
 *  - owner: schemes of lots they currently own;
 *  - occupier: schemes of lots they currently occupy;
 *  - committee_member: schemes where they hold a current committee membership.
 * Scheme- or lot-scoped assignments and staff are unchanged. Tenant isolation A → B and B → A.
 * The owner, occupier and committee cases failed on the earlier code.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
type Method = 'GET' | 'POST';
const mgr = (method: Method, url: string, body?: unknown, tenant = 0) => h.call(method, url, { role: 'strata_manager', body, tenant });
const as = (token: string, url: string) => h.call('GET', url, { token });
const q = (text: string, params: unknown[], tenant = 0) => asTenant(h.db, h.tenants[tenant]!, text, params);

async function contact(first: string, tenant = 0): Promise<string> {
  const r = await mgr('POST', '/contacts', { kind: 'person', firstName: first, lastName: 'Portal' }, tenant);
  expect(r.statusCode, r.body).toBe(201);
  return r.json().id as string;
}
async function scheme(name: string, tenant = 0) {
  const r = await mgr('POST', '/strata/schemes', { name, registrationNo: `SP-${Math.floor(10000 + Math.random() * 89999)}`, jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' }, tenant);
  expect(r.statusCode, r.body).toBe(201);
  const id = r.json().id as string;
  const lot = (await mgr('POST', `/strata/schemes/${id}/lots`, { lotNumber: '1', entitlement: 1 }, tenant)).json().id as string;
  return { id, lot };
}
/** A user holding `role` tenant-wide (the default assignment), linked to a new contact. */
async function login(role: string, first: string, tenant = 0) {
  const contactId = await contact(first, tenant);
  const u = await h.identity([{ role }], tenant);
  await q('UPDATE platform.contacts SET user_id = $1 WHERE id = $2', [u.userId, contactId], tenant);
  return { token: u.token, contactId };
}
const ids = async (token: string, url: string) => {
  const r = await as(token, url);
  expect(r.statusCode, r.body).toBe(200);
  return (r.json().data as Array<{ id: string }>).map((x) => x.id);
};

let A: { id: string; lot: string };
let B: { id: string; lot: string };
let otherTenant: { id: string; lot: string };
let owner: string;
let occupier: string;
let committee: string;
let lonely: string; // an owner with no lot

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  A = await scheme('Portal scope A');
  B = await scheme('Portal scope B');
  otherTenant = await scheme('Other tenant scheme', 1);

  const o = await login('owner', 'Olive');
  expect((await mgr('POST', `/strata/lots/${A.lot}/ownerships`, { contactId: o.contactId, validFrom: '2020-01-01' })).statusCode).toBe(201);
  owner = o.token;

  const occ = await login('occupier', 'Oscar');
  expect((await mgr('POST', `/strata/lots/${A.lot}/occupancies`, { contactId: occ.contactId, validFrom: '2020-01-01' })).statusCode).toBe(201);
  occupier = occ.token;

  const c = await login('committee_member', 'Cara');
  await q('INSERT INTO strata.committee_memberships (id, tenant_id, scheme_id, contact_id, position, valid_from) VALUES ($1, $2, $3, $4, $5, $6)', [randomUUID(), h.tenants[0], A.id, c.contactId, 'chair', '2020-01-01']);
  committee = c.token;

  lonely = (await login('owner', 'Lonnie')).token;
});
afterAll(async () => h?.close());

describe('SF-14 scheme reads for portal roles', () => {
  it('owner, occupier and committee member list only their own scheme; an owner with no lot lists none', async () => {
    for (const token of [owner, occupier, committee]) expect(await ids(token, '/strata/schemes?limit=100')).toEqual([A.id]);
    expect(await ids(lonely, '/strata/schemes?limit=100')).toEqual([]);
  });

  it("they open their own scheme but get 404 for another scheme's detail", async () => {
    for (const token of [owner, occupier, committee]) {
      expect((await as(token, `/strata/schemes/${A.id}`)).statusCode).toBe(200);
      expect((await as(token, `/strata/schemes/${B.id}`)).statusCode).toBe(404);
    }
  });

  it("a committee member reads lots, the fund summary and reports of its committee's scheme only", async () => {
    expect((await as(committee, `/strata/lots/${A.lot}`)).statusCode).toBe(200);
    expect((await as(committee, `/strata/lots/${B.lot}`)).statusCode).toBe(404);
    expect((await as(committee, `/portal/schemes/${A.id}/summary`)).statusCode).toBe(200);
    expect((await as(committee, `/portal/schemes/${B.id}/summary`)).statusCode).toBe(404);
    expect((await as(committee, `/strata/reports/aged-debtors?schemeId=${A.id}`)).statusCode).toBe(200);
    expect((await as(committee, `/strata/reports/aged-debtors?schemeId=${B.id}`)).statusCode).toBe(404);
    expect((await as(committee, '/portal/home')).json().committee).toEqual([expect.objectContaining({ schemeId: A.id, summary: true })]);
  });

  it('an ownership that has ended no longer reaches the scheme', async () => {
    const ex = await login('owner', 'Exa');
    const own = await mgr('POST', `/strata/lots/${B.lot}/ownerships`, { contactId: ex.contactId, validFrom: '2020-01-01' });
    expect(own.statusCode, own.body).toBe(201);
    expect(await ids(ex.token, '/strata/schemes?limit=100')).toEqual([B.id]);
    await q('UPDATE strata.ownerships SET valid_to = $1 WHERE id = $2', ['2021-01-01', own.json().id]);
    expect(await ids(ex.token, '/strata/schemes?limit=100')).toEqual([]);
  });

  it('staff and scheme-scoped assignments are unchanged', async () => {
    expect(await ids(await h.token('strata_manager'), '/strata/schemes?limit=100')).toEqual(expect.arrayContaining([A.id, B.id]));
    const scoped = (await h.identity([{ role: 'committee_member', scopeType: 'scheme', scopeId: B.id }])).token;
    expect(await ids(scoped, '/strata/schemes?limit=100')).toEqual([B.id]);
    expect((await as(scoped, `/portal/schemes/${B.id}/summary`)).statusCode).toBe(200);
  });

  it('tenants never reach each other', async () => {
    expect(await ids(owner, '/strata/schemes?limit=100')).not.toContain(otherTenant.id); // A → B
    expect((await as(owner, `/strata/schemes/${otherTenant.id}`)).statusCode).toBe(404);
    const b = await login('owner', 'Bea', 1);
    expect((await mgr('POST', `/strata/lots/${otherTenant.lot}/ownerships`, { contactId: b.contactId, validFrom: '2020-01-01' }, 1)).statusCode).toBe(201);
    expect(await ids(b.token, '/strata/schemes?limit=100')).toEqual([otherTenant.id]); // B → A
    expect((await as(b.token, `/strata/schemes/${A.id}`)).statusCode).toBe(404);
  });
});
