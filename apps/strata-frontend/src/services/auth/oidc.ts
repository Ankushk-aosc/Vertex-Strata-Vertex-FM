/**
 * Sign-in against the shared Keycloak realm with OIDC Authorization Code + PKCE (oidc-client-ts).
 *
 * The issuer is `${authBaseUrl}/realms/${oidcRealm}` and the public client is `oidcClientId`, all read from
 * window.__VERTEX_CONFIG__ (public/config.js), the same realm and clients the API trusts. The password and the
 * authenticator code are typed on the Keycloak page, never into this app. Tokens are kept in sessionStorage.
 */
import { UserManager, WebStorageStateStore } from 'oidc-client-ts';
import { getVertexConfig } from '../api/vertexApi';

export const DEFAULT_LANDING = '/app/strata/dashboard';
export const CALLBACK_PATH = '/auth/callback';

/** Only same-origin paths are allowed as a post-sign-in destination (no open redirect). */
export function safeReturnTo(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return DEFAULT_LANDING;
  if (value.startsWith('/auth/') || value.startsWith('/login') || value.startsWith('/mfa')) return DEFAULT_LANDING;
  return value;
}

let manager: UserManager | null = null;

function userManager(): UserManager {
  if (!manager) {
    const cfg = getVertexConfig();
    const origin = window.location.origin;
    manager = new UserManager({
      authority: `${cfg.authBaseUrl.replace(/\/+$/, '')}/realms/${cfg.oidcRealm}`,
      client_id: cfg.oidcClientId,
      redirect_uri: `${origin}${CALLBACK_PATH}`,
      post_logout_redirect_uri: `${origin}/`,
      response_type: 'code',
      scope: 'openid profile email',
      userStore: new WebStorageStateStore({ store: window.sessionStorage }),
      automaticSilentRenew: false,
    });
  }
  return manager;
}

export interface SignedInUser {
  name?: string;
  email?: string;
}

/** The current access token, or null when signed out or expired. */
export async function getAccessToken(): Promise<string | null> {
  const user = await userManager().getUser();
  return user && !user.expired ? user.access_token : null;
}

export async function getSignedInUser(): Promise<SignedInUser | null> {
  const user = await userManager().getUser();
  if (!user || user.expired) return null;
  return { name: user.profile.name, email: user.profile.email };
}

/** Redirects to the Keycloak sign-in page; `returnTo` is restored after sign-in. */
export function signIn(returnTo: string, loginHint?: string): Promise<void> {
  return userManager().signinRedirect({
    state: { returnTo: safeReturnTo(returnTo) },
    ...(loginHint ? { login_hint: loginHint } : {}),
  });
}

/**
 * Two-step verification. The API refuses staff tokens without MFA (403 MFA_REQUIRED) and sensitive actions without a
 * fresh one (403 STEP_UP_MFA_REQUIRED). 'enrol' asks Keycloak to set up an authenticator app; 'verify' makes the user
 * sign in again with it so the new token carries MFA. `returnTo` is restored afterwards.
 */
export function verifyMfa(returnTo: string, mode: 'enrol' | 'verify'): Promise<void> {
  return userManager().signinRedirect({
    state: { returnTo: safeReturnTo(returnTo) },
    ...(mode === 'enrol' ? { extraQueryParams: { kc_action: 'CONFIGURE_TOTP' } } : { prompt: 'login' }),
  });
}

export const MFA_CODES: ReadonlySet<string> = new Set(['MFA_REQUIRED', 'STEP_UP_MFA_REQUIRED']);

/** Completes the redirect back from Keycloak and returns the safe path to go to. */
export async function completeSignIn(): Promise<string> {
  const user = await userManager().signinRedirectCallback();
  return safeReturnTo((user.state as { returnTo?: string } | undefined)?.returnTo);
}

/** Forgets the local session (used when the API answers 401). */
export async function forgetSession(): Promise<void> {
  await userManager().removeUser();
}

export function signOut(): Promise<void> {
  return userManager().signoutRedirect();
}
