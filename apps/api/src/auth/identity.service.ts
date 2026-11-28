import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { AppConfig } from '../config';
import { APP_CONFIG } from '../core/config.module';
import { DB, TenantTransaction } from '../core/database';
import { Errors } from '../core/errors';
import type { Db, Principal, RoleGrant } from '../core/request-context';
import { type AccessTokenClaims, hasMfa, hasStepUpMfa, isFreshAuth, isSsoToken } from './jwt-verifier';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface UserRow {
  id: string;
  email: string | null;
  name: string;
  status: string;
}

/**
 * Turns verified token claims into a Principal, entirely from Vertex data (ADR-016):
 *  - the Keycloak subject maps to platform.users.kc_subject (a pre-provisioned user signing in through SSO for the
 *    first time is linked by verified email, but only if they hold an active membership in the token's tenant);
 *  - the token's `tid` must be an active tenant where the user has an active membership;
 *  - role assignments are read from the database, never from the token.
 * Results are cached for AUTH_ROLE_CACHE_SECONDS, so a revoked role stops working within that window (RBAC-N14).
 */
interface TenantSsoSettings {
  localPasswordDisabled?: boolean;
  domains?: string[];
  idpAlias?: string;
}

function ssoRequiredForUser(sso: TenantSsoSettings | undefined, email: string | null): boolean {
  if (!sso?.localPasswordDisabled) return false;
  if (!sso.domains?.length) return true;
  const domain = email?.split('@')[1]?.toLowerCase();
  return Boolean(domain && sso.domains.some((d) => d.toLowerCase() === domain));
}

@Injectable()
export class IdentityService {
  private readonly cache = new Map<string, { principal: Principal; sso?: TenantSsoSettings; email: string | null; expiresAt: number }>();

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly tenantTx: TenantTransaction,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async resolve(claims: AccessTokenClaims): Promise<Principal> {
    const tenantId = claims.tid;
    if (!tenantId || !UUID.test(tenantId)) throw Errors.unauthenticated('The token has no active tenant', true);

    const isSso = isSsoToken(claims);
    const mfa = hasMfa(claims);
    const mfaVerified = isSso ? isFreshAuth(claims) : hasStepUpMfa(claims);
    const key = `${claims.sub}|${tenantId}`;
    const hit = this.cache.get(key);
    if (hit && hit.expiresAt > Date.now()) {
      if (ssoRequiredForUser(hit.sso, hit.email) && !isSso) {
        throw Errors.unauthenticated('Local password login is disabled for this SSO domain', true);
      }
      return { ...hit.principal, mfa, mfaVerified, isSso };
    }

    const tenant = (
      await sql<{ status: string; products: string[]; settings: { sso?: TenantSsoSettings } | null }>`
        SELECT status, products, settings FROM platform.tenants WHERE id = ${tenantId}`.execute(this.db)
    ).rows[0];
    if (tenant?.status !== 'active') throw Errors.unauthenticated('The tenant is not active', true);

    let user = (await sql<UserRow>`SELECT id, email, name, status FROM platform.users WHERE kc_subject = ${claims.sub}`.execute(this.db)).rows[0];
    let linkByEmail = false;
    if (!user && claims.email && claims.email_verified === true) {
      user = (await sql<UserRow>`SELECT id, email, name, status FROM platform.users WHERE email = ${claims.email} AND kc_subject IS NULL`.execute(this.db)).rows[0];
      linkByEmail = Boolean(user);
    }
    if (!user || user.status !== 'active') throw Errors.unauthenticated('The user is not registered or is disabled', true);

    const sso = tenant.settings?.sso;
    if (ssoRequiredForUser(sso, user.email) && !isSso) {
      await this.tenantTx.run(
        (tx) =>
          sql`
            INSERT INTO platform.sessions_audit (id, tenant_id, user_id, action, metadata)
            VALUES (gen_random_uuid(), ${tenantId}, ${user!.id}, 'sso_blocked', ${JSON.stringify({ email: user!.email })}::jsonb)`.execute(tx),
        { tenantId },
      );
      throw Errors.unauthenticated('Local password login is disabled for this SSO domain', true);
    }

    const access = await this.tenantTx.run(
      async (tx) => {
        const membership = (await sql<{ id: string }>`
          SELECT id FROM platform.memberships WHERE user_id = ${user.id} AND tenant_id = ${tenantId} AND status = 'active'`.execute(tx)).rows[0];
        if (!membership) return undefined;
        const roles = await sql<RoleGrant>`
          SELECT role, scope_type AS "scopeType", scope_id AS "scopeId", approval_limit_cents::float8 AS "approvalLimitCents"
          FROM platform.role_assignments WHERE membership_id = ${membership.id} ORDER BY role, scope_type`.execute(tx);
        return { membershipId: membership.id, roles: roles.rows };
      },
      { tenantId },
    );
    if (!access) throw Errors.unauthenticated('No active membership in this tenant', true);

    if (linkByEmail) {
      await sql`UPDATE platform.users SET kc_subject = ${claims.sub} WHERE id = ${user.id} AND kc_subject IS NULL`.execute(this.db);
    }

    const base: Principal = {
      tenantId,
      actorId: user.id,
      actorType: 'user',
      subject: claims.sub,
      membershipId: access.membershipId,
      roles: access.roles,
      products: tenant.products,
    };
    if (this.config.AUTH_ROLE_CACHE_SECONDS > 0) {
      this.cache.set(key, { principal: base, sso, email: user.email, expiresAt: Date.now() + this.config.AUTH_ROLE_CACHE_SECONDS * 1000 });
    }
    return { ...base, mfa, mfaVerified, isSso };
  }

  /** Drops cached principals for a Keycloak subject (after a tenant switch). */
  forget(subject: string): void {
    for (const key of this.cache.keys()) if (key.startsWith(`${subject}|`)) this.cache.delete(key);
  }
}
