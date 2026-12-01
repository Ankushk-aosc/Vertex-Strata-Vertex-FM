// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProblemError, apiErrorMessage, fetchSchemes } from './vertexApi';
import { safeReturnTo } from '../auth/oidc';

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

describe('Strata API client', () => {
  it('sends the signed-in user bearer token', async () => {
    const cfg = { authBaseUrl: 'http://localhost:8080', oidcRealm: 'vertex', oidcClientId: 'vertex-strata' };
    window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1', ...cfg };
    // oidc-client-ts keeps the user under oidc.user:<authority>:<client_id>
    window.sessionStorage.setItem(
      'oidc.user:http://localhost:8080/realms/vertex:vertex-strata',
      JSON.stringify({ access_token: 'tok-123', token_type: 'Bearer', profile: {}, expires_at: Math.floor(Date.now() / 1000) + 300 })
    );
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ data: [] }), { status: 200 }));

    await expect(fetchSchemes()).resolves.toEqual([]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://api.test/api/v1/strata/schemes');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer tok-123');
  });

  it('throws the API problem instead of returning fallback data', async () => {
    window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ code: 'FORBIDDEN', detail: 'no' }), { status: 403 }));
    const err = await fetchSchemes().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiProblemError);
    expect(apiErrorMessage(err, 'x')).toBe('You do not have permission to view this.');
  });

  it('says when the API cannot be reached', () => {
    expect(apiErrorMessage(new TypeError('Failed to fetch'), 'x')).toMatch(/could not be reached/);
  });

  it('only returns to same-origin paths after sign-in', () => {
    expect(safeReturnTo('/app/reports/aged-debtors')).toBe('/app/reports/aged-debtors');
    expect(safeReturnTo('//evil.example')).toBe('/app/strata/dashboard');
  });
});
