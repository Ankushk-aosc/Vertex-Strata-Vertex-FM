// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { castVote, fetchDocuments, fetchLotStatement, fetchPortalHome, fetchWall, postToWall, startPortalPayment } from './portalApi';

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});

afterEach(() => vi.restoreAllMocks());

const ok = (body: unknown) => vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }));

describe('owner portal API (FE-05)', () => {
  it('reads the portal home', async () => {
    const f = ok({ asAt: '2026-12-01', currency: 'AUD', lots: [], committee: [] });
    await expect(fetchPortalHome()).resolves.toMatchObject({ lots: [] });
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/portal/home');
  });

  it('starts a payment for one lot with an Idempotency-Key and no charge ids by default', async () => {
    const f = ok({ checkoutSessionId: 'cs', checkoutUrl: 'https://pay.test/cs', amount: { amountCents: 100, currency: 'AUD' }, chargeIds: ['c'] });
    await startPortalPayment('11111111-1111-4111-8111-111111111111', 'key-1');
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('http://api.test/api/v1/portal/payments/intent');
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>)['Idempotency-Key']).toBe('key-1');
    expect(JSON.parse(String(init?.body))).toEqual({ lotId: '11111111-1111-4111-8111-111111111111' });
  });

  it('URL-encodes ids in paths', async () => {
    const f = ok({ lotId: 'x', openingBalance: {}, closingBalance: {}, lines: [] });
    await fetchLotStatement('a/b');
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/strata/lots/a%2Fb/ledger');
  });

  it('casts a vote for one lot', async () => {
    const f = ok({ motionId: 'm', lotId: 'l', choice: 'for', changed: false });
    await castVote('m', 'l', 'for');
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/strata/motions/m/votes');
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({ lotId: 'l', choice: 'for' });
  });

  it('reads and posts to the community wall only', async () => {
    const f = ok({ data: [] });
    await fetchWall('s');
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/strata/schemes/s/wall?wall=community');
    f.mockResolvedValue(new Response(JSON.stringify({ id: 'p' }), { status: 200 }));
    await postToWall('s', 'hello');
    expect(JSON.parse(String(f.mock.calls[1][1]?.body))).toEqual({ wall: 'community', body: 'hello' });
  });

  it('lists documents of a scheme', async () => {
    const f = ok({ data: [] });
    await fetchDocuments('scheme', 's');
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/documents?entityType=scheme&entityId=s');
  });
});
