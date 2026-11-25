// Creates or updates the web app OIDC clients (vertex-strata, vertex-fm) and the mock resident app's
// client-credentials client (mock-resident-app, INT-05) in a running Keycloak from
// infra/keycloak/vertex-realm.json, without re-importing the realm (which would reset users and enrolled TOTP).
// Local dev only: it signs in to the master realm with the compose bootstrap admin.
//   pnpm auth:sync-clients
// Env: KEYCLOAK_URL (default http://localhost:8080), KEYCLOAK_ADMIN_USER / KEYCLOAK_ADMIN_PASSWORD
// (default: the dummy values in infra/docker-compose.yml).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const base = process.env.KEYCLOAK_URL ?? 'http://localhost:8080';
const user = process.env.KEYCLOAK_ADMIN_USER ?? 'admin';
const password = process.env.KEYCLOAK_ADMIN_PASSWORD ?? 'dev-only-keycloak-admin';
const realmFile = fileURLToPath(new URL('../../../infra/keycloak/vertex-realm.json', import.meta.url));
const realm = JSON.parse(readFileSync(realmFile, 'utf8'));
const WEB_CLIENTS = ['vertex-strata', 'vertex-fm', 'mock-resident-app'];

const tokenRes = await fetch(`${base}/realms/master/protocol/openid-connect/token`, {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ grant_type: 'password', client_id: 'admin-cli', username: user, password }),
});
if (!tokenRes.ok) throw new Error(`Keycloak admin sign-in failed: ${tokenRes.status}`);
const { access_token: token } = await tokenRes.json();
const api = (path, init = {}) =>
  fetch(`${base}/admin/realms/${realm.realm}${path}`, { ...init, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.headers ?? {}) } });

for (const clientId of WEB_CLIENTS) {
  const wanted = realm.clients.find((c) => c.clientId === clientId);
  if (!wanted) throw new Error(`${clientId} is not in ${realmFile}`);
  const existing = (await (await api(`/clients?clientId=${encodeURIComponent(clientId)}`)).json())[0];
  if (!existing) {
    const res = await api('/clients', { method: 'POST', body: JSON.stringify(wanted) });
    if (res.status !== 201) throw new Error(`create ${clientId}: ${res.status} ${await res.text()}`);
    console.info(`created ${clientId}`);
  } else {
    const { protocolMappers, ...settings } = wanted;
    const res = await api(`/clients/${existing.id}`, { method: 'PUT', body: JSON.stringify({ ...existing, ...settings }) });
    if (res.status !== 204) throw new Error(`update ${clientId}: ${res.status} ${await res.text()}`);
    const have = new Set((existing.protocolMappers ?? []).map((m) => m.name));
    for (const m of protocolMappers ?? []) {
      if (have.has(m.name)) continue;
      const r = await api(`/clients/${existing.id}/protocol-mappers/models`, { method: 'POST', body: JSON.stringify(m) });
      if (r.status !== 201) throw new Error(`mapper ${m.name} on ${clientId}: ${r.status}`);
    }
    console.info(`updated ${clientId}`);
  }
}
