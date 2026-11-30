/**
 * VX-043 INT-T-12 / FR-IN-05 through the real resident-app route: POST /integrations/resident-apps/{provider}/requests
 * with an OAuth2 client-credentials token. The payload is the one apps/mocks sends (asserted in its own unit test).
 * Covers: the service principal comes from platform.api_clients (tenant, scope and property list from Vertex data);
 * repeat externalId → 200 with the same request; user and client tokens cannot cross route kinds; scope and property
 * limits; audit actor `api_client`; Idempotency-Key required.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let propertyA: string;
let propertyB: string;
let otherTenantProperty: string;

/** Registers an API client in tenant t and returns a client-credentials token for it. */
async function client(t: string, opts: { scopes?: string[]; propertyIds?: string[] | null; status?: string } = {}) {
  const kcClientId = `resident-${randomUUID().slice(0, 8)}`;
  await asTenant(h.db, t, 'INSERT INTO platform.api_clients (id, tenant_id, name, kc_client_id, scopes, scope_property_ids, status) VALUES ($1, $2, $3, $4, $5, $6, $7)', [
    randomUUID(),
    t,
    'Mock resident app',
    kcClientId,
    opts.scopes ?? ['fm.requests:write'],
    opts.propertyIds ?? null,
    opts.status ?? 'active',
  ]);
  // Keycloak client-credentials access token: subject is the service-account user, azp the client, no tid.
  return h.sign({ sub: randomUUID(), azp: kcClientId });
}

const payload = (externalId: string, propertyRef: string) => ({ externalId, propertyRef, category: 'plumbing', description: 'Leaking tap in unit 4', accessConsent: { granted: true } });
const post = (token: string, body: unknown, key: string | null = `resident-${randomUUID()}`, provider = 'mock') =>
  h.app.inject({ method: 'POST', url: `/api/v1/integrations/resident-apps/${provider}/requests`, headers: { authorization: `Bearer ${token}`, ...(key ? { 'idempotency-key': key } : {}) }, payload: body as never });

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  propertyA = (await h.call('POST', '/fm/properties', { role: 'fm_manager', body: { name: 'Harbour View' } })).json().id;
  propertyB = (await h.call('POST', '/fm/properties', { role: 'fm_manager', body: { name: 'Riverside' } })).json().id;
  otherTenantProperty = (await h.call('POST', '/fm/properties', { role: 'fm_manager', tenant: 1, body: { name: 'Elsewhere' } })).json().id;
  // The provider's own property reference, mapped to a Vertex property.
  await asTenant(h.db, h.tenants[0]!, "INSERT INTO platform.external_refs (tenant_id, provider, external_id, entity_type, entity_id) VALUES ($1, 'mock', 'CNP-PROP-7', 'property', $2)", [h.tenants[0], propertyA]);
});
afterAll(async () => {
  await h?.close();
});

describe('resident-app inbound requests (INT-T-12)', () => {
  it('creates a request from a client-credentials call and returns the same request for a repeated externalId', async () => {
    const token = await client(h.tenants[0]!);
    const first = await post(token, payload('CNP-1001', 'CNP-PROP-7'));
    expect(first.statusCode).toBe(201);
    const sr = first.json();
    expect(sr).toMatchObject({ propertyId: propertyA, category: 'plumbing', source: 'api' });

    // A retry with a fresh Idempotency-Key (e.g. after a timeout) is still the same request.
    const again = await post(token, payload('CNP-1001', 'CNP-PROP-7'));
    expect(again.statusCode).toBe(200);
    expect(again.json().id).toBe(sr.id);

    // Staff see it, with the provider reference.
    const listed = await h.call('GET', `/fm/service-requests?limit=100`, { role: 'fm_coordinator' });
    expect(listed.json().data.map((r: { id: string }) => r.id)).toContain(sr.id);
    const ref = await asTenant(h.db, h.tenants[0]!, "SELECT provider, external_id FROM platform.external_refs WHERE entity_type = 'service_request' AND entity_id = $1", [sr.id]);
    expect(ref.rows).toEqual([{ provider: 'mock', external_id: 'CNP-1001' }]);

    // The audit trail names the API client, not a user.
    const audit = await asTenant(h.db, h.tenants[0]!, "SELECT actor_type, actor_id FROM platform.audit_events WHERE action = 'fm.request.created' AND entity_id = $1", [sr.id]);
    expect(audit.rows[0]).toMatchObject({ actor_type: 'api_client' });
    expect(audit.rows[0]!.actor_id).not.toBeNull();
  });

  it('accepts a Vertex property id as propertyRef', async () => {
    const res = await post(await client(h.tenants[0]!), payload('CNP-1002', propertyB));
    expect(res.statusCode).toBe(201);
    expect(res.json().propertyId).toBe(propertyB);
  });

  it('requires the Idempotency-Key header and a valid body', async () => {
    const token = await client(h.tenants[0]!);
    expect((await post(token, payload('CNP-1003', 'CNP-PROP-7'), null)).statusCode).toBe(400);
    expect((await post(token, { externalId: 'CNP-1004', propertyRef: 'CNP-PROP-7' })).statusCode).toBe(422); // no description
    expect((await post(token, { ...payload('CNP-1005', 'CNP-PROP-7'), tenantId: h.tenants[1] })).statusCode).toBe(422); // unknown field refused
  });

  it('keeps users and API clients on their own routes', async () => {
    const userToken = await h.token('fm_coordinator');
    expect((await post(userToken, payload('CNP-1006', 'CNP-PROP-7'))).statusCode).toBe(401); // a user cannot pose as a client
    const clientToken = await client(h.tenants[0]!);
    const asUser = await h.app.inject({ method: 'GET', url: '/api/v1/fm/service-requests', headers: { authorization: `Bearer ${clientToken}` } });
    expect(asUser.statusCode).toBe(401); // a client token is not a user session
    expect((await post(await h.sign({ sub: randomUUID(), azp: 'never-registered' }), payload('CNP-1007', 'CNP-PROP-7'))).statusCode).toBe(401);
    // A client that is not active is refused: revoked, or still pending its ownership proof (BACKEND_AUDIT S7).
    expect((await post(await client(h.tenants[0]!, { status: 'revoked' }), payload('CNP-1008', 'CNP-PROP-7'))).statusCode).toBe(401);
    expect((await post(await client(h.tenants[0]!, { status: 'pending' }), payload('CNP-1008b', 'CNP-PROP-7'))).statusCode).toBe(401);
    const noToken = await h.app.inject({ method: 'POST', url: '/api/v1/integrations/resident-apps/mock/requests', headers: { 'idempotency-key': 'resident-none-1' }, payload: payload('CNP-1009', 'CNP-PROP-7') });
    expect(noToken.statusCode).toBe(401);
  });

  it('enforces the client scope and property list, and never reaches another tenant', async () => {
    expect((await post(await client(h.tenants[0]!, { scopes: ['strata.read'] }), payload('CNP-1010', 'CNP-PROP-7'))).statusCode).toBe(403);

    const limited = await client(h.tenants[0]!, { propertyIds: [propertyA] });
    expect((await post(limited, payload('CNP-1011', 'CNP-PROP-7'))).statusCode).toBe(201);
    const outside = await post(limited, payload('CNP-1012', propertyB));
    expect(outside.statusCode).toBe(422);
    expect(outside.json().errors[0]).toMatchObject({ path: '/propertyRef', code: 'NOT_FOUND' });

    // A property id from another tenant is invisible under RLS: same answer as a property that does not exist.
    const cross = await post(await client(h.tenants[0]!), payload('CNP-1013', otherTenantProperty));
    expect(cross.statusCode).toBe(422);
    expect(cross.json().errors[0]).toMatchObject({ path: '/propertyRef', code: 'NOT_FOUND' });
    // The same externalId in another tenant is a different request (refs are per tenant).
    const t2 = await client(h.tenants[1]!);
    const otherTenant = await post(t2, payload('CNP-1001', otherTenantProperty));
    expect(otherTenant.statusCode).toBe(201);
    expect(otherTenant.json().propertyId).toBe(otherTenantProperty);
  });
});
