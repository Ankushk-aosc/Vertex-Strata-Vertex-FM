/**
 * BRD SF-04 (docs/17-brd): a document is read and written only within the caller's reach (RBAC.md document.read
 * staff ✔ within their assignment scope, committee/owner/occupier/fm_client ACL, technician/contractor O(job);
 * document.write staff ✔, technician/contractor O(job), fm_client O(request)).
 *  - scheme-scoped strata manager: documents linked to their scheme or its lots; nothing linked to scheme B, nothing
 *    unlinked that someone else uploaded; may not link a new document to scheme B;
 *  - property-scoped fm_coordinator: documents on their property and its work orders, not on another property;
 *  - client-scoped fm_client: "client" documents on its client's properties only, not on any property in the tenant;
 *  - technician: "contractor" documents on work orders assigned to them, not on other work orders;
 *  - contractor (supplier scope): may upload only to a work order assigned to their company, with visibility
 *    contractor or staff; never "owners" (explicit or by kind default), never to another work order;
 *  - tenant-wide staff read everything in the tenant; tenant isolation A → B and B → A.
 * The scheme, property, client, technician and contractor cases failed on the earlier code: staff roles read every
 * document of the tenant, any fm_client read a "client" document on any property, technicians and contractors read
 * nothing linked to their jobs, and an "own" uploader could choose any visibility and link to any record.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
const q = (text: string, params: unknown[], tenant = 0) => asTenant(h.db, h.tenants[tenant]!, text, params);
const as = (role: string, method: 'GET' | 'POST', url: string, body?: unknown, tenant = 0) => h.call(method, url, { role, body, tenant });
const PDF = { mime: 'application/pdf', sizeBytes: 100, sha256: 'a'.repeat(64) };

/** A document row straight in the database (the scan pipeline is covered by documents.test.ts). */
async function doc(visibility: string, links: Array<[string, string]>, tenant = 0) {
  const id = randomUUID();
  const t = h.tenants[tenant]!;
  await q("INSERT INTO platform.documents (id, tenant_id, kind, title, mime, size_bytes, sha256, storage_key, visibility) VALUES ($1, $2, 'other', 'Scope doc', 'application/pdf', 100, $3, $4, $5)", [id, t, 'a'.repeat(64), `tenants/${t}/documents/${id}/v1`, visibility], tenant);
  for (const [type, eid] of links) await q('INSERT INTO platform.document_links (tenant_id, document_id, entity_type, entity_id) VALUES ($1, $2, $3, $4)', [t, id, type, eid], tenant);
  return id;
}
const get = (id: string, token: string) => h.call('GET', `/documents/${id}`, { token });
const list = async (type: string, id: string, token: string) => {
  const r = await h.call('GET', `/documents?entityType=${type}&entityId=${id}`, { token });
  expect(r.statusCode, r.body).toBe(200);
  return (r.json().data as Array<{ id: string }>).map((d) => d.id);
};
const upload = (token: string, body: Record<string, unknown>) => h.call('POST', '/documents', { token, body: { title: 'Evidence', kind: 'photo', ...PDF, ...body } });

async function scheme(reg: string, tenant = 0) {
  const r = await as('strata_manager', 'POST', '/strata/schemes', { name: `Doc scope ${reg}`, registrationNo: reg, jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-07-01' }, tenant);
  expect(r.statusCode, r.body).toBe(201);
  const schemeId = r.json().id as string;
  const l = await as('strata_manager', 'POST', `/strata/schemes/${schemeId}/lots`, { lotNumber: '1', entitlement: 10 }, tenant);
  expect(l.statusCode, l.body).toBe(201);
  return { schemeId, lotId: l.json().id as string };
}
async function workOrder(propertyId: string) {
  const r = await as('fm_coordinator', 'POST', '/fm/work-orders', { propertyId, priority: 'P3', category: 'plumbing', description: 'Doc scope job' });
  expect(r.statusCode, r.body).toBe(201);
  return r.json().id as string;
}

let A: { schemeId: string; lotId: string };
let B: { schemeId: string; lotId: string };
let clientX: string;
let propA: string; // client X
let propB: string; // no client
let woA: string; // technician Tara
let woB: string; // nobody
let woC: string; // contractor company S
let schemeMgr: string;
let coordA: string;
let clientUser: string;
let tara: string;
let contractor: string;

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  A = await scheme('CTS 9101');
  B = await scheme('CTS 9102');
  clientX = (await as('fm_manager', 'POST', '/fm/clients', { name: 'Doc scope client X' })).json().id as string;
  propA = (await as('fm_manager', 'POST', '/fm/properties', { name: 'Doc scope property A', clientId: clientX })).json().id as string;
  propB = (await as('fm_manager', 'POST', '/fm/properties', { name: 'Doc scope property B' })).json().id as string;
  [woA, woB, woC] = [await workOrder(propA), await workOrder(propB), await workOrder(propA)];

  schemeMgr = (await h.identity([{ role: 'strata_manager', scopeType: 'scheme', scopeId: A.schemeId }])).token;
  coordA = (await h.identity([{ role: 'fm_coordinator', scopeType: 'property', scopeId: propA }])).token;
  clientUser = (await h.identity([{ role: 'fm_client', scopeType: 'client', scopeId: clientX }])).token;

  const t = h.tenants[0]!;
  const tech = await h.identity([{ role: 'technician' }]);
  const technicianId = randomUUID();
  await q("INSERT INTO fm.technicians (id, tenant_id, user_id, trades, hourly_rate_cents) VALUES ($1, $2, $3, ARRAY['plumbing'], 9000)", [technicianId, t, tech.userId]);
  const assigned = await as('fm_coordinator', 'POST', `/fm/work-orders/${woA}/assign`, { technicianId });
  expect(assigned.statusCode, assigned.body).toBe(200);
  tara = tech.token;

  const supplierId = randomUUID();
  await q("INSERT INTO common.suppliers (id, tenant_id, name) VALUES ($1, $2, 'Doc scope plumbing')", [supplierId, t]);
  await q("INSERT INTO fm.assignments (id, tenant_id, work_order_id, assignee_type, supplier_id, status) VALUES (gen_random_uuid(), $1, $2, 'supplier', $3, 'accepted')", [t, woC, supplierId]);
  contractor = (await h.identity([{ role: 'contractor', scopeType: 'supplier', scopeId: supplierId }])).token;
});
afterAll(async () => h?.close());

describe('SF-04 read scope', () => {
  it('scheme-scoped manager reads documents of their scheme and its lots, not scheme B or unlinked ones', async () => {
    const onA = await doc('staff', [['scheme', A.schemeId]]);
    const onLotA = await doc('staff', [['lot', A.lotId]]);
    const onB = await doc('staff', [['scheme', B.schemeId]]);
    const onLotB = await doc('owners', [['lot', B.lotId]]);
    const unlinked = await doc('staff', []);
    expect((await get(onA, schemeMgr)).statusCode).toBe(200);
    expect((await get(onLotA, schemeMgr)).statusCode).toBe(200);
    for (const id of [onB, onLotB, unlinked]) {
      expect((await get(id, schemeMgr)).statusCode).toBe(404);
      expect((await h.call('GET', `/documents/${id}/download`, { token: schemeMgr })).statusCode).toBe(404);
    }
    expect(await list('scheme', B.schemeId, schemeMgr)).toEqual([]);
    expect(await list('scheme', A.schemeId, schemeMgr)).toContain(onA);
  });

  it('property-scoped fm_coordinator reads documents on their property and its work orders only', async () => {
    const onPropA = await doc('staff', [['property', propA]]);
    const onWoA = await doc('staff', [['work_order', woA]]);
    const onPropB = await doc('staff', [['property', propB]]);
    const onWoB = await doc('staff', [['work_order', woB]]);
    const onScheme = await doc('staff', [['scheme', A.schemeId]]);
    expect((await get(onPropA, coordA)).statusCode).toBe(200);
    expect((await get(onWoA, coordA)).statusCode).toBe(200);
    for (const id of [onPropB, onWoB, onScheme]) expect((await get(id, coordA)).statusCode).toBe(404);
  });

  it("client-scoped fm_client reads 'client' documents on its own client's properties only", async () => {
    const mine = await doc('client', [['property', propA]]);
    const mineViaWo = await doc('client', [['work_order', woA]]);
    const notMine = await doc('client', [['property', propB]]);
    const staffOnly = await doc('staff', [['property', propA]]);
    expect((await get(mine, clientUser)).statusCode).toBe(200);
    expect((await get(mineViaWo, clientUser)).statusCode).toBe(200);
    expect((await get(notMine, clientUser)).statusCode).toBe(404);
    expect((await get(staffOnly, clientUser)).statusCode).toBe(404);
  });

  it("technician reads 'contractor' documents on their assigned work order, not on others", async () => {
    const onMine = await doc('contractor', [['work_order', woA]]);
    const onOther = await doc('contractor', [['work_order', woB]]);
    const staffOnMine = await doc('staff', [['work_order', woA]]);
    expect((await get(onMine, tara)).statusCode).toBe(200);
    expect(await list('work_order', woA, tara)).toEqual([onMine]);
    expect((await get(onOther, tara)).statusCode).toBe(404);
    expect((await get(staffOnMine, tara)).statusCode).toBe(404);
  });

  it('tenant-wide staff read every document of their tenant; tenants never see each other', async () => {
    const inA = await doc('staff', [['scheme', B.schemeId]]);
    const other = await scheme('CTS 9201', 1);
    const inB = await doc('staff', [['scheme', other.schemeId]], 1);
    expect((await as('strata_manager', 'GET', `/documents/${inA}`)).statusCode).toBe(200);
    expect((await as('fm_manager', 'GET', `/documents/${await doc('staff', [])}`)).statusCode).toBe(200);
    expect((await as('strata_manager', 'GET', `/documents/${inB}`, undefined, 1)).statusCode).toBe(200);
    expect((await as('strata_manager', 'GET', `/documents/${inA}`, undefined, 1)).statusCode).toBe(404); // B → A
    expect((await as('strata_manager', 'GET', `/documents/${inB}`)).statusCode).toBe(404); // A → B
  });
});

describe('SF-04 write scope', () => {
  it('scheme-scoped manager may link a new document to their scheme, not to scheme B', async () => {
    const ok = await upload(schemeMgr, { visibility: 'staff', links: [{ entityType: 'scheme', entityId: A.schemeId }] });
    expect(ok.statusCode, ok.body).toBe(201);
    const bad = await upload(schemeMgr, { visibility: 'staff', links: [{ entityType: 'lot', entityId: B.lotId }] });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().errors[0]).toMatchObject({ path: '/links/0/entityId', code: 'NOT_FOUND' });
  });

  it('contractor uploads only to their company\'s work order, with contractor or staff visibility', async () => {
    const owners = await upload(contractor, { visibility: 'owners', links: [{ entityType: 'work_order', entityId: woC }] });
    expect(owners.statusCode).toBe(422);
    expect(owners.json().errors[0]).toMatchObject({ path: '/visibility' });
    const byDefault = await upload(contractor, { kind: 'by_law', links: [{ entityType: 'work_order', entityId: woC }] }); // default "owners"
    expect(byDefault.statusCode).toBe(422);
    const elsewhere = await upload(contractor, { visibility: 'contractor', links: [{ entityType: 'work_order', entityId: woB }] });
    expect(elsewhere.statusCode).toBe(422);
    expect(elsewhere.json().errors[0]).toMatchObject({ path: '/links/0/entityId', code: 'NOT_FOUND' });
    const toScheme = await upload(contractor, { visibility: 'contractor', links: [{ entityType: 'scheme', entityId: A.schemeId }] });
    expect(toScheme.statusCode).toBe(422);
    const unlinked = await upload(contractor, { visibility: 'contractor' });
    expect(unlinked.statusCode).toBe(422);

    const ok = await upload(contractor, { visibility: 'contractor', links: [{ entityType: 'work_order', entityId: woC }] });
    expect(ok.statusCode, ok.body).toBe(201);
    expect((await get(ok.json().document.id, contractor)).statusCode).toBe(200);
  });
});
