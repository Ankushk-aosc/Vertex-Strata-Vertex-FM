// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchPayLink, payLinkErrorMessage, startPayLinkCheckout } from './payLinkApi';
import { ApiProblemError } from './vertexApi';
import { safeCheckoutUrl } from '../../features/owners/PayLinkPage';

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

const view = { scheme: 'Harbour View', lotNumber: '4', crn: '1234', charges: [], total: { amountCents: 0, currency: 'AUD' } };

describe('owner pay link (FIX-10)', () => {
  it('reads GET /pay/{token} without a sign-in token, with the token URL-encoded', async () => {
    window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1', authBaseUrl: 'http://localhost:8080', oidcRealm: 'vertex', oidcClientId: 'vertex-strata' };
    // Even with a staff session in this tab, the public pay link must not send it.
    window.sessionStorage.setItem('oidc.user:http://localhost:8080/realms/vertex:vertex-strata', JSON.stringify({ access_token: 'staff', token_type: 'Bearer', profile: {}, expires_at: Math.floor(Date.now() / 1000) + 300 }));
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(view), { status: 200 }));
    await expect(fetchPayLink('a/b?c')).resolves.toEqual(view);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://api.test/api/v1/pay/a%2Fb%3Fc');
    expect((init?.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('starts checkout for the chosen charges only', async () => {
    window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ checkoutSessionId: 'cs', url: 'https://pay.test/cs', amount: { amountCents: 100, currency: 'AUD' } }), { status: 200 }));
    await startPayLinkCheckout('tok', ['c1']);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://api.test/api/v1/pay/tok/checkout');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ chargeIds: ['c1'] });
  });

  it('sends no charge ids to pay every open charge', async () => {
    window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ checkoutSessionId: 'cs', url: 'https://pay.test/cs', amount: { amountCents: 100, currency: 'AUD' } }), { status: 200 }));
    await startPayLinkCheckout('tok');
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({});
  });

  it('an invalid or expired link says so and shows no balance', async () => {
    window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ code: 'NOT_FOUND', detail: 'This payment link is invalid or has expired' }), { status: 404 }));
    const err = await fetchPayLink('bad').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiProblemError);
    expect(payLinkErrorMessage(err, 'x')).toMatch(/invalid or has expired/);
    expect(payLinkErrorMessage(new ApiProblemError(500, { detail: 'An unexpected error occurred' }), 'x')).toMatch(/Nothing has been charged/);
  });

  it('only follows an http(s) checkout address', () => {
    expect(safeCheckoutUrl('https://pay.test/cs')).toBe('https://pay.test/cs');
    expect(safeCheckoutUrl('javascript:alert(1)')).toBeNull();
    expect(safeCheckoutUrl('data:text/html,x')).toBeNull();
    expect(safeCheckoutUrl(undefined)).toBeNull();
  });
});
