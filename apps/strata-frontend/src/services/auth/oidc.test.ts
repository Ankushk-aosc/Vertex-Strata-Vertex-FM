// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserManager } from 'oidc-client-ts';
import { forgetSession, onSignedOutElsewhere, SIGNED_OUT_KEY, signOut } from './oidc';

// oidc-client-ts keeps the user under oidc.user:<authority>:<client_id>
const USER_KEY = 'oidc.user:http://localhost:8080/realms/vertex:vertex-strata';
const HINT_KEY = 'vertex.oidc.idTokenHint';

function storeUser(idToken: string) {
  window.sessionStorage.setItem(USER_KEY, JSON.stringify({ id_token: idToken, access_token: 'tok', token_type: 'Bearer', profile: {}, expires_at: Math.floor(Date.now() / 1000) + 300 }));
}

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1', authBaseUrl: 'http://localhost:8080', oidcRealm: 'vertex', oidcClientId: 'vertex-strata' };
});

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('sign-out (FIX-10)', () => {
  it('ends the Keycloak session with the ID token as id_token_hint and tells other tabs', async () => {
    storeUser('idt-1');
    const redirect = vi.spyOn(UserManager.prototype, 'signoutRedirect').mockResolvedValue(undefined);
    await signOut();
    expect(redirect).toHaveBeenCalledWith({ id_token_hint: 'idt-1' });
    expect(window.localStorage.getItem(SIGNED_OUT_KEY)).toBeTruthy();
  });

  it('still sends the hint after a 401 made the app forget the stored user', async () => {
    storeUser('idt-2');
    window.sessionStorage.setItem(HINT_KEY, 'idt-2');
    await forgetSession();
    expect(window.sessionStorage.getItem(USER_KEY)).toBeNull();
    const redirect = vi.spyOn(UserManager.prototype, 'signoutRedirect').mockResolvedValue(undefined);
    await signOut();
    expect(redirect).toHaveBeenCalledWith({ id_token_hint: 'idt-2' });
    expect(window.sessionStorage.getItem(HINT_KEY)).toBeNull();
  });

  it('a sign-out in another tab forgets this tab’s session', async () => {
    window.history.replaceState(null, '', '/login');
    storeUser('idt-3');
    await onSignedOutElsewhere({ key: SIGNED_OUT_KEY, newValue: String(Date.now()) });
    expect(window.sessionStorage.getItem(USER_KEY)).toBeNull();
  });

  it('ignores unrelated storage changes', async () => {
    storeUser('idt-4');
    await onSignedOutElsewhere({ key: 'something-else', newValue: '1' });
    expect(window.sessionStorage.getItem(USER_KEY)).not.toBeNull();
  });
});
