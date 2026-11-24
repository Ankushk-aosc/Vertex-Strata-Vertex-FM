/**
 * VX-008 acceptance through the real stack: presigned PUT to SeaweedFS, clamd scan, magic-byte check, visibility.
 * SEC-10 (EICAR), SEC-11 (polyglot / mime spoof), DOC-01/02/03/05, TEN-04 (another tenant cannot obtain a URL).
 * Needs `docker compose up` (objectstore + clamav).
 */
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DocumentScanConsumer } from '../../src/platform/documents/document-scan.consumer';
import { DocumentsService } from '../../src/platform/documents/documents.service';
import { EICAR } from '../../src/platform/documents/clamav';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let schemeId: string;
let otherSchemeId: string;
let lotId: string;
let owner: { userId: string; token: string };
let occupier: { userId: string; token: string };
let committee: { userId: string; token: string };
let outsider: { userId: string; token: string };

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const PDF = Buffer.from('%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');

async function upload(body: Buffer, meta: { title: string; kind: string; mime: string; visibility?: string; links?: unknown[]; declaredSha?: string }, opts: { scan?: boolean; put?: boolean } = {}) {
  const init = await h.call('POST', '/documents', { role: 'strata_manager', body: { title: meta.title, kind: meta.kind, mime: meta.mime, sizeBytes: body.length, sha256: meta.declaredSha ?? sha(body), visibility: meta.visibility, links: meta.links } });
  expect(init.statusCode).toBe(201);
  const { document, uploadUrl } = init.json();
  if (opts.put !== false) {
    const put = await fetch(uploadUrl, { method: 'PUT', body, headers: { 'content-type': meta.mime } });
    expect(put.status).toBe(200);
  }
  if (opts.scan !== false && opts.put !== false) {
    expect((await h.call('POST', `/documents/${document.id}/complete`, { role: 'strata_manager' })).statusCode).toBe(202);
    await h.app.get(DocumentsService).scan(h.tenants[0]!, document.id);
  }
  return document.id as string;
}

const download = (id: string, token?: string, role = 'strata_manager') => h.call('GET', `/documents/${id}/download`, token ? { token } : { role });

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  const mk = async (reg: string) => (await h.call('POST', '/strata/schemes', { role: 'strata_manager', body: { name: `Docs ${reg}`, registrationNo: reg, jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-07-01' } })).json().id as string;
  schemeId = await mk('CTS 8001');
  otherSchemeId = await mk('CTS 8002');
  lotId = (await h.call('POST', `/strata/schemes/${schemeId}/lots`, { role: 'strata_manager', body: { lotNumber: '1', entitlement: 10 } })).json().id;

  // Owner of lot 1 (via their contact record), committee member of the scheme, an occupier, and an owner elsewhere.
  owner = await h.identity([{ role: 'owner', scopeType: 'lot', scopeId: lotId }]);
  committee = await h.identity([{ role: 'committee_member', scopeType: 'scheme', scopeId: schemeId }]);
  occupier = await h.identity([{ role: 'occupier', scopeType: 'lot', scopeId: lotId }]);
  outsider = await h.identity([{ role: 'owner', scopeType: 'scheme', scopeId: otherSchemeId }]);
  const t = h.tenants[0]!;
  const contact = (await asTenant(h.db, t, "INSERT INTO platform.contacts (id, tenant_id, kind, first_name, user_id) VALUES (gen_random_uuid(), $1, 'person', 'Owner', $2) RETURNING id", [t, owner.userId])).rows[0].id;
  await asTenant(h.db, t, "INSERT INTO strata.ownerships (id, tenant_id, lot_id, contact_id, valid_from) VALUES (gen_random_uuid(), $1, $2, $3, '2020-01-01')", [t, lotId, contact]);
});
afterAll(async () => h?.close());

describe('upload pipeline', () => {
  it('clean PDF: presigned PUT → complete → scan → promoted; the signed URL serves the exact bytes for 5 minutes', async () => {
    const id = await upload(PDF, { title: 'By-laws 2024', kind: 'by_law', mime: 'application/pdf', links: [{ entityType: 'scheme', entityId: schemeId }] });
    const meta = (await h.call('GET', `/documents/${id}`, { role: 'strata_manager' })).json();
    expect(meta).toMatchObject({ scanStatus: 'clean', visibility: 'owners', kind: 'by_law' }); // default visibility per DOCUMENT_RAG.md
    const res = await download(id);
    expect(res.statusCode).toBe(200);
    const { url, expiresAt } = res.json();
    expect(new Date(expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(300_000);
    expect(url).toContain('X-Amz-Expires=300');
    const file = await fetch(url);
    expect(file.status).toBe(200);
    expect(Buffer.from(await file.arrayBuffer()).equals(PDF)).toBe(true);
    expect(file.headers.get('content-disposition')).toMatch(/^attachment;/);
  });

  it('SEC-10: an EICAR upload is marked infected and is never downloadable', async () => {
    const id = await upload(Buffer.from(EICAR), { title: 'eicar.csv', kind: 'other', mime: 'text/csv' });
    expect((await h.call('GET', `/documents/${id}`, { role: 'strata_manager' })).json().scanStatus).toBe('infected');
    const res = await download(id);
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'DOCUMENT_REJECTED' });
    const audit = (await asTenant(h.db, h.tenants[0]!, "SELECT after FROM platform.audit_events WHERE entity_id = $1 AND action = 'document.scanned'", [id])).rows[0];
    expect(String(audit.after.reason)).toMatch(/eicar/i);
  });

  it('SEC-11: a polyglot (PDF header + JavaScript) and a mime-spoofed file are rejected', async () => {
    const polyglot = Buffer.from('%PDF-1.4\n1 0 obj << /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >> endobj\n%%EOF');
    const a = await upload(polyglot, { title: 'notice.pdf', kind: 'notice', mime: 'application/pdf' });
    const spoof = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(64, 0x90)]); // an executable declared as PNG
    const b = await upload(spoof, { title: 'photo.png', kind: 'photo', mime: 'image/png' });
    for (const id of [a, b]) {
      expect((await h.call('GET', `/documents/${id}`, { role: 'strata_manager' })).json().scanStatus).toBe('failed');
      expect((await download(id)).statusCode).toBe(409);
    }
  });

  it('a hash that does not match the declared sha256 fails the scan', async () => {
    const id = await upload(PDF, { title: 'x.pdf', kind: 'report', mime: 'application/pdf', declaredSha: 'a'.repeat(64) });
    expect((await h.call('GET', `/documents/${id}`, { role: 'strata_manager' })).json().scanStatus).toBe('failed');
  });

  it('DOC-05: download while the scan is pending → 409; complete before uploading → 409', async () => {
    const id = await upload(PDF, { title: 'pending.pdf', kind: 'report', mime: 'application/pdf' }, { scan: false });
    const res = await download(id);
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'DOCUMENT_NOT_READY' });
    const empty = await upload(PDF, { title: 'empty.pdf', kind: 'report', mime: 'application/pdf' }, { put: false });
    expect((await h.call('POST', `/documents/${empty}/complete`, { role: 'strata_manager' })).statusCode).toBe(409);
  });

  it('the worker path: document.uploaded is consumed once and scans the document', async () => {
    const id = await upload(PDF, { title: 'worker.pdf', kind: 'report', mime: 'application/pdf' }, { scan: false });
    expect((await h.call('POST', `/documents/${id}/complete`, { role: 'strata_manager' })).statusCode).toBe(202);
    const ev = (await asTenant(h.db, h.tenants[0]!, "SELECT id, payload FROM platform.outbox_events WHERE type = 'document.uploaded' AND payload->>'documentId' = $1", [id])).rows[0];
    const consumer = h.app.get(DocumentScanConsumer);
    const envelope = { id: ev.id, type: 'document.uploaded', version: 1, tenant_id: h.tenants[0]!, occurred_at: new Date().toISOString(), subject: null, data: ev.payload, trace_id: null };
    expect(await consumer.process(envelope)).toBe(true);
    expect(await consumer.process(envelope)).toBe(false); // duplicate delivery is a no-op
    expect((await h.call('GET', `/documents/${id}`, { role: 'strata_manager' })).json().scanStatus).toBe('clean');
  });
});

describe('visibility (BR-SH-03)', () => {
  let bylaw: string;
  let minutes: string;
  let insurance: string;

  beforeAll(async () => {
    bylaw = await upload(PDF, { title: 'By-laws', kind: 'by_law', mime: 'application/pdf', links: [{ entityType: 'scheme', entityId: schemeId }] });
    minutes = await upload(PDF, { title: 'Committee minutes', kind: 'minutes', mime: 'application/pdf', visibility: 'committee', links: [{ entityType: 'scheme', entityId: schemeId }] });
    insurance = await upload(PDF, { title: 'Insurance certificate', kind: 'insurance', mime: 'application/pdf', links: [{ entityType: 'scheme', entityId: schemeId }] });
  });

  it('DOC-01: the owner downloads the owners-visibility by-law (200)', async () => {
    expect((await download(bylaw, owner.token)).statusCode).toBe(200);
  });

  it('DOC-02: the owner gets 404 for committee-only minutes; a committee member gets 200', async () => {
    expect((await download(minutes, owner.token)).statusCode).toBe(404);
    expect((await download(minutes, committee.token)).statusCode).toBe(200);
  });

  it('DOC-03: an occupier gets 404 for the owners-only insurance certificate', async () => {
    expect((await download(insurance, occupier.token)).statusCode).toBe(404);
  });

  it('an owner of another scheme gets 404; lists only show what the caller may read', async () => {
    expect((await download(bylaw, outsider.token)).statusCode).toBe(404);
    const ownerList = (await h.call('GET', `/documents?entityType=scheme&entityId=${schemeId}`, { token: owner.token })).json().data.map((d: { title: string }) => d.title);
    expect(ownerList).toContain('By-laws');
    expect(ownerList).not.toContain('Committee minutes');
    const staffList = (await h.call('GET', `/documents?entityType=scheme&entityId=${schemeId}`, { role: 'strata_manager' })).json().data.map((d: { title: string }) => d.title);
    expect(staffList).toEqual(expect.arrayContaining(['By-laws', 'Committee minutes', 'Insurance certificate']));
  });

  it('TEN-04: another tenant cannot obtain a URL (404), and an explicit ACL overrides visibility', async () => {
    expect((await h.call('GET', `/documents/${bylaw}/download`, { role: 'strata_manager', tenant: 1 })).statusCode).toBe(404);
    const t = h.tenants[0]!;
    await asTenant(h.db, t, "INSERT INTO platform.document_acl (tenant_id, document_id, principal_type, principal_id, perm) VALUES ($1, $2, 'user', $3, 'read')", [t, minutes, owner.userId]);
    expect((await download(minutes, owner.token)).statusCode).toBe(200);
    expect((await download(minutes, committee.token)).statusCode).toBe(404); // ACL present: visibility no longer applies
  });
});
