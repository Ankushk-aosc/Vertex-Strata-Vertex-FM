/**
 * VX-004 acceptance: JWT validation, server-side membership and role resolution, /me and tenant switching.
 * Runs as app_user against the migrated database, with tokens signed by a local test issuer (test-issuer.ts).
 * Test IDs refer to docs/12-testing (API-AUTH, SEC, RBAC-N, INT-T).
 */
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/bootstrap';
import { LogCapture } from '../support/log-capture';
import { assertResponseContract, attachResponseContract } from '../support/response-contract';
import { type TestIdentity, type TestIssuer, addMembership, asTenant, createActiveTenant, createIdentity, startTestIssuer } from '../support/test-issuer';
import { connectAsApp } from './helpers';

const ROLE_CACHE_SECONDS = 1;
let app: NestFastifyApplication;
let db: pg.Client;
let issuer: TestIssuer;
let tenantA: string;
let tenantB: string;
let tenantSuspended: string;
let maya: TestIdentity;
const userIds: string[] = [];
const tenants: string[] = [];

const me = (token?: string, headers: Record<string, string> = {}) =>
  app.inject({ method: 'GET', url: '/api/v1/me', headers: token ? { authorization: `Bearer ${token}`, ...headers } : headers });

function expect401(res: Awaited<ReturnType<typeof me>>, invalidToken = true) {
  expect(res.statusCode).toBe(401);
  expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  expect(res.json()).toMatchObject({ code: 'UNAUTHENTICATED', status: 401 });
  expect(res.headers['www-authenticate']).toBe(invalidToken ? 'Bearer error="invalid_token"' : 'Bearer');
}

async function identity(tenantId: string, roles: string[] = [], opts: { linked?: boolean } = {}) {
  const id = await createIdentity(db, tenantId, roles, opts);
  userIds.push(id.userId);
  return id;
}

beforeAll(async () => {
  db = await connectAsApp();
  tenantA = await createActiveTenant(db, 'Auth test A');
  tenantB = await createActiveTenant(db, 'Auth test B');
  tenantSuspended = await createActiveTenant(db, 'Auth test suspended');
  await db.query("UPDATE platform.tenants SET status = 'suspended' WHERE id = $1", [tenantSuspended]);
  tenants.push(tenantA, tenantB, tenantSuspended);
  maya = await identity(tenantA, ['strata_manager']);
  await addMembership(db, tenantB, maya.userId, ['auditor']);
  issuer = await startTestIssuer();
  process.env.OIDC_JWKS_URL = issuer.jwksUrl;
  process.env.AUTH_ROLE_CACHE_SECONDS = String(ROLE_CACHE_SECONDS);
  app = await createApp({ logDestination: new LogCapture() });
  attachResponseContract(app);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

afterAll(async () => {
  await app?.close();
  assertResponseContract();
  for (const t of tenants) {
    await asTenant(db, t, 'DELETE FROM platform.role_assignments').catch(() => undefined);
    await asTenant(db, t, 'DELETE FROM platform.memberships').catch(() => undefined);
    await db.query('DELETE FROM platform.tenants WHERE id = $1', [t]).catch(() => undefined);
  }
  if (userIds.length) await db.query('DELETE FROM platform.users WHERE id = ANY($1)', [userIds]).catch(() => undefined);
  await issuer?.close();
  await db?.end();
});

describe('token validation', () => {
  it('API-AUTH-01: no token → 401 Problem with WWW-Authenticate: Bearer', async () => {
    expect401(await me(), false);
  });

  it('rejects a non-Bearer Authorization header', async () => {
    expect401(await me(undefined, { authorization: 'Basic dXNlcjpwYXNz' }));
  });

  it('SEC-06: alg "none" and a token signed with the wrong key → 401', async () => {
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: maya.subject, tid: tenantA, iss: 'http://localhost:8080/realms/vertex', aud: 'vertex-api', exp: now + 300, iat: now, typ: 'Bearer' })}.`;
    expect401(await me(none));
    expect401(await me(await issuer.sign({ sub: maya.subject, tid: tenantA }, { key: issuer.otherKey })));
  });

  it('API-AUTH-02: an expired token → 401 "expired"', async () => {
    const res = await me(await issuer.sign({ sub: maya.subject, tid: tenantA }, { exp: Math.floor(Date.now() / 1000) - 120 }));
    expect401(res);
    expect(res.json().detail).toMatch(/expired/);
  });

  it('rejects the wrong audience, the wrong issuer and an ID token', async () => {
    expect401(await me(await issuer.sign({ sub: maya.subject, tid: tenantA }, { aud: 'some-other-api' })));
    expect401(await me(await issuer.sign({ sub: maya.subject, tid: tenantA }, { iss: 'http://localhost:8080/realms/corp-idp' })));
    expect401(await me(await issuer.sign({ sub: maya.subject, tid: tenantA }, { typ: 'ID' })));
  });
});

describe('membership and tenant (server-side)', () => {
  it("API-AUTH-03: a tid where the user has no membership → 401; a missing or malformed tid → 401", async () => {
    const stranger = await createActiveTenant(db, 'Auth test stranger');
    tenants.push(stranger);
    expect401(await me(await issuer.sign({ sub: maya.subject, tid: stranger })));
    expect401(await me(await issuer.sign({ sub: maya.subject })));
    expect401(await me(await issuer.sign({ sub: maya.subject, tid: 'not-a-uuid' })));
  });

  it('rejects an unknown subject, a disabled user, a suspended tenant and an inactive membership', async () => {
    expect401(await me(await issuer.sign({ sub: randomUUID(), tid: tenantA })));

    const disabled = await identity(tenantA, ['strata_manager']);
    await db.query("UPDATE platform.users SET status = 'disabled' WHERE id = $1", [disabled.userId]);
    expect401(await me(await issuer.sign({ sub: disabled.subject, tid: tenantA })));

    const suspended = await identity(tenantSuspended, ['strata_manager']);
    expect401(await me(await issuer.sign({ sub: suspended.subject, tid: tenantSuspended })));

    const left = await identity(tenantA, ['strata_manager']);
    await asTenant(db, tenantA, "UPDATE platform.memberships SET status = 'inactive' WHERE id = $1", [left.membershipId]);
    expect401(await me(await issuer.sign({ sub: left.subject, tid: tenantA })));
  });

  it('GET /me returns roles from the database and ignores roles claimed in the token', async () => {
    const token = await issuer.sign({ sub: maya.subject, tid: tenantA, realm_access: { roles: ['platform_admin'] }, roles: ['platform_admin'] });
    const res = await me(token);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.user).toMatchObject({ id: maya.userId, email: maya.email });
    expect(body.tenant.id).toBe(tenantA);
    expect(body.permissions).toContain('strata.budget.approve');
    expect(body.permissions).not.toContain('platform.tenant.manage');
    expect(body.membershipId).toBe(maya.membershipId);
    expect(body.roles).toEqual([{ role: 'strata_manager', scopeType: 'tenant', scopeId: null, approvalLimitCents: null }]);
    expect(body.tenants.map((t: { id: string }) => t.id).sort()).toEqual([tenantA, tenantB].sort());
  });

  it('the same user in their other tenant gets that tenant\'s roles only', async () => {
    const res = await me(await issuer.sign({ sub: maya.subject, tid: tenantB }));
    expect(res.statusCode).toBe(200);
    expect(res.json().roles.map((r: { role: string }) => r.role)).toEqual(['auditor']);
  });

  it('RBAC-N14: a revoked role or membership stops working within the cache window', async () => {
    const user = await identity(tenantA, ['strata_accountant']);
    const token = await issuer.sign({ sub: user.subject, tid: tenantA });
    expect((await me(token)).json().roles.map((r: { role: string }) => r.role)).toEqual(['strata_accountant']);

    await asTenant(db, tenantA, 'DELETE FROM platform.role_assignments WHERE membership_id = $1', [user.membershipId]);
    // Within the window the cached roles may still apply (ADR-016 trade-off)...
    await new Promise((r) => setTimeout(r, ROLE_CACHE_SECONDS * 1000 + 200));
    // ...after it, the same unexpired token carries no role.
    expect((await me(token)).json().roles).toEqual([]);

    await asTenant(db, tenantA, "UPDATE platform.memberships SET status = 'inactive' WHERE id = $1", [user.membershipId]);
    await new Promise((r) => setTimeout(r, ROLE_CACHE_SECONDS * 1000 + 200));
    expect401(await me(token));
  });
});

describe('SSO first sign-in (INT-T-16)', () => {
  it('links a pre-provisioned user by verified email only when they have a membership in the token tenant', async () => {
    const pre = await identity(tenantA, ['strata_manager'], { linked: false });
    const brokeredSubject = randomUUID();
    // Unverified email: no link.
    expect401(await me(await issuer.sign({ sub: brokeredSubject, tid: tenantA, email: pre.email, email_verified: false })));
    // Verified, but the token's tenant is one where the user has no membership: no link.
    expect401(await me(await issuer.sign({ sub: brokeredSubject, tid: tenantB, email: pre.email, email_verified: true })));
    const unlinked = await db.query('SELECT kc_subject FROM platform.users WHERE id = $1', [pre.userId]);
    expect(unlinked.rows[0].kc_subject).toBeNull();
    // Verified and a member: linked, and later sign-ins resolve by subject.
    const res = await me(await issuer.sign({ sub: brokeredSubject, tid: tenantA, email: pre.email, email_verified: true }));
    expect(res.statusCode).toBe(200);
    expect(res.json().user.id).toBe(pre.userId);
    const linked = await db.query('SELECT kc_subject FROM platform.users WHERE id = $1', [pre.userId]);
    expect(linked.rows[0].kc_subject).toBe(brokeredSubject);
  });
});

describe('tenant switch', () => {
  it('refuses a tenant without an active membership (404) and validates the body (422)', async () => {
    const token = await issuer.sign({ sub: maya.subject, tid: tenantA });
    const stranger = await createActiveTenant(db, 'Auth test switch target');
    tenants.push(stranger);
    const notMember = await app.inject({ method: 'POST', url: '/api/v1/me/tenant-switch', headers: { authorization: `Bearer ${token}` }, payload: { tenantId: stranger } });
    expect(notMember.statusCode).toBe(404);
    const bad = await app.inject({ method: 'POST', url: '/api/v1/me/tenant-switch', headers: { authorization: `Bearer ${token}` }, payload: { tenantId: 'nope' } });
    expect(bad.statusCode).toBe(422);
  });
});

describe('public routes and the own_memberships policy', () => {
  it('health and readiness need no token', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/v1/health' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/healthz' })).statusCode).toBe(200);
  });

  it('app.user_id reveals only that user\'s memberships, for reading only', async () => {
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.user_id', $1, true)", [maya.userId]);
      const { rows } = await db.query('SELECT user_id FROM platform.memberships');
      expect(rows.length).toBe(2);
      expect(rows.every((r) => r.user_id === maya.userId)).toBe(true);
      // Writes still need the tenant setting (tenant_isolation WITH CHECK).
      await db.query('SAVEPOINT w');
      const err = await db
        .query("INSERT INTO platform.memberships (id, tenant_id, user_id) VALUES ($1, $2, $3)", [randomUUID(), tenantA, maya.userId])
        .then(() => null, (e: Error) => e);
      expect(err?.message).toMatch(/row-level security/);
      await db.query('ROLLBACK TO SAVEPOINT w');
      // No settings at all: nothing visible.
      await db.query("SELECT set_config('app.user_id', '', true)");
      expect((await db.query('SELECT count(*)::int AS n FROM platform.memberships')).rows[0].n).toBe(0);
    } finally {
      await db.query('ROLLBACK');
    }
  });
});
