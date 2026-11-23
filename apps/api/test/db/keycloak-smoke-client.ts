import { createHash, randomBytes, randomUUID } from 'node:crypto';

const base = 'http://localhost:8080';
const issuer = `${base}/realms/vertex`;
const redirectUri = 'http://localhost:5173/strata-smoke';
const tokenPath = '/protocol/openid-connect/token';

async function fetchToken(url: string, values: Record<string, string>): Promise<string> {
  const response = await fetch(url, { method: 'POST', body: new URLSearchParams(values) });
  if (!response.ok) throw new Error(`Keycloak token request returned ${response.status}`);
  const token = (await response.json() as { access_token?: string }).access_token;
  if (!token) throw new Error('Keycloak did not return an access token');
  return token;
}

export async function keycloakSmokeClient(password: string) {
  const admin = await fetchToken(`${base}/realms/master${tokenPath}`, {
    grant_type: 'password', client_id: 'admin-cli', username: 'admin', password,
  });
  const auth = { Authorization: `Bearer ${admin}` };
  const users = new Map<string, { username: string; password: string }>();
  return {
    issuer,
    async createUser(tenantId: string, membershipId: string): Promise<string> {
      const username = `vx021-smoke-${randomUUID()}`;
      const credentials = { username, password: randomBytes(24).toString('base64url') };
      const response = await fetch(`${base}/admin/realms/vertex/users`, {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username, enabled: true, email: `${username}@example.test`, emailVerified: true,
          firstName: 'Demo', lastName: 'Strata',
          attributes: { tid: [tenantId], mid: [membershipId] },
          credentials: [{ type: 'password', value: credentials.password, temporary: false }],
        }),
      });
      const sub = response.headers.get('location')?.split('/').at(-1);
      if (response.status !== 201 || !sub) throw new Error(`Keycloak user creation returned ${response.status}`);
      users.set(sub, credentials);
      return sub;
    },

    async signIn(sub: string): Promise<string> {
      const credentials = users.get(sub);
      if (!credentials) throw new Error('Smoke-test identity is unavailable');
      const verifier = randomBytes(48).toString('base64url');
      const state = randomUUID();
      const loginUrl = new URL(`${issuer}/protocol/openid-connect/auth`);
      loginUrl.search = new URLSearchParams({
        client_id: 'vertex-web', redirect_uri: redirectUri, response_type: 'code', scope: 'openid', state,
        code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      }).toString();
      const login = await fetch(loginUrl, { redirect: 'manual' });
      if (!login.ok) throw new Error(`Keycloak sign-in form returned ${login.status}`);
      const html = await login.text();
      const form = /<form\b[^>]*\bid="kc-form-login"[^>]*>/i.exec(html)?.[0];
      const action = form && /\baction="([^"]+)"/i.exec(form)?.[1];
      if (!action) throw new Error('Keycloak sign-in form did not contain an action');
      const actionUrl = new URL(action.replace(/&amp;/g, '&'), base);
      if (actionUrl.origin !== base || actionUrl.pathname !== '/realms/vertex/login-actions/authenticate') {
        throw new Error('Unexpected Keycloak sign-in destination');
      }
      const cookie = login.headers.getSetCookie().map((entry) => entry.split(';', 1)[0]).join('; ');
      const submitted = await fetch(actionUrl, {
        method: 'POST', body: new URLSearchParams(credentials), headers: { Cookie: cookie }, redirect: 'manual',
      });
      const location = submitted.headers.get('location');
      if (!location) throw new Error(`Keycloak sign-in returned ${submitted.status} without an authorization code`);
      const callback = new URL(location);
      const code = callback.searchParams.get('code');
      if (callback.origin + callback.pathname !== redirectUri || callback.searchParams.get('state') !== state || !code) {
        throw new Error('Unexpected Keycloak authorization callback');
      }
      return fetchToken(`${issuer}${tokenPath}`, {
        grant_type: 'authorization_code', client_id: 'vertex-web', redirect_uri: redirectUri,
        code_verifier: verifier, code,
      });
    },

    async cleanup() {
      for (const id of users.keys()) {
        const response = await fetch(`${base}/admin/realms/vertex/users/${id}`, { method: 'DELETE', headers: auth });
        if (response.status !== 204 && response.status !== 404) throw new Error('Could not remove a Keycloak smoke-test account');
      }
    },
  };
}
