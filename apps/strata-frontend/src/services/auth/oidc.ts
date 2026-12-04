/**
 * Sign-in against the shared Keycloak realm with OIDC Authorization Code + PKCE (oidc-client-ts).
 *
 * The issuer is `${authBaseUrl}/realms/${oidcRealm}` and the public client is `oidcClientId`, all read from
 * window.__VERTEX_CONFIG__ (public/config.js), the same realm and clients the API trusts. The password and the
 * authenticator code are typed on the Keycloak page, never into this app. Tokens are kept in sessionStorage.
 */
import { type User, UserManager, WebStorageStateStore } from 'oidc-client-ts';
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

/**
 * FIX-10 sign-out. The ID token is kept apart from the stored user, so a 401 (forgetSession) never loses the hint
 * Keycloak needs to end its session without asking. SIGNED_OUT_KEY is written to localStorage on sign-out: every other
 * tab of this app sees the change and forgets its own (per-tab) session, so no tab stays signed in.
 */
const ID_TOKEN_HINT_KEY = 'vertex.oidc.idTokenHint';
export const SIGNED_OUT_KEY = 'vertex.oidc.signedOut';

function saveHint(idToken: string | undefined): void {
  try {
    if (idToken) window.sessionStorage.setItem(ID_TOKEN_HINT_KEY, idToken);
  } catch {
    /* storage blocked: the stored user still carries the hint */
  }
}

function readHint(): string | undefined {
  try {
    return window.sessionStorage.getItem(ID_TOKEN_HINT_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

function clearHint(): void {
  try {
    window.sessionStorage.removeItem(ID_TOKEN_HINT_KEY);
  } catch {
    /* nothing to clear */
  }
}

/** Another tab signed out: forget this tab's session too and show the sign-in page. Tabs with no session ignore it. */
export async function onSignedOutElsewhere(e: Pick<StorageEvent, 'key' | 'newValue'>): Promise<void> {
  if (e.key !== SIGNED_OUT_KEY || !e.newValue) return;
  const um = userManager();
  const had = await um.getUser().catch(() => null);
  if (!had && !readHint()) return;
  await um.removeUser().catch(() => undefined);
  clearHint();
  if (!window.location.pathname.startsWith('/login')) window.location.assign('/login');
}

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
      // FIX-15: Keycloak access tokens last 10 minutes. Renew with the refresh token about a minute before expiry,
      // so a signed-in user is not sent back to the sign-in page every 10 minutes while the Keycloak session lives.
      automaticSilentRenew: true,
    });
    manager.events.addUserLoaded((user) => saveHint(user.id_token));
    window.addEventListener('storage', (e) => void onSignedOutElsewhere(e));
  }
  return manager;
}

export interface SignedInUser {
  name?: string;
  email?: string;
}

/**
 * The stored user, renewed first if its access token has expired and a refresh token is held (FIX-15: a tab left in the
 * background can miss the timed renewal). Null when signed out, or when Keycloak refuses the refresh (session ended).
 */
async function currentUser(): Promise<User | null> {
  const um = userManager();
  const user = await um.getUser();
  if (!user) return null;
  if (!user.expired) return user;
  if (!user.refresh_token) return null;
  try {
    const renewed = await um.signinSilent();
    return renewed && !renewed.expired ? renewed : null;
  } catch {
    return null;
  }
}

/** The current access token, or null when signed out or expired and not renewable. */
export async function getAccessToken(): Promise<string | null> {
  const user = await currentUser();
  return user ? user.access_token : null;
}

export async function getSignedInUser(): Promise<SignedInUser | null> {
  const user = await currentUser();
  if (!user) return null;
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
  saveHint(user.id_token);
  return safeReturnTo((user.state as { returnTo?: string } | undefined)?.returnTo);
}

/** Forgets the local session (used when the API answers 401). The ID-token hint stays, for a later sign-out. */
export async function forgetSession(): Promise<void> {
  await userManager().removeUser();
}

/**
 * Ends the Keycloak session, not only this tab's (FIX-10): sends the ID token as id_token_hint so Keycloak signs the user
 * out without a confirmation page, tells this app's other tabs to forget their sessions, then returns to the app.
 */
export async function signOut(): Promise<void> {
  const um = userManager();
  const user = await um.getUser().catch(() => null);
  const hint = user?.id_token ?? readHint();
  try {
    window.localStorage.setItem(SIGNED_OUT_KEY, String(Date.now()));
  } catch {
    /* storage blocked: other tabs keep their session until it expires */
  }
  clearHint();
  await um.signoutRedirect(hint ? { id_token_hint: hint } : undefined);
}
