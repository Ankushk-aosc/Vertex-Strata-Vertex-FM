// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { castVote, decideApproval, documentDownloadUrl, fetchBallot, fetchDocuments, fetchMyMeetings, fetchMyPendingApprovals, fetchPortalHome, fetchSchemeSummary, sizeText, startPortalPayment } from './ownerPortalApi';
import { ApiProblemError } from './vertexApi';

const json = (body: unknown, status = 200) => () => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
afterEach(() => vi.restoreAllMocks());

describe('owner portal API', () => {
  it('reads home and a committee scheme summary', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(json({ lots: [], committee: [] }));
    await fetchPortalHome();
    await fetchSchemeSummary('s1');
    expect(f.mock.calls.map((c) => c[0])).toEqual(['http://api.test/api/v1/portal/home', 'http://api.test/api/v1/portal/schemes/s1/summary']);
  });

  it('starts a payment for a lot with an Idempotency-Key', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(json({ checkoutSessionId: 'cs', checkoutUrl: 'https://pay.test/cs', amount: { amountCents: 100, currency: 'AUD' }, chargeIds: [] }, 201));
    const r = await startPortalPayment('lot-1', 'k1');
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('http://api.test/api/v1/portal/payments/intent');
    expect((init?.headers as Record<string, string>)['Idempotency-Key']).toBe('k1');
    expect(JSON.parse(String(init?.body))).toEqual({ lotId: 'lot-1' });
    expect(r.checkoutUrl).toBe('https://pay.test/cs');
  });

  it('lists my meetings, reads a ballot and casts a vote', async () => {
    const f = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementationOnce(json({ data: [{ id: 'm1' }] }))
      .mockImplementationOnce(json({ meeting: { id: 'm1' }, lots: [], motions: [] }))
      .mockImplementationOnce(json({ motionId: 'mo1', lotId: 'l1', choice: 'for', changed: false }));
    expect(await fetchMyMeetings()).toEqual([{ id: 'm1' }]);
    await fetchBallot('m1');
    await castVote('mo1', 'l1', 'for');
    expect(f.mock.calls.map((c) => c[0])).toEqual([
      'http://api.test/api/v1/strata/my-meetings',
      'http://api.test/api/v1/strata/meetings/m1/ballot',
      'http://api.test/api/v1/strata/motions/mo1/votes',
    ]);
    expect(JSON.parse(String(f.mock.calls[2][1]?.body))).toEqual({ lotId: 'l1', choice: 'for' });
  });

  it('passes a closed-voting refusal through as an API problem', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(json({ code: 'VOTING_CLOSED', detail: 'voting is open only while the meeting and the motion are open' }, 409));
    const err = await castVote('mo1', 'l1', 'against').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiProblemError);
    expect((err as ApiProblemError).message).toMatch(/voting is open only/);
  });

  it('lists documents of a scheme and gets a download address', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(json({ data: [{ id: 'd1', title: 'By-laws' }] })).mockImplementationOnce(json({ url: 'https://files.test/d1', expiresAt: 'x' }));
    expect(await fetchDocuments('scheme', 's1')).toEqual([{ id: 'd1', title: 'By-laws' }]);
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/documents?entityType=scheme&entityId=s1');
    expect((await documentDownloadUrl('d1')).url).toBe('https://files.test/d1');
    expect(f.mock.calls[1][0]).toBe('http://api.test/api/v1/documents/d1/download');
    expect(sizeText(512)).toBe('512 B');
    expect(sizeText(1536)).toBe('1.5 KB');
    expect(sizeText(3 * 1024 * 1024)).toBe('3.0 MB');
  });

  it('lists my pending approvals and decides one', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(json({ data: [] })).mockImplementationOnce(json({ id: 'a1', status: 'approved' }));
    await fetchMyPendingApprovals();
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/approvals?status=pending&mine=true');
    await decideApproval('a1', 'reject', 'over budget');
    expect(f.mock.calls[1][0]).toBe('http://api.test/api/v1/approvals/a1/decision');
    expect(JSON.parse(String(f.mock.calls[1][1]?.body))).toEqual({ decision: 'reject', comment: 'over budget' });
  });
});
