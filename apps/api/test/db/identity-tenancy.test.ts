/**
 * M02 Identity, Tenancy & Access tests:
 *  - VX-004: local password disabled for SSO domains (FT-SH-03)
 *  - GAP-01: tenant lifecycle, configuration, step-up MFA on SSO config, audited platform_admin path, RBAC-N08
 *  - GAP-02: magic-link invites, api_clients CRUD/revoke, home-realm discovery, logout + sessions_audit, tenant isolation
 */
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { KeycloakAdmin } from '../../src/auth/keycloak-admin';
import { createApp } from '../../src/bootstrap';
import { LogCapture } from '../support/log-capture';
import { assertResponseContract, attachResponseContract } from '../support/response-contract';
import { type TestIdentity, type TestIssuer, asTenant, createActiveTenant, createIdentity, startTestIssuer } from '../support/test-issuer';
import { connectAsApp } from './helpers';

let app: NestFastifyApplication;
let db: pg.Client;
let issuer: TestIssuer;
let tenantA: string;
let tenantB: string;
let platformAdminA: TestIdentity;
let tenantAdminA: TestIdentity;
let tenantAdminB: TestIdentity;
let ssoUserA: TestIdentity;
const createdTenants: string[] = [];
const createdUsers: string[] = [];

const call = (
  method: 'GET' | 'POST' | 'PATCH',
  url: string,
  opts: { token?: string; body?: unknown } = {},
) =>
  app.inject({
    method,
    url: `/api/v1${url}`,
    headers: {
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      ...(opts.body ? { 'content-type': 'application/json' } : {}),
    },
    payload: opts.body as Record<string, unknown> | undefined,
  });

beforeAll(async () => {
  db = await connectAsApp();
  tenantA = await createActiveTenant(db, 'M02 Tenant A');
  tenantB = await createActiveTenant(db, 'M02 Tenant B');
  createdTenants.push(tenantA, tenantB);

  platformAdminA = await createIdentity(db, tenantA, ['platform_admin']);
  tenantAdminA = await createIdentity(db, tenantA, ['tenant_admin']);
  tenantAdminB = await createIdentity(db, tenantB, ['tenant_admin']);
  ssoUserA = await createIdentity(db, tenantA, ['strata_manager']);
  createdUsers.push(platformAdminA.userId, tenantAdminA.userId, tenantAdminB.userId, ssoUserA.userId);

  // Set ssoUserA's email to @sso-corp.example and enable SSO lockout on tenantA
  await db.query('UPDATE platform.users SET email = $1 WHERE id = $2', [`staff-${ssoUserA.userId.slice(0, 6)}@sso-corp.example`, ssoUserA.userId]);
  await db.query(
    `UPDATE platform.tenants SET settings = $1::jsonb WHERE id = $2`,
    [JSON.stringify({ sso: { localPasswordDisabled: true, domains: ['sso-corp.example'], idpAlias: 'corp-idp' } }), tenantA],
  );

  issuer = await startTestIssuer();
  process.env.OIDC_JWKS_URL = issuer.jwksUrl;
  process.env.AUTH_ROLE_CACHE_SECONDS = '0';
  app = await createApp({ logDestination: new LogCapture() });
  attachResponseContract(app);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  // Logout revokes sessions through Keycloak's admin API. CI runs no Keycloak, and an empty
  // KEYCLOAK_ADMIN_CLIENT_SECRET does not switch it off (local config drops empty values and uses the dev
  // default), so only that external call is replaced: it reports "not revoked", as when no secret is set.
  // The logout route, sessions_audit and tenant isolation below run for real.
  vi.spyOn(app.get(KeycloakAdmin), 'logoutUser').mockResolvedValue(false);
});

afterAll(async () => {
  await app?.close();
  assertResponseContract();
  for (const t of createdTenants) {
    await asTenant(db, t, 'DELETE FROM platform.sessions_audit').catch(() => undefined);
    await asTenant(db, t, 'DELETE FROM platform.user_invites').catch(() => undefined);
    await asTenant(db, t, 'DELETE FROM platform.api_clients').catch(() => undefined);
    await asTenant(db, t, 'DELETE FROM platform.audit_events').catch(() => undefined);
    await asTenant(db, t, 'DELETE FROM platform.outbox_events').catch(() => undefined);
    await asTenant(db, t, 'DELETE FROM platform.role_assignments').catch(() => undefined);
    await asTenant(db, t, 'DELETE FROM platform.memberships').catch(() => undefined);
    await db.query('DELETE FROM platform.tenants WHERE id = $1', [t]).catch(() => undefined);
  }
  if (createdUsers.length) await db.query('DELETE FROM platform.users WHERE id = ANY($1)', [createdUsers]).catch(() => undefined);
  await issuer?.close();
  await db?.end();
});

describe('VX-004: SSO local password lockout (FT-SH-03)', () => {
  it('blocks local password token for SSO-enforced domain and allows federated SSO token', async () => {
    const localToken = await issuer.sign({ sub: ssoUserA.subject, tid: tenantA });
    const blocked = await call('GET', '/me', { token: localToken });
    expect(blocked.statusCode).toBe(401);
    expect(blocked.json().detail).toMatch(/Local password login is disabled/);

    const ssoToken = await issuer.sign({ sub: ssoUserA.subject, tid: tenantA, identity_provider: 'corp-idp' });
    const ok = await call('GET', '/me', { token: ssoToken });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().tenant.id).toBe(tenantA);
  });
});

describe('GAP-01: Tenant lifecycle, config, step-up MFA & RBAC-N08', () => {
  it('enforces platform_admin only (RBAC-N08), lifecycle transitions, step-up MFA on SSO config, and export', async () => {
    const mgrToken = await issuer.sign({ sub: tenantAdminA.subject, tid: tenantA });
    expect((await call('GET', '/platform/tenants', { token: mgrToken })).statusCode).toBe(403);

    // MFA 20 minutes old: enough for the staff baseline (P0-05), too old for step-up.
    const adminNoMfa = await issuer.sign({ sub: platformAdminA.subject, tid: tenantA, amr: ['pwd', 'otp'], auth_time: Math.floor(Date.now() / 1000) - 20 * 60 });
    const slug = `m02-co-${randomUUID().slice(0, 6)}`;
    const created = await call('POST', '/platform/tenants', {
      token: adminNoMfa,
      body: { name: 'M02 Co', slug, products: ['strata'], status: 'provisioning' },
    });
    expect(created.statusCode).toBe(201);
    const tid = created.json().id as string;
    createdTenants.push(tid);

    // Invalid transition provisioning -> offboarding returns 409
    const badTx = await call('POST', `/platform/tenants/${tid}/transitions`, {
      token: adminNoMfa,
      body: { to: 'offboarding' },
    });
    expect(badTx.statusCode).toBe(409);

    // Valid transitions: provisioning -> active -> suspended -> active -> offboarding
    expect((await call('POST', `/platform/tenants/${tid}/transitions`, { token: adminNoMfa, body: { to: 'active' } })).statusCode).toBe(200);
    expect((await call('POST', `/platform/tenants/${tid}/transitions`, { token: adminNoMfa, body: { to: 'suspended' } })).statusCode).toBe(200);
    expect((await call('POST', `/platform/tenants/${tid}/transitions`, { token: adminNoMfa, body: { to: 'active' } })).statusCode).toBe(200);
    const offb = await call('POST', `/platform/tenants/${tid}/transitions`, { token: adminNoMfa, body: { to: 'offboarding', reason: 'Contract ended' } });
    expect(offb.statusCode).toBe(200);
    expect(offb.json().settings.offboarding.purgeAfter).toBeTruthy();

    // Updating SSO config without fresh MFA -> 403 STEP_UP_MFA_REQUIRED
    const noMfaPatch = await call('PATCH', `/platform/tenants/${tid}`, {
      token: adminNoMfa,
      body: { settings: { sso: { localPasswordDisabled: true, domains: ['m02.example'], idpAlias: 'corp-idp' } } },
    });
    expect(noMfaPatch.statusCode).toBe(403);
    expect(noMfaPatch.json().code).toBe('STEP_UP_MFA_REQUIRED');

    // With fresh MFA -> 200
    const adminMfa = await issuer.sign({ sub: platformAdminA.subject, tid: tenantA, amr: ['pwd', 'otp'], auth_time: Math.floor(Date.now() / 1000) });
    const okPatch = await call('PATCH', `/platform/tenants/${tid}`, {
      token: adminMfa,
      body: { timezone: 'Australia/Sydney', settings: { sso: { localPasswordDisabled: true, domains: ['m02.example'], idpAlias: 'corp-idp' } } },
    });
    expect(okPatch.statusCode).toBe(200);
    expect(okPatch.json().timezone).toBe('Australia/Sydney');

    const exp = await call('GET', `/platform/tenants/${tid}/export`, { token: adminMfa });
    expect(exp.statusCode).toBe(200);
    expect(exp.json().tenant.id).toBe(tid);
  });
});

describe('GAP-02: Invites, API clients, home-realm, logout & tenant isolation', () => {
  it('supports magic-link invite creation and one-time acceptance', async () => {
    const adminToken = await issuer.sign({ sub: tenantAdminA.subject, tid: tenantA });
    const email = `invited-${randomUUID().slice(0, 6)}@test.example`;
    const inv = await call('POST', '/identity/invites', {
      token: adminToken,
      body: { email, name: 'Invited User', roles: [{ role: 'strata_manager', scopeType: 'tenant' }] },
    });
    expect(inv.statusCode).toBe(201);
    const inviteToken = inv.json().token as string;
    expect(inviteToken).toBeTruthy();

    // Tenant B cannot see Tenant A's invite
    const tokenB = await issuer.sign({ sub: tenantAdminB.subject, tid: tenantB });
    const listB = await call('GET', '/identity/invites', { token: tokenB });
    expect(listB.statusCode).toBe(200);
    expect(listB.json().items.some((i: { email: string }) => i.email === email)).toBe(false);

    // Accept invite (@Public)
    const acc = await call('POST', '/identity/invites/accept', { body: { token: inviteToken } });
    expect(acc.statusCode).toBe(200);
    expect(acc.json().accepted).toBe(true);
    createdUsers.push(acc.json().userId);

    // Replay returns 409
    const replay = await call('POST', '/identity/invites/accept', { body: { token: inviteToken } });
    expect(replay.statusCode).toBe(409);
  });

  it('BACKEND_AUDIT S1: a tenant admin cannot invite a platform admin, and no invite is stored', async () => {
    const adminToken = await issuer.sign({ sub: tenantAdminA.subject, tid: tenantA });
    const email = `escalate-${randomUUID().slice(0, 6)}@test.example`;
    const res = await call('POST', '/identity/invites', {
      token: adminToken,
      body: { email, name: 'Would-be platform admin', roles: [{ role: 'platform_admin', scopeType: 'tenant' }] },
    });
    expect([403, 422]).toContain(res.statusCode);
    const stored = await asTenant(db, tenantA, 'SELECT count(*)::int AS n FROM platform.user_invites WHERE email = $1', [email]);
    expect(stored.rows[0].n).toBe(0);

    // A user without tenant-wide user management cannot invite at all.
    const mgrToken = await issuer.sign({ sub: ssoUserA.subject, tid: tenantA, identity_provider: 'corp-idp' });
    const byMgr = await call('POST', '/identity/invites', {
      token: mgrToken,
      body: { email: `x-${email}`, name: 'Owner', roles: [{ role: 'owner', scopeType: 'tenant' }] },
    });
    expect(byMgr.statusCode).toBe(403);
  });

  it('BACKEND_AUDIT S5: two simultaneous accepts grant the roles once; a disabled account stays disabled', async () => {
    const adminToken = await issuer.sign({ sub: tenantAdminA.subject, tid: tenantA });
    const email = `race-${randomUUID().slice(0, 6)}@test.example`;
    const inv = await call('POST', '/identity/invites', {
      token: adminToken,
      body: { email, name: 'Race User', roles: [{ role: 'strata_manager', scopeType: 'tenant' }] },
    });
    expect(inv.statusCode).toBe(201);
    const token = inv.json().token as string;

    const [a, b] = await Promise.all([
      call('POST', '/identity/invites/accept', { body: { token } }),
      call('POST', '/identity/invites/accept', { body: { token } }),
    ]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 409]);
    const userId = (a.statusCode === 200 ? a : b).json().userId as string;
    createdUsers.push(userId);
    const grants = await asTenant(
      db,
      tenantA,
      `SELECT count(*)::int AS n FROM platform.role_assignments ra JOIN platform.memberships m ON m.id = ra.membership_id
       WHERE m.user_id = $1 AND ra.role = 'strata_manager'`,
      [userId],
    );
    expect(grants.rows[0].n).toBe(1);

    // A platform-disabled user accepting a new invite stays disabled and gets no roles.
    await db.query(`UPDATE platform.users SET status = 'disabled' WHERE id = $1`, [userId]);
    const inv2 = await call('POST', '/identity/invites', {
      token: adminToken,
      body: { email, name: 'Race User', roles: [{ role: 'auditor', scopeType: 'tenant' }] },
    });
    expect(inv2.statusCode).toBe(201);
    const acc2 = await call('POST', '/identity/invites/accept', { body: { token: inv2.json().token as string } });
    expect(acc2.statusCode).toBe(409);
    const status = await db.query('SELECT status FROM platform.users WHERE id = $1', [userId]);
    expect(status.rows[0].status).toBe('disabled');
    const auditorGrants = await asTenant(
      db,
      tenantA,
      `SELECT count(*)::int AS n FROM platform.role_assignments ra JOIN platform.memberships m ON m.id = ra.membership_id
       WHERE m.user_id = $1 AND ra.role = 'auditor'`,
      [userId],
    );
    expect(auditorGrants.rows[0].n).toBe(0);
  });

  it('manages api_clients with tenant isolation (A->A allowed, A->B & B->A denied)', async () => {
    const tokenA = await issuer.sign({ sub: tenantAdminA.subject, tid: tenantA });
    const tokenB = await issuer.sign({ sub: tenantAdminB.subject, tid: tenantB });
    const kcClientId = `client-${randomUUID().slice(0, 8)}`;

    const created = await call('POST', '/identity/api-clients', {
      token: tokenA,
      body: { name: 'Resident Sync', kcClientId, scopes: ['fm.requests:write'] },
    });
    expect(created.statusCode).toBe(201);
    const clientId = created.json().id as string;

    // B cannot see A's client or revoke it (404)
    const listB = await call('GET', '/identity/api-clients', { token: tokenB });
    expect(listB.json().items.some((c: { id: string }) => c.id === clientId)).toBe(false);
    expect((await call('POST', `/identity/api-clients/${clientId}/revoke`, { token: tokenB })).statusCode).toBe(404);

    // A revokes A's client
    const rev = await call('POST', `/identity/api-clients/${clientId}/revoke`, { token: tokenA });
    expect(rev.statusCode).toBe(200);
    expect(rev.json().status).toBe('revoked');
  });

  it('BACKEND_AUDIT S7: a registered client id grants nothing until the integration proves it owns it', async () => {
    const tokenA = await issuer.sign({ sub: tenantAdminA.subject, tid: tenantA });
    const tokenB = await issuer.sign({ sub: tenantAdminB.subject, tid: tenantB });
    const kcClientId = `partner-${randomUUID().slice(0, 8)}`;
    // What the partner integration would call with: its own client-credentials token (azp = its Keycloak client).
    const clientToken = await issuer.sign({ sub: randomUUID(), azp: kcClientId });
    const otherClientToken = await issuer.sign({ sub: randomUUID(), azp: `someone-else-${randomUUID().slice(0, 6)}` });
    const inbound = (token: string) =>
      app.inject({ method: 'POST', url: '/api/v1/integrations/resident-apps/mock/requests', headers: { authorization: `Bearer ${token}`, 'idempotency-key': `s7-${randomUUID()}`, 'content-type': 'application/json' }, payload: {} });

    // Tenant B squats the id first; tenant A registers the same id. Both are pending and grant nothing.
    const squat = await call('POST', '/identity/api-clients', { token: tokenB, body: { name: 'Squatter', kcClientId, scopes: ['fm.requests:write'] } });
    const reg = await call('POST', '/identity/api-clients', { token: tokenA, body: { name: 'Partner', kcClientId, scopes: ['fm.requests:write'] } });
    expect([squat.statusCode, reg.statusCode]).toEqual([201, 201]);
    expect(reg.json()).toMatchObject({ status: 'pending', kcClientId });
    expect(reg.json().verificationCode).toMatch(/^vxc_/);
    const { id, verificationCode } = reg.json() as { id: string; verificationCode: string };
    const stored = await asTenant(db, tenantA, 'SELECT verification_hash FROM platform.api_clients WHERE id = $1', [id]);
    expect(stored.rows[0].verification_hash).not.toContain(verificationCode);
    expect((await inbound(clientToken)).statusCode).toBe(401);

    // The same tenant cannot hold two live rows for one client id.
    expect((await call('POST', '/identity/api-clients', { token: tokenA, body: { name: 'Again', kcClientId, scopes: ['fm.requests:write'] } })).statusCode).toBe(409);

    // Wrong proof fails with one answer: a user token, another client's token, a wrong code, or no token at all.
    const verify = (token: string | undefined, body: unknown) =>
      app.inject({ method: 'POST', url: '/api/v1/identity/api-clients/verify', headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' }, payload: body as Record<string, unknown> });
    expect((await verify(undefined, { apiClientId: id, code: verificationCode })).statusCode).toBe(401);
    expect((await verify(undefined, {})).statusCode).toBe(401); // QA-D02: no token is 401 before the body is validated
    expect((await verify('not-a-jwt', {})).statusCode).toBe(401);
    expect((await verify(tokenA, { apiClientId: id, code: verificationCode })).statusCode).toBe(401);
    expect((await verify(otherClientToken, { apiClientId: id, code: verificationCode })).json().code).toBe('VERIFICATION_FAILED');
    expect((await verify(clientToken, { apiClientId: id, code: `${verificationCode}x` })).json().code).toBe('VERIFICATION_FAILED');
    expect((await verify(clientToken, { apiClientId: squat.json().id, code: verificationCode })).json().code).toBe('VERIFICATION_FAILED');

    // The real owner, with A's code: active in A, and its tokens now resolve to A.
    const ok = await verify(clientToken, { apiClientId: id, code: verificationCode });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ id, kcClientId, status: 'active' });
    expect((await inbound(clientToken)).statusCode).not.toBe(401);
    expect((await verify(clientToken, { apiClientId: id, code: verificationCode })).json().code).toBe('VERIFICATION_FAILED'); // single use

    // B's pending squat can never be activated now: the id is active for A.
    const squatRow = await asTenant(db, tenantB, 'SELECT status FROM platform.api_clients WHERE id = $1', [squat.json().id]);
    expect(squatRow.rows[0].status).toBe('pending');
    const audit = await asTenant(db, tenantA, "SELECT count(*)::int AS n FROM platform.audit_events WHERE action = 'identity.api_client.verify' AND entity_id = $1", [id]);
    expect(audit.rows[0].n).toBe(1);
  });

  it('resolves home-realm SSO discovery and records logout in sessions_audit with tenant isolation', async () => {
    const ssoHr = await call('POST', '/identity/home-realm', { body: { email: 'anyone@sso-corp.example' } });
    expect(ssoHr.statusCode).toBe(200);
    expect(ssoHr.json()).toEqual({ mode: 'sso', idpAlias: 'corp-idp' });

    const pwdHr = await call('POST', '/identity/home-realm', { body: { email: 'anyone@public-domain.example' } });
    expect(pwdHr.statusCode).toBe(200);
    expect(pwdHr.json()).toEqual({ mode: 'password' });

    const tokenA = await issuer.sign({ sub: tenantAdminA.subject, tid: tenantA });
    const tokenB = await issuer.sign({ sub: tenantAdminB.subject, tid: tenantB });
    const out = await call('POST', '/me/logout', { token: tokenA });
    expect(out.statusCode).toBe(200);
    expect(out.json().loggedOut).toBe(true);

    const auditA = await call('GET', '/identity/sessions-audit', { token: tokenA });
    expect(auditA.statusCode).toBe(200);
    expect(auditA.json().items.some((e: { action: string; userId: string }) => e.action === 'logout' && e.userId === tenantAdminA.userId)).toBe(true);

    // Tenant B does not see Tenant A's session audit events
    const auditB = await call('GET', '/identity/sessions-audit', { token: tokenB });
    expect(auditB.statusCode).toBe(200);
    expect(auditB.json().items.some((e: { userId: string }) => e.userId === tenantAdminA.userId)).toBe(false);
  });
});
