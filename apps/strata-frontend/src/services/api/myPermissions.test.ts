// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchMyPermissions, resetMyPermissions } from './myPermissions';

afterEach(() => {
  vi.restoreAllMocks();
  resetMyPermissions();
});

describe('my permissions (FIX-10)', () => {
  it('reads permissions from GET /me once per page load', async () => {
    window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ permissions: ['strata.ledger.read', 7] }), { status: 200 }));
    const a = await fetchMyPermissions();
    const b = await fetchMyPermissions();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('http://api.test/api/v1/me');
    expect(a.has('strata.ledger.read')).toBe(true);
    expect(a.has('strata.payment.create')).toBe(false);
    expect(b).toBe(a);
  });

  it('asks again after a failure instead of keeping it', async () => {
    window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: 'down' }), { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ permissions: ['strata.payment.create'] }), { status: 200 }));
    await expect(fetchMyPermissions()).rejects.toBeTruthy();
    expect((await fetchMyPermissions()).has('strata.payment.create')).toBe(true);
  });
});
