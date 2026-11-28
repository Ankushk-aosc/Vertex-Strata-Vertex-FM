/**
 * A local stand-in for Keycloak's signing keys in database tests: an RSA key pair, a JWKS served over HTTP,
 * and helpers that sign access tokens shaped like Keycloak's (typ "Bearer", aud vertex-api, tid claim).
 * Point the API at it with OIDC_JWKS_URL before createApp().
 */
import { randomUUID } from 'node:crypto';
import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { type KeyLike, SignJWT, exportJWK, generateKeyPair } from 'jose';
import type pg from 'pg';

export const ISSUER = 'http://localhost:8080/realms/vertex';
export const AUDIENCE = 'vertex-api';

export interface TestIssuer {
  jwksUrl: string;
  sign(claims: Record<string, unknown>, opts?: { iss?: string; aud?: string; exp?: string | number; key?: KeyLike; typ?: string }): Promise<string>;
  otherKey: KeyLike;
  close(): Promise<void>;
}

export async function startTestIssuer(): Promise<TestIssuer> {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const other = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test-key', alg: 'RS256', use: 'sig' };
  const server: Server = createServer((_req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  return {
    jwksUrl: `http://127.0.0.1:${port}/certs`,
    otherKey: other.privateKey,
    sign: (claims, opts = {}) =>
      // Like a Keycloak login with TOTP (P0-05): MFA evidence and a fresh auth_time unless the claims say otherwise
      // (pass amr / auth_time: undefined to sign a token without them).
      new SignJWT({ typ: opts.typ ?? 'Bearer', amr: ['pwd', 'otp'], auth_time: Math.floor(Date.now() / 1000), ...claims })
        .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
        .setIssuer(opts.iss ?? ISSUER)
        .setAudience(opts.aud ?? AUDIENCE)
        .setIssuedAt()
        .setExpirationTime(opts.exp ?? '5m')
        .sign(opts.key ?? privateKey),
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}

export interface TestIdentity {
  userId: string;
  subject: string;
  email: string;
  membershipId: string;
}

/** Creates an active user with a membership and tenant-scope roles in `tenantId` (as app_user, under RLS). */
export async function createIdentity(db: pg.Client, tenantId: string, roles: string[] = [], opts: { linked?: boolean } = {}): Promise<TestIdentity> {
  const userId = randomUUID();
  const subject = randomUUID();
  const email = `u-${userId.slice(0, 8)}@test.example`;
  await db.query("INSERT INTO platform.users (id, email, name, kc_subject, status) VALUES ($1, $2, 'Test user', $3, 'active')", [
    userId,
    email,
    opts.linked === false ? null : subject,
  ]);
  const membershipId = await addMembership(db, tenantId, userId, roles);
  return { userId, subject, email, membershipId };
}

export async function addMembership(db: pg.Client, tenantId: string, userId: string, roles: string[] = []): Promise<string> {
  const membershipId = randomUUID();
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    await db.query("INSERT INTO platform.memberships (id, tenant_id, user_id, status) VALUES ($1, $2, $3, 'active')", [membershipId, tenantId, userId]);
    for (const role of roles) {
      await db.query(
        "INSERT INTO platform.role_assignments (id, tenant_id, membership_id, role, scope_type) VALUES ($1, $2, $3, $4, 'tenant')",
        [randomUUID(), tenantId, membershipId, role],
      );
    }
    await db.query('COMMIT');
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  }
  return membershipId;
}

/** Runs SQL inside one tenant's RLS context and commits. */
export async function asTenant(db: pg.Client, tenantId: string, sqlText: string, params: unknown[] = []): Promise<pg.QueryResult> {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    const res = await db.query(sqlText, params);
    await db.query('COMMIT');
    return res;
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  }
}

export async function createActiveTenant(db: pg.Client, name = 'Test tenant'): Promise<string> {
  const id = randomUUID();
  await db.query("INSERT INTO platform.tenants (id, name, slug, products, status) VALUES ($1, $2, $3, ARRAY['strata','fm'], 'active')", [
    id,
    name,
    `t-${id}`,
  ]);
  return id;
}
