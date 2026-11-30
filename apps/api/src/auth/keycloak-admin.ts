import { Inject, Injectable } from '@nestjs/common';
import type { AppConfig } from '../config';
import { APP_CONFIG } from '../core/config.module';
import { AppError } from '../core/errors';

/**
 * Minimal Keycloak admin client, used only to change a user's active tenant (the `tid` attribute that Keycloak
 * copies into access tokens). Authenticates with the `vertex-api-admin` service account (client credentials).
 */
@Injectable()
export class KeycloakAdmin {
  private token?: { value: string; expiresAt: number };

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  private get adminBase(): string {
    return this.config.OIDC_ISSUER.replace('/realms/', '/admin/realms/');
  }

  private unavailable(detail: string): AppError {
    return new AppError(503, 'DEPENDENCY_UNAVAILABLE', { detail, retryAfter: 5 });
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now()) return this.token.value;
    const secret = this.config.KEYCLOAK_ADMIN_CLIENT_SECRET;
    if (!secret) throw this.unavailable('Tenant switching is not configured');
    const res = await fetch(`${this.config.OIDC_ISSUER}/protocol/openid-connect/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: this.config.KEYCLOAK_ADMIN_CLIENT_ID, client_secret: secret }),
      signal: AbortSignal.timeout(5_000),
    }).catch(() => undefined);
    if (!res?.ok) throw this.unavailable('The identity provider is unavailable');
    const body = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: body.access_token, expiresAt: Date.now() + (body.expires_in - 30) * 1000 };
    return body.access_token;
  }

  /** Sets the user's active tenant; their next token refresh carries the new `tid`. */
  async setActiveTenant(subject: string, tenantId: string): Promise<void> {
    const auth = { authorization: `Bearer ${await this.accessToken()}` };
    const url = `${this.adminBase}/users/${encodeURIComponent(subject)}`;
    const current = await fetch(url, { headers: auth, signal: AbortSignal.timeout(5_000) }).catch(() => undefined);
    if (!current?.ok) throw this.unavailable('Could not read the user from the identity provider');
    const user = (await current.json()) as { attributes?: Record<string, string[]> } & Record<string, unknown>;
    const updated = { ...user, attributes: { ...(user.attributes ?? {}), tid: [tenantId] } };
    const res = await fetch(url, {
      method: 'PUT',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify(updated),
      signal: AbortSignal.timeout(5_000),
    }).catch(() => undefined);
    if (!res?.ok) throw this.unavailable('Could not update the active tenant');
  }

  /** Revokes all active sessions / refresh tokens for the user in Keycloak (GAP-02 logout). */
  async logoutUser(subject: string): Promise<boolean> {
    if (!this.config.KEYCLOAK_ADMIN_CLIENT_SECRET) return false;
    const auth = { authorization: `Bearer ${await this.accessToken()}` };
    const url = `${this.adminBase}/users/${encodeURIComponent(subject)}/logout`;
    const res = await fetch(url, { method: 'POST', headers: auth, signal: AbortSignal.timeout(5_000) }).catch(() => undefined);
    if (res?.status === 404) return false;
    if (!res?.ok) throw this.unavailable('Could not revoke sessions in the identity provider');
    return true;
  }
}
