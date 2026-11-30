import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { DB, TenantTransaction } from '../core/database';
import { mapUnique } from '../core/db-errors';
import { AppError, Errors } from '../core/errors';
import { type Db, type Tx, currentContext } from '../core/request-context';
import type { AppConfig } from '../config';
import { APP_CONFIG } from '../core/config.module';
import { ChangeRecorder } from '../events/outbox.service';
import { inviteToken } from './invite-token';
import { CLIENT_SCOPE_PERMISSIONS, canGrant } from './rbac/rbac';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const safeEqualHex = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
/** API client verification codes are valid for 7 days (BACKEND_AUDIT S7). */
const VERIFICATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface InviteRoleInput {
  role: string;
  scopeType: 'tenant' | 'scheme' | 'lot' | 'region' | 'property' | 'supplier' | 'client';
  scopeId?: string | null;
  approvalLimitCents?: number | null;
}

export interface CreateInviteInput {
  email: string;
  name: string;
  roles: InviteRoleInput[];
}

export interface CreateApiClientInput {
  name: string;
  kcClientId: string;
  scopes: string[];
  scopePropertyIds?: string[];
}

/**
 * Identity flows (GAP-02, docs/04-shared-platform/IDENTITY_AND_AUTH.md):
 * magic-link user invites, API client management, home-realm SSO discovery, and session audit listing.
 */
@Injectable()
export class IdentityFlowsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  async createInvite(input: CreateInviteInput) {
    // S1: platform roles are never granted from inside a tenant, and only a tenant-wide user manager may invite.
    const principal = currentContext()?.principal;
    const refused = input.roles.filter((r) => !canGrant(principal, r.role));
    if (refused.length) throw Errors.forbidden(`You cannot grant: ${refused.map((r) => r.role).join(', ')}`);
    const id = randomUUID();
    // Derived from the id, so the worker can rebuild it for the email without storing it (invite-token.ts, B13).
    const rawToken = inviteToken(this.config.LOCAL_MASTER_KEY, id);
    const tokenHash = sha256(rawToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const actorId = currentContext()?.principal?.actorId ?? null;

    await this.tx
      .insertInto('platform.user_invites')
      .values({
        id,
        tenant_id: this.tenantTx.currentTenantId(),
        email: input.email.toLowerCase(),
        name: input.name,
        roles: JSON.stringify(input.roles),
        token_hash: tokenHash,
        expires_at: expiresAt,
        created_by: actorId,
      })
      .execute();

    await this.changes.record(
      this.tx,
      { action: 'identity.invite.create', entityType: 'user_invite', entityId: id, after: { email: input.email.toLowerCase(), roles: input.roles } },
      { type: 'identity.invite.created', subject: { type: 'user_invite', id }, data: { inviteId: id, email: input.email.toLowerCase() } },
    );

    return {
      id,
      email: input.email.toLowerCase(),
      name: input.name,
      expiresAt: expiresAt.toISOString(),
      ...(process.env.NODE_ENV === 'production' ? {} : { token: rawToken }),
    };
  }

  async listInvites() {
    const rows = await this.tx
      .selectFrom('platform.user_invites')
      .select(['id', 'email', 'name', 'roles', 'expires_at', 'accepted_at', 'created_at'])
      .orderBy('created_at', 'desc')
      .execute();
    return {
      items: rows.map((r) => ({
        id: r.id,
        email: r.email,
        name: r.name,
        roles: r.roles,
        expiresAt: r.expires_at,
        acceptedAt: r.accepted_at ?? null,
        createdAt: r.created_at,
      })),
    };
  }

  async acceptInvite(rawToken: string) {
    const tokenHash = sha256(rawToken);
    const invite = await this.db.transaction().execute(async (tx) => {
      await sql`SELECT set_config('app.invite_token_hash', ${tokenHash}, true)`.execute(tx);
      return tx.selectFrom('platform.user_invites').selectAll().where('token_hash', '=', tokenHash).executeTakeFirst();
    });
    if (!invite) throw Errors.notFound('Invite not found');
    if (invite.accepted_at) throw new AppError(409, 'INVALID_STATE', { detail: 'Invite has already been accepted' });
    if (new Date(invite.expires_at) < new Date()) throw new AppError(410, 'INVITE_EXPIRED', { detail: 'Invite has expired' });

    return this.tenantTx.run(
      async (tx) => {
        // S5: claim the invite first, in this transaction. The row lock makes a concurrent accept wait, then match
        // nothing, so an invite grants its roles exactly once. Rolled back if anything below fails.
        const claimed = await tx
          .updateTable('platform.user_invites')
          .set({ accepted_at: new Date() })
          .where('id', '=', invite.id)
          .where('accepted_at', 'is', null)
          .where('expires_at', '>', new Date())
          .returning('id')
          .executeTakeFirst();
        if (!claimed) throw new AppError(409, 'INVALID_STATE', { detail: 'Invite has already been accepted' });

        let user = await tx.selectFrom('platform.users').select(['id', 'email', 'name', 'status']).where('email', '=', invite.email).executeTakeFirst();
        if (!user) {
          const userId = randomUUID();
          user = await tx
            .insertInto('platform.users')
            .values({ id: userId, email: invite.email, name: invite.name, status: 'active' })
            .returning(['id', 'email', 'name', 'status'])
            .executeTakeFirstOrThrow();
        } else if (user.status === 'disabled') {
          // A platform-disabled account stays disabled; a tenant invite cannot re-enable it (S5).
          throw new AppError(409, 'INVALID_STATE', { detail: 'This account is disabled. Contact support.' });
        } else if (user.status === 'invited') {
          await tx.updateTable('platform.users').set({ status: 'active' }).where('id', '=', user.id).execute();
        }

        let membership = await tx
          .selectFrom('platform.memberships')
          .select(['id', 'status'])
          .where('tenant_id', '=', invite.tenant_id)
          .where('user_id', '=', user.id)
          .executeTakeFirst();
        if (!membership) {
          const membershipId = randomUUID();
          membership = await tx
            .insertInto('platform.memberships')
            .values({ id: membershipId, tenant_id: invite.tenant_id, user_id: user.id, status: 'active' })
            .returning(['id', 'status'])
            .executeTakeFirstOrThrow();
        } else {
          // A deactivated membership is re-enabled by an administrator (POST /identity/members/{id}/reactivate), not by
          // accepting another invite (SEC-19).
          if (membership.status === 'deactivated') throw new AppError(409, 'MEMBERSHIP_DEACTIVATED', { detail: 'This account was deactivated in this organisation; ask an administrator to reactivate it' });
          await tx.updateTable('platform.memberships').set({ status: 'active' }).where('id', '=', membership.id).execute();
        }

        const roles = (invite.roles ?? []) as InviteRoleInput[];
        for (const r of roles) {
          await tx
            .insertInto('platform.role_assignments')
            .values({
              id: randomUUID(),
              tenant_id: invite.tenant_id,
              membership_id: membership.id,
              role: r.role,
              scope_type: r.scopeType,
              scope_id: r.scopeId ?? null,
              approval_limit_cents: r.approvalLimitCents ?? null,
            })
            .execute();
        }

        await this.changes.record(
          tx,
          { actorType: 'system', action: 'identity.invite.accept', entityType: 'user_invite', entityId: invite.id, after: { userId: user.id, membershipId: membership.id } },
          { type: 'identity.invite.accepted', subject: { type: 'user', id: user.id }, data: { inviteId: invite.id, userId: user.id } },
        );
        return { accepted: true, userId: user.id, membershipId: membership.id, tenantId: invite.tenant_id };
      },
      { tenantId: invite.tenant_id },
    );
  }

  async createApiClient(input: CreateApiClientInput) {
    const unknown = input.scopes.filter((s) => !(s in CLIENT_SCOPE_PERMISSIONS));
    if (unknown.length) {
      throw Errors.validation([{ path: '/scopes', code: 'UNKNOWN_SCOPE', message: `Unsupported scope(s): ${unknown.join(', ')}` }]);
    }
    const id = randomUUID();
    // S7: registered as pending with a one-time code; the integration proves it owns the Keycloak client by verifying
    // with its own client-credentials token and this code (verifyApiClient). Only the code's hash is kept.
    const verificationCode = `vxc_${randomBytes(24).toString('base64url')}`;
    const row = await mapUnique(
      () =>
        this.tx
          .insertInto('platform.api_clients')
          .values({
            id,
            tenant_id: this.tenantTx.currentTenantId(),
            name: input.name,
            kc_client_id: input.kcClientId,
            scopes: input.scopes,
            scope_property_ids: input.scopePropertyIds?.length ? input.scopePropertyIds : null,
            status: 'pending',
            verification_hash: sha256(verificationCode),
          })
          .returningAll()
          .executeTakeFirstOrThrow(),
      [{ match: 'kc_client', code: 'CONFLICT', detail: `This organisation already has an API client for "${input.kcClientId}"` }],
    );
    await this.changes.record(
      this.tx,
      { action: 'identity.api_client.create', entityType: 'api_client', entityId: id, after: { name: row.name, kcClientId: row.kc_client_id, scopes: row.scopes, status: row.status } },
      { type: 'identity.api_client.created', subject: { type: 'api_client', id }, data: { id, kcClientId: row.kc_client_id } },
    );
    return {
      id: row.id,
      name: row.name,
      kcClientId: row.kc_client_id,
      scopes: row.scopes,
      scopePropertyIds: row.scope_property_ids,
      status: row.status,
      /** Shown once. Give it to the integration; it activates the client with POST /identity/api-clients/verify. */
      verificationCode,
      verificationExpiresAt: new Date(Date.now() + VERIFICATION_TTL_MS).toISOString(),
    };
  }

  /**
   * S7: activates a pending API client. Called by the integration itself with its client-credentials token: the
   * token's verified `azp` must be the client's Keycloak id (it holds that client's secret), and the code must be the
   * one issued at registration (the tenant meant to register it). Codes expire after 7 days and work once.
   * A Keycloak client can be active in one tenant only.
   */
  async verifyApiClient(claims: { azp?: unknown; tid?: unknown }, input: { apiClientId: string; code: string }) {
    const kcClientId = typeof claims.azp === 'string' ? claims.azp : undefined;
    if (!kcClientId || claims.tid) throw Errors.unauthenticated('A client-credentials token is required', true);
    // Found through the api_client_self policy (0006): visible only when its kc_client_id equals the verified azp.
    const row = await this.db.transaction().execute(async (tx) => {
      await sql`SELECT set_config('app.kc_client_id', ${kcClientId}, true)`.execute(tx);
      return tx.selectFrom('platform.api_clients').selectAll().where('id', '=', input.apiClientId).executeTakeFirst();
    });
    const expired = row ? Date.now() - new Date(row.created_at).getTime() > VERIFICATION_TTL_MS : false;
    const codeOk = !!row?.verification_hash && safeEqualHex(row.verification_hash as string, sha256(input.code));
    if (!row || row.status !== 'pending' || !codeOk || expired) {
      // One answer for every failure: no hint whether the id exists, belongs to another client, or the code was wrong.
      throw new AppError(400, 'VERIFICATION_FAILED', { detail: 'The API client could not be verified. Check the id and code, or register it again.' });
    }
    const verified = await this.tenantTx.run(
      async (tx) => {
        const updated = await mapUnique(
          () =>
            tx
              .updateTable('platform.api_clients')
              .set({ status: 'active', verified_at: new Date(), verification_hash: null })
              .where('id', '=', row.id)
              .where('status', '=', 'pending')
              .returningAll()
              .executeTakeFirst(),
          [{ match: 'kc_client', code: 'CONFLICT', detail: `"${kcClientId}" is already active for another organisation` }],
        );
        if (!updated) throw new AppError(400, 'VERIFICATION_FAILED', { detail: 'The API client could not be verified. Check the id and code, or register it again.' });
        await this.changes.record(
          tx,
          { actorType: 'system', action: 'identity.api_client.verify', entityType: 'api_client', entityId: row.id, before: { status: 'pending' }, after: { status: 'active', kcClientId } },
          { type: 'identity.api_client.verified', subject: { type: 'api_client', id: row.id }, data: { id: row.id, kcClientId } },
        );
        return updated;
      },
      { tenantId: row.tenant_id as string },
    );
    return { id: verified.id, kcClientId: verified.kc_client_id, status: verified.status };
  }

  async listApiClients() {
    const rows = await this.tx.selectFrom('platform.api_clients').selectAll().orderBy('name').execute();
    return {
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        kcClientId: r.kc_client_id,
        scopes: r.scopes,
        scopePropertyIds: r.scope_property_ids ?? null,
        status: r.status,
        verifiedAt: r.verified_at ?? null,
      })),
    };
  }

  async revokeApiClient(id: string) {
    const existing = await this.tx.selectFrom('platform.api_clients').selectAll().where('id', '=', id).executeTakeFirst();
    if (!existing) throw Errors.notFound('API client not found');
    const row = await this.tx
      .updateTable('platform.api_clients')
      .set({ status: 'revoked' })
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow();
    await this.changes.record(
      this.tx,
      { action: 'identity.api_client.revoke', entityType: 'api_client', entityId: id, before: { status: existing.status }, after: { status: 'revoked' } },
      { type: 'identity.api_client.revoked', subject: { type: 'api_client', id }, data: { id, kcClientId: row.kc_client_id } },
    );
    return { id: row.id, kcClientId: row.kc_client_id, status: row.status };
  }

  async homeRealm(email: string): Promise<{ mode: 'sso'; idpAlias: string } | { mode: 'password' }> {
    const domain = email.trim().toLowerCase().split('@')[1];
    if (!domain) return { mode: 'password' };
    const rows = await this.db
      .selectFrom('platform.tenants')
      .select('settings')
      .where('status', '=', 'active')
      .execute();
    for (const r of rows) {
      const sso = (r.settings as { sso?: { domains?: string[]; idpAlias?: string; localPasswordDisabled?: boolean } } | null)?.sso;
      if (sso?.idpAlias && sso.domains?.some((d) => d.toLowerCase() === domain)) {
        return { mode: 'sso', idpAlias: sso.idpAlias };
      }
    }
    return { mode: 'password' };
  }

  async listSessionsAudit() {
    const rows = await this.tx
      .selectFrom('platform.sessions_audit')
      .selectAll()
      .orderBy('created_at', 'desc')
      .limit(100)
      .execute();
    return {
      items: rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        action: r.action,
        ip: r.ip ?? null,
        userAgent: r.user_agent ?? null,
        metadata: r.metadata ?? {},
        createdAt: r.created_at,
      })),
    };
  }
}
