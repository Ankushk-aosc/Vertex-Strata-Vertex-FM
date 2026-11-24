/**
 * Independent product deployment on the shared API:
 *  - FT-SH-01: a tenant may license Strata, FM or both; product routes of an unlicensed product are refused with
 *    403 PRODUCT_NOT_LICENSED — generated over every /strata and /fm route, all methods;
 *  - shared routes (identity, tenant context, suppliers) serve both products;
 *  - CORS: only the configured product app origins (STRATA_APP_URL, FM_APP_URL) are allowed, never "*".
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GRANTS } from '../../src/auth/rbac/catalog.generated';
import { PRODUCT_ROUTE_PREFIXES, productOfRoute } from '../../src/auth/product.guard';
import { listRoutes } from '../../src/auth/rbac/route-coverage';
import { type Harness, startHarness } from '../support/api-harness';

const STRATA_APP = 'http://localhost:5173';
const FM_APP = 'http://localhost:5174';

let h: Harness;
const STRATA_ONLY = 0;
const FM_ONLY = 1;
const BOTH = 2;

/** A role that holds the route's permission, so a refusal can only come from the product check. */
function roleFor(permission?: string): string {
  const roles = Object.entries(GRANTS as Record<string, Record<string, { access: string }>>);
  return roles.find(([r, g]) => r === 'tenant_admin' && g[permission ?? '']?.access === 'full')?.[0] ?? roles.find(([, g]) => g[permission ?? '']?.access === 'full')?.[0] ?? 'tenant_admin';
}
const concrete = (path: string) => path.replace(/:\w+/g, '00000000-0000-4000-8000-000000000000');

beforeAll(async () => {
  h = await startHarness({ tenants: 3 });
  await h.db.query("UPDATE platform.tenants SET products = ARRAY['strata'] WHERE id = $1", [h.tenants[STRATA_ONLY]]);
  await h.db.query("UPDATE platform.tenants SET products = ARRAY['fm'] WHERE id = $1", [h.tenants[FM_ONLY]]);
});
afterAll(async () => h?.close());

describe('product route ownership', () => {
  it('maps route templates to the product that owns them; shared routes belong to none', () => {
    expect(productOfRoute('/api/v1/strata/schemes/:id')).toBe('strata');
    expect(productOfRoute('/api/v1/fm')).toBe('fm');
    expect(productOfRoute('/api/v1/fmx/assets')).toBeUndefined();
    expect(productOfRoute('/api/v1/me')).toBeUndefined();
    expect(productOfRoute('/api/v1/suppliers/:id')).toBeUndefined();
  });

  it('every API route is either Strata, FM or shared — and both products have routes', () => {
    const routes = listRoutes(h.app);
    const strata = routes.filter((r) => r.path.startsWith('/strata/'));
    const fm = routes.filter((r) => r.path.startsWith('/fm/'));
    expect(strata.length).toBeGreaterThan(5);
    expect(fm.length).toBeGreaterThan(5);
    expect(PRODUCT_ROUTE_PREFIXES).toEqual({ strata: '/api/v1/strata', fm: '/api/v1/fm' });
  });
});

describe('FT-SH-01: product licence enforced on the shared API (generated over every product route)', () => {
  it.each([
    ['fm', STRATA_ONLY],
    ['strata', FM_ONLY],
  ] as const)('every /%s route is 403 PRODUCT_NOT_LICENSED for a tenant without it', async (product, tenant) => {
    const routes = listRoutes(h.app).filter((r) => r.path.startsWith(`/${product}/`));
    const wrong: string[] = [];
    for (const r of routes) {
      const res = await h.call(r.method as never, concrete(r.path), { role: roleFor(r.permission), tenant, body: r.method === 'GET' ? undefined : {}, headers: { 'idempotency-key': crypto.randomUUID() } });
      const code = res.statusCode === 403 ? (res.json() as { code?: string }).code : undefined;
      if (code !== 'PRODUCT_NOT_LICENSED') wrong.push(`${r.method} ${r.path} → ${res.statusCode} ${code ?? ''}`);
    }
    expect(wrong).toEqual([]);
  });

  it('the same routes work for a tenant that licenses the product, including one with both products', async () => {
    expect((await h.call('GET', '/strata/schemes', { tenant: STRATA_ONLY })).statusCode).toBe(200);
    expect((await h.call('GET', '/fm/assets', { role: 'fm_manager', tenant: FM_ONLY })).statusCode).toBe(200);
    expect((await h.call('GET', '/strata/schemes', { tenant: BOTH })).statusCode).toBe(200);
    expect((await h.call('GET', '/fm/assets', { role: 'fm_manager', tenant: BOTH })).statusCode).toBe(200);
  });

  it('shared platform routes serve both products: identity, tenant context and shared suppliers', async () => {
    for (const tenant of [STRATA_ONLY, FM_ONLY]) {
      const me = await h.call('GET', '/me', { tenant });
      expect(me.statusCode).toBe(200);
      expect(me.json().tenant.id).toBe(h.tenants[tenant]);
      expect((await h.call('GET', '/suppliers', { tenant })).statusCode).toBe(200);
    }
    expect((await h.call('GET', '/me', { tenant: STRATA_ONLY })).json().tenant.products).toEqual(['strata']);
    expect((await h.call('GET', '/me', { tenant: FM_ONLY })).json().tenant.products).toEqual(['fm']);
  });

  it('product licence does not override RBAC: a licensed tenant still needs the permission', async () => {
    const res = await h.call('POST', '/strata/schemes', { role: 'technician', tenant: BOTH, body: {} });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('FORBIDDEN');
  });
});

describe('CORS: only the configured product app origins', () => {
  const preflight = (origin: string, headers = 'authorization,idempotency-key') =>
    h.app.inject({ method: 'OPTIONS', url: '/api/v1/strata/schemes', headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': headers } });

  it.each([STRATA_APP, FM_APP])('allows a preflight from %s with the headers the apps send', async (origin) => {
    const res = await preflight(origin);
    expect(res.statusCode).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(origin);
    expect(String(res.headers['access-control-allow-headers']).toLowerCase()).toContain('authorization');
    expect(String(res.headers['access-control-allow-headers']).toLowerCase()).toContain('idempotency-key');
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it.each(['https://evil.example', 'http://localhost:5175', 'null'])('gives no allow-origin to %s (never "*")', async (origin) => {
    const res = await preflight(origin);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    const get = await h.app.inject({ method: 'GET', url: '/api/v1/me', headers: { origin } });
    expect(get.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('an allowed origin can read the response headers it needs, and the response varies by Origin', async () => {
    const res = await h.call('GET', '/me', { headers: { origin: FM_APP } });
    expect(res.statusCode).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(FM_APP);
    expect(String(res.headers['access-control-expose-headers'])).toContain('X-Request-Id');
    expect(String(res.headers['access-control-expose-headers'])).toContain('ETag');
    expect(String(res.headers.vary)).toMatch(/Origin/i);
  });
});
