/**
 * OIDC Authorization Code + PKCE against the shared Keycloak realm ("vertex"; infra/keycloak/vertex-realm.json).
 * Each product app has its own public client (vertex-strata, vertex-fm) registered for its own domain, but both
 * sign in against the same realm, so one Keycloak session gives single sign-on across strata.<domain> and
 * fm.<domain>, and both receive access tokens for the same API audience (vertex-api) and the same `tid` claim.
 * Tokens stay in sessionStorage via oidc-client-ts (never localStorage).
 */
import { UserManager, WebStorageStateStore } from 'oidc-client-ts';

export interface Session {
  accessToken: string;
  expired: boolean;
  name?: string;
}

export interface Auth {
  /** Current session, or null when signed out. */
  session(): Promise<Session | null>;
  /** Redirects to the identity provider; `returnTo` is restored after sign-in. */
  login(returnTo: string): Promise<void>;
  /** Completes the redirect and returns the safe deep link to go back to. */
  completeLogin(): Promise<string>;
  /**
   * Two-step verification (P0-05): `enrol` asks Keycloak to set up an authenticator app (kc_action=CONFIGURE_TOTP);
   * `verify` makes the user sign in again (prompt=login) so the token carries fresh MFA. `returnTo` is restored after.
   */
  verify(returnTo: string, mode: 'enrol' | 'verify'): Promise<void>;
  /** Gets fresh tokens after a tenant switch (refresh token; full sign-in if that fails). */
  refresh(returnTo: string): Promise<void>;
  logout(): Promise<void>;
}

export const DEFAULT_LANDING = '/app';

/** Only same-origin paths are allowed as a post-login destination (no open redirect). */
export function safeReturnTo(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return DEFAULT_LANDING;
  if (value.startsWith('/auth/') || value.startsWith('/login')) return DEFAULT_LANDING;
  return value;
}

export interface OidcConfig {
  authority: string;
  clientId: string;
  /** This app's own origin (window.location.origin); redirects always come back to the same app. */
  origin: string;
}

export function createOidcAuth(cfg: OidcConfig): Auth {
  const um = new UserManager({
    authority: cfg.authority,
    client_id: cfg.clientId,
    redirect_uri: `${cfg.origin}/auth/callback`,
    post_logout_redirect_uri: `${cfg.origin}/`,
    response_type: 'code',
    scope: 'openid profile email',
    userStore: new WebStorageStateStore({ store: window.sessionStorage }),
    automaticSilentRenew: false,
  });

  return {
    async session() {
      const user = await um.getUser();
      return user ? { accessToken: user.access_token, expired: user.expired ?? false, name: user.profile.name } : null;
    },
    login: (returnTo) => um.signinRedirect({ state: { returnTo: safeReturnTo(returnTo) } }),
    async completeLogin() {
      const user = await um.signinRedirectCallback();
      return safeReturnTo((user.state as { returnTo?: string } | undefined)?.returnTo);
    },
    verify: (returnTo, mode) =>
      um.signinRedirect({
        state: { returnTo: safeReturnTo(returnTo) },
        ...(mode === 'enrol' ? { extraQueryParams: { kc_action: 'CONFIGURE_TOTP' } } : { prompt: 'login' }),
      }),
    async refresh(returnTo) {
      try {
        await um.signinSilent();
      } catch {
        await um.signinRedirect({ state: { returnTo: safeReturnTo(returnTo) } });
      }
    },
    logout: () => um.signoutRedirect(),
  };
}
