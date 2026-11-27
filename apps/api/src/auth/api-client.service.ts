import { Inject, Injectable, SetMetadata } from '@nestjs/common';
import { sql } from 'kysely';
import { DB } from '../core/database';
import { Errors } from '../core/errors';
import type { Db, Principal } from '../core/request-context';
import type { AccessTokenClaims } from './jwt-verifier';

/** Marks a route that integrations call with an OAuth2 client-credentials token instead of a user's token. */
export const CLIENT_CREDENTIALS = 'vertex:client-credentials';
export const ClientCredentials = () => SetMetadata(CLIENT_CREDENTIALS, true);

const CACHE_MS = 60_000;

interface ApiClientRow {
  id: string;
  tenant_id: string;
  scopes: string[];
  scope_property_ids: string[] | null;
  status: string;
  tenant_status: string;
  products: string[];
}

/**
 * Turns a verified client-credentials token into a service Principal, from Vertex data only (ADR-016), mirroring
 * IdentityService for users (docs/04-shared-platform/IDENTITY_AND_AUTH.md "API clients"):
 *  - the token's `azp` (the Keycloak client) must match an active platform.api_clients row (one that proved ownership;
 *    pending registrations grant nothing, BACKEND_AUDIT S7); that row, not the token,
 *    decides the tenant, the granted scopes and the optional property restriction;
 *  - the tenant must be active.
 * The row is found through the api_client_self RLS policy (migration 0006), keyed on the verified `azp` only.
 * A user's token never resolves here (its client is a web app with no api_clients row), and a client token never
 * resolves as a user (it has no `tid` and no platform.users row), so the two kinds of route cannot be crossed.
 */
@Injectable()
export class ApiClientService {
  private readonly cache = new Map<string, { principal: Principal; expiresAt: number }>();

  constructor(@Inject(DB) private readonly db: Db) {}

  async resolve(claims: AccessTokenClaims): Promise<Principal> {
    const clientId = typeof claims.azp === 'string' ? claims.azp : undefined;
    if (!clientId || claims.tid) throw Errors.unauthenticated('A client-credentials token is required', true);

    const hit = this.cache.get(clientId);
    if (hit && hit.expiresAt > Date.now()) return hit.principal;

    const row = await this.db.transaction().execute(async (tx) => {
      await sql`SELECT set_config('app.kc_client_id', ${clientId}, true)`.execute(tx);
      return (
        await sql<ApiClientRow>`
          SELECT c.id, c.tenant_id, c.scopes, c.scope_property_ids, c.status, t.status AS tenant_status, t.products
          FROM platform.api_clients c JOIN platform.tenants t ON t.id = c.tenant_id
          WHERE c.kc_client_id = ${clientId} AND c.status = 'active'`.execute(tx)
      ).rows[0];
    });
    if (!row || row.status !== 'active') throw Errors.unauthenticated('The API client is not registered or is disabled', true);
    if (row.tenant_status !== 'active') throw Errors.unauthenticated('The tenant is not active', true);

    const principal: Principal = {
      tenantId: row.tenant_id,
      actorId: row.id,
      actorType: 'service',
      subject: claims.sub,
      roles: [],
      products: row.products,
      clientScopes: row.scopes,
      clientPropertyIds: row.scope_property_ids,
    };
    this.cache.set(clientId, { principal, expiresAt: Date.now() + CACHE_MS });
    return principal;
  }

  forget(clientId: string): void {
    this.cache.delete(clientId);
  }
}
