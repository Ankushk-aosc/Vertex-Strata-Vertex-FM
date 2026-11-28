/**
 * Follow-up of BRD SF-03 + SF-04: GET /search lists a document only when the caller may open it, using the same
 * DocumentAccess.canRead check as GET /documents/{id} (staff assignment scope, ACL, visibility, own jobs).
 * Before, search showed every indexed document to any holder of a staff document role, whatever its scope, and none
 * to owners. Documents are not written to the search index by the app today (reindexTenant and uploads skip them), so
 * the leak was latent; this test indexes documents directly through SearchService.indexEntity, as an indexer would.
 *  - scheme-A-scoped manager: scheme A's document, not scheme B's;
 *  - owner of a lot in A: A's "owners" document, not A's staff-only document or B's;
 *  - tenant-wide staff: all; every listed document opens (200) and every unlisted one returns 404;
 *  - tenant isolation A → B and B → A.
 * Found while fixing it: DocumentAccess treated a tenant-wide owner or committee member as reaching every scheme, so an
 * owner of scheme A opened scheme B's "owners" documents (GET /documents/{id}, 200). It now reaches only the schemes of
 * its own lots / committee memberships (same rule as BRD SF-14).
 * The scoped-manager, owner and direct-open cases failed on the earlier code.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TenantTransaction } from '../../src/core/database';
import { SearchService } from '../../src/platform/search/search.service';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
const WORD = 'Quillowisp';
const mgr = (method: 'GET' | 'POST', url: string, body?: unknown, tenant = 0) => h.call(method, url, { role: 'strata_manager', body, tenant });
const q = (text: string, params: unknown[], tenant = 0) => asTenant(h.db, h.tenants[tenant]!, text, params);

async function scheme(name: string, tenant = 0) {
  const r = await mgr('POST', '/strata/schemes', { name, registrationNo: `SP-${Math.floor(10000 + Math.random() * 89999)}`, jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' }, tenant);
  expect(r.statusCode, r.body).toBe(201);
  const id = r.json().id as string;
  const lot = (await mgr('POST', `/strata/schemes/${id}/lots`, { lotNumber: '1', entitlement: 1 }, tenant)).json().id as string;
  return { id, lot };
}
/** A clean document linked to a scheme, indexed for search as an indexer would. */
async function doc(title: string, schemeId: string, visibility: string, tenant = 0) {
  const id = randomUUID();
  const t = h.tenants[tenant]!;
  await q("INSERT INTO platform.documents (id, tenant_id, kind, title, mime, size_bytes, sha256, storage_key, visibility, scan_status) VALUES ($1, $2, 'other', $3, 'application/pdf', 100, $4, $5, $6, 'clean')", [id, t, title, 'a'.repeat(64), `tenants/${t}/documents/${id}/v1`, visibility], tenant);
  await q("INSERT INTO platform.document_links (tenant_id, document_id, entity_type, entity_id) VALUES ($1, $2, 'scheme', $3)", [t, id, schemeId], tenant);
  await h.app.get(TenantTransaction).run(() => h.app.get(SearchService).indexEntity({ entityType: 'document', entityId: id, title: `${WORD} ${title}`, scopeKeys: ['tenant', `scheme:${schemeId}`] }), { tenantId: t });
  return id;
}
async function documentHits(token: string): Promise<string[]> {
  const r = await h.call('GET', `/search?q=${WORD}&types=document&limit=50`, { token });
  expect(r.statusCode, r.body).toBe(200);
  return (r.json().items as Array<{ entityType: string; entityId: string }>).filter((i) => i.entityType === 'document').map((i) => i.entityId).sort();
}

let A: { id: string; lot: string };
let B: { id: string; lot: string };
let aOwners: string;
let aStaff: string;
let bOwners: string;
let other: string; // tenant 1
let scopedMgr: string;
let owner: string;

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  A = await scheme('Docs A');
  B = await scheme('Docs B');
  aOwners = await doc('A by-laws', A.id, 'owners');
  aStaff = await doc('A staff notes', A.id, 'staff');
  bOwners = await doc('B by-laws', B.id, 'owners');
  const T = await scheme('Docs other tenant', 1);
  other = await doc('Other tenant by-laws', T.id, 'owners', 1);

  scopedMgr = (await h.identity([{ role: 'strata_manager', scopeType: 'scheme', scopeId: A.id }])).token;
  const c = await mgr('POST', '/contacts', { kind: 'person', firstName: 'Olive', lastName: 'Docs' });
  const o = await h.identity([{ role: 'owner' }]);
  await q('UPDATE platform.contacts SET user_id = $1 WHERE id = $2', [o.userId, c.json().id]);
  expect((await mgr('POST', `/strata/lots/${A.lot}/ownerships`, { contactId: c.json().id, validFrom: '2020-01-01' })).statusCode).toBe(201);
  owner = o.token;
});
afterAll(async () => h?.close());

describe('search lists only documents the caller may open', () => {
  it("a scheme-scoped manager finds its scheme's documents, not another scheme's", async () => {
    expect(await documentHits(scopedMgr)).toEqual([aOwners, aStaff].sort());
  });

  it('an owner finds the owners documents of its own scheme only', async () => {
    expect(await documentHits(owner)).toEqual([aOwners]);
  });

  it('tenant-wide staff find all; every listed document opens and every unlisted one is 404', async () => {
    const staff = await h.token('strata_manager');
    expect(await documentHits(staff)).toEqual([aOwners, aStaff, bOwners].sort());
    for (const token of [scopedMgr, owner, staff]) {
      const listed = new Set(await documentHits(token));
      for (const id of [aOwners, aStaff, bOwners]) {
        const r = await h.call('GET', `/documents/${id}`, { token });
        expect(r.statusCode, `${id}: ${r.body}`).toBe(listed.has(id) ? 200 : 404);
      }
    }
  });

  it("a tenant-wide owner cannot open another scheme's owners documents directly either (SF-14 in DocumentAccess)", async () => {
    expect((await h.call('GET', `/documents/${aOwners}`, { token: owner })).statusCode).toBe(200);
    expect((await h.call('GET', `/documents/${bOwners}`, { token: owner })).statusCode).toBe(404);
    expect((await h.call('GET', `/documents?entityType=scheme&entityId=${B.id}`, { token: owner })).json().data ?? []).toEqual([]);
  });

  it('tenants never reach each other', async () => {
    expect(await documentHits(await h.token('strata_manager'))).not.toContain(other); // A → B
    expect(await documentHits(await h.token('strata_manager', 1))).toEqual([other]); // B → B, not A
  });
});
