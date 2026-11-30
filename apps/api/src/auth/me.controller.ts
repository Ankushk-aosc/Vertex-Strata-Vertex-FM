import { Body, Controller, Get, HttpCode, Inject, Post, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { DB } from '../core/database';
import { Errors } from '../core/errors';
import type { Db } from '../core/request-context';
import { ZodPipe } from '../core/validation';
import { IdentityService } from './identity.service';
import { KeycloakAdmin } from './keycloak-admin';
import { MfaExempt } from './mfa';
import { AUTHENTICATED, Permission, permissionsOf } from './rbac/rbac';

const switchSchema = z.object({ tenantId: z.string().uuid() });

interface TenantRow {
  id: string;
  name: string;
  slug: string;
  products: string[];
  /** ISO 4217 code all of the tenant's money is in (BACKEND_AUDIT C6: screens format with it, never a fixed AUD). */
  currency: string;
}

/** GET /me and POST /me/tenant-switch (docs/07-api/API_CATALOG.md, Platform; permission "authenticated"). */
@Permission(AUTHENTICATED)
@Controller('me')
export class MeController {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly identity: IdentityService,
    private readonly keycloak: KeycloakAdmin,
  ) {}

  /** Lists the caller's own active memberships across tenants (RLS policy own_memberships, migration 0002). */
  private async ownTenants(userId: string): Promise<TenantRow[]> {
    return this.db.transaction().execute(async (tx) => {
      await sql`SELECT set_config('app.user_id', ${userId}, true)`.execute(tx);
      const rows = await sql<TenantRow>`
        SELECT t.id, t.name, t.slug, t.products, btrim(t.currency) AS currency FROM platform.memberships m
        JOIN platform.tenants t ON t.id = m.tenant_id
        WHERE m.user_id = ${userId} AND m.status = 'active' AND t.status = 'active'
        ORDER BY t.name`.execute(tx);
      return rows.rows;
    });
  }

  /** Reachable without MFA (P0-05) so the app can tell a staff user to set up an authenticator. */
  @Get()
  @MfaExempt()
  async me(@Req() req: FastifyRequest) {
    const p = req.principal;
    if (!p) throw Errors.unauthenticated();
    // platform.users is global (not tenant-scoped); the id comes from the verified principal.
    const user = (await sql<{ id: string; email: string; name: string }>`SELECT id, email, name FROM platform.users WHERE id = ${p.actorId}`.execute(this.db)).rows[0];
    const tenants = await this.ownTenants(p.actorId);
    const roles = p.roles ?? [];
    // Shape follows the OPENAPI.yaml `Me` schema (user, tenant, roles, permissions) plus membershipId and tenants.
    return {
      user,
      tenant: tenants.find((t) => t.id === p.tenantId),
      membershipId: p.membershipId,
      roles,
      permissions: permissionsOf(roles),
      tenants,
    };
  }

  @Post('tenant-switch')
  @HttpCode(200)
  async switchTenant(@Req() req: FastifyRequest, @Body(new ZodPipe(switchSchema)) body: z.infer<typeof switchSchema>) {
    const p = req.principal;
    if (!p?.subject) throw Errors.unauthenticated();
    const tenants = await this.ownTenants(p.actorId);
    // 404, not 403: a tenant the caller does not belong to is not acknowledged (no enumeration).
    if (!tenants.some((t) => t.id === body.tenantId)) throw Errors.notFound('No active membership in that tenant');
    await this.keycloak.setActiveTenant(p.subject, body.tenantId);
    await this.db.transaction().execute(async (tx) => {
      await sql`SELECT set_config('app.tenant_id', ${p.tenantId}, true)`.execute(tx);
      await sql`
        INSERT INTO platform.sessions_audit (id, tenant_id, user_id, action, metadata)
        VALUES (gen_random_uuid(), ${p.tenantId}, ${p.actorId}, 'tenant_switch', ${JSON.stringify({ targetTenantId: body.tenantId })}::jsonb)`.execute(tx);
    });
    this.identity.forget(p.subject);
    return { activeTenantId: body.tenantId, next: 'refresh_token' };
  }

  /** Revokes refresh tokens in Keycloak and records the logout in sessions_audit (GAP-02). */
  @Post('logout')
  @MfaExempt()
  @HttpCode(200)
  async logout(@Req() req: FastifyRequest) {
    const p = req.principal;
    if (!p?.subject) throw Errors.unauthenticated();
    const revoked = await this.keycloak.logoutUser(p.subject);
    await this.db.transaction().execute(async (tx) => {
      await sql`SELECT set_config('app.tenant_id', ${p.tenantId}, true)`.execute(tx);
      await sql`
        INSERT INTO platform.sessions_audit (id, tenant_id, user_id, action, metadata)
        VALUES (gen_random_uuid(), ${p.tenantId}, ${p.actorId}, 'logout', ${JSON.stringify({ keycloakRevoked: revoked })}::jsonb)`.execute(tx);
    });
    this.identity.forget(p.subject);
    return { loggedOut: true, keycloakRevoked: revoked };
  }
}
