/** Test helpers shared by the platform and product app tests (import from '@vertex/web-platform/testing'). */
import { createMemoryHistory } from '@tanstack/react-router';
import { render } from '@testing-library/react';
import type { Me } from '@vertex/contracts';
import { vi } from 'vitest';
import type { Auth, Session } from './auth';
import type { RuntimeConfig } from './config';
import { ProductApp } from './ProductApp';
import type { ProductDefinition } from './router';

export const TEST_CONFIG: Pick<RuntimeConfig, 'apiBaseUrl' | 'appUrls'> = {
  apiBaseUrl: 'https://api.vertex.test/api/v1',
  appUrls: { strata: 'https://strata.vertex.test', fm: 'https://fm.vertex.test' },
};

export function meFixture(products: string[], permissions: string[], roles = [{ role: 'strata_manager', scopeType: 'tenant', scopeId: null }]): Me {
  return {
    user: { id: 'u1', name: 'Sam Manager', email: 'sam@example.test' },
    tenant: { id: 't1', name: 'Harbour Strata', products, currency: 'AUD' },
    membershipId: 'm1',
    roles,
    permissions,
    tenants: [
      { id: 't1', name: 'Harbour Strata', slug: 'harbour', products, currency: 'AUD' },
      { id: 't2', name: 'Other Co', slug: 'other', products: ['fm'], currency: 'NZD' },
    ],
  } as Me;
}

export function fakeAuth(session: Session | null, returnTo = '/app'): Auth & { login: ReturnType<typeof vi.fn>; verify: ReturnType<typeof vi.fn> } {
  return {
    session: vi.fn(async () => session),
    login: vi.fn(async () => {}),
    completeLogin: vi.fn(async () => returnTo),
    verify: vi.fn(async () => {}),
    refresh: vi.fn(async () => {}),
    logout: vi.fn(async () => {}),
  };
}

export const jsonFetch = (handler: (req: Request) => Response) =>
  vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(input instanceof Request ? input : new Request(new URL(String(input), 'http://localhost'), init)));

/**
 * A request's path and query relative to the API base, without the paging parameters (`limit`, `cursor`) that list
 * helpers add, so mocks can match a list by its path and its real filters.
 */
export function apiPath(req: Request, base = TEST_CONFIG.apiBaseUrl): string {
  const u = new URL(req.url);
  u.searchParams.delete('limit');
  u.searchParams.delete('cursor');
  const qs = u.searchParams.toString();
  return `${u.href.slice(0, u.href.length - u.search.length - u.hash.length).replace(base, '')}${qs ? `?${qs}` : ''}`;
}

export const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

/** Serves GET {apiBaseUrl}/me with `me`, 404 for anything else; asserts the bearer token is sent. */
export const meApi = (me: Me, token = 'tok') =>
  jsonFetch((req) => {
    if (req.headers.get('authorization') !== `Bearer ${token}`) return new Response(null, { status: 401 });
    return req.url === `${TEST_CONFIG.apiBaseUrl}/me` ? ok(me) : new Response(null, { status: 404 });
  });

export function renderProduct(definition: ProductDefinition, path: string, auth: Auth, fetchImpl: typeof fetch) {
  const history = createMemoryHistory({ initialEntries: [path] });
  return { history, ...render(<ProductApp definition={definition} config={TEST_CONFIG} auth={auth} fetch={fetchImpl} history={history} />) };
}
