// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchDocuments, fetchDownloadUrl, fileProblem, mimeFor, sha256Hex, sizeText, uploadDocument } from './documentsApi';

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
// jsdom's File has no arrayBuffer(); browsers do. Read it with jsdom's FileReader instead.
if (typeof File.prototype.arrayBuffer !== 'function') {
  File.prototype.arrayBuffer = function (this: File) {
    return new Promise<ArrayBuffer>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result as ArrayBuffer);
      r.onerror = () => reject(r.error);
      r.readAsArrayBuffer(this);
    });
  };
}
afterEach(() => vi.restoreAllMocks());

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('documents API', () => {
  it('lists the documents linked to a scheme and asks for a signed download URL', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ data: [] }));
    await fetchDocuments('scheme', 's1');
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/documents?entityType=scheme&entityId=s1');
    f.mockImplementation(async () => json({ url: 'https://store/x', expiresAt: 'z' }));
    expect((await fetchDownloadUrl('d1')).url).toBe('https://store/x');
    expect(f.mock.calls[1][0]).toBe('http://api.test/api/v1/documents/d1/download');
  });

  it('accepts only the types and size the API allows', () => {
    expect(mimeFor({ name: 'a.PDF', type: '' })).toBe('application/pdf');
    expect(mimeFor({ name: 'levies.csv', type: 'application/vnd.ms-excel' })).toBe('text/csv');
    expect(mimeFor({ name: 'a.exe', type: 'application/octet-stream' })).toBeNull();
    expect(fileProblem({ name: 'a.exe', type: '', size: 10 })).toMatch(/Only PDF/);
    expect(fileProblem({ name: 'a.pdf', type: 'application/pdf', size: 0 })).toMatch(/empty/);
    expect(fileProblem({ name: 'a.pdf', type: 'application/pdf', size: 26_214_401 })).toMatch(/25 MB/);
    expect(fileProblem({ name: 'a.pdf', type: 'application/pdf', size: 10 })).toBeNull();
    expect(sizeText(840 * 1024)).toBe('840 KB');
    expect(sizeText(2.4 * 1024 * 1024)).toBe('2.4 MB');
  });

  it('hashes with SHA-256 in hex', async () => {
    expect(await sha256Hex(new TextEncoder().encode('abc').buffer as ArrayBuffer)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('uploads in three steps: register with the hash, PUT the bytes to the presigned URL, then complete', async () => {
    const calls: Array<[string, RequestInit | undefined]> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      calls.push([String(url), init]);
      if (calls.length === 1) return json({ document: { id: 'd1' }, uploadUrl: 'https://store/quarantine/d1?sig=1' }, 201);
      if (calls.length === 2) return new Response(null, { status: 200 });
      return json({ id: 'd1', scanStatus: 'pending' }, 202);
    });
    const file = new File(['abc'], 'minutes.pdf', { type: 'application/pdf' });
    const doc = await uploadDocument(file, { title: 'AGM minutes', kind: 'minutes', links: [{ entityType: 'scheme', entityId: 's1' }] });
    expect(doc.scanStatus).toBe('pending');
    expect(calls[0][0]).toBe('http://api.test/api/v1/documents');
    expect(JSON.parse(String(calls[0][1]?.body))).toEqual({
      title: 'AGM minutes',
      kind: 'minutes',
      mime: 'application/pdf',
      sizeBytes: 3,
      sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      links: [{ entityType: 'scheme', entityId: 's1' }],
    });
    expect(calls[1][0]).toBe('https://store/quarantine/d1?sig=1');
    expect(calls[1][1]?.method).toBe('PUT');
    expect((calls[1][1]?.headers as Record<string, string>)['Content-Type']).toBe('application/pdf');
    expect((calls[1][1]?.headers as Record<string, string>).Authorization).toBeUndefined();
    expect(calls[2][0]).toBe('http://api.test/api/v1/documents/d1/complete');
    expect(calls[2][1]?.method).toBe('POST');
  });

  it('does not complete when the storage PUT fails', async () => {
    let n = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => (++n === 1 ? json({ document: { id: 'd1' }, uploadUrl: 'https://store/u' }, 201) : new Response('denied', { status: 403 })));
    await expect(uploadDocument(new File(['abc'], 'a.pdf', { type: 'application/pdf' }), { title: 't', kind: 'other', links: [] })).rejects.toThrow(/document storage \(403\)/);
    expect(n).toBe(2);
  });

  it('refuses a file the API would reject without calling it', async () => {
    const f = vi.spyOn(globalThis, 'fetch');
    await expect(uploadDocument(new File(['x'], 'a.exe'), { title: 't', kind: 'other', links: [] })).rejects.toThrow(/Only PDF/);
    expect(f).not.toHaveBeenCalled();
  });
});
