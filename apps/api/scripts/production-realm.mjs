// SF-13: the Keycloak realm file in the repo (infra/keycloak/vertex-realm.json) is for local development. It holds
// dev-only client secrets, eleven seeded users with a shared dev password, the mock resident app's client-credentials
// client, a test corporate IdP ("corp") on localhost and localhost redirect URIs. Imported as is into a deployed
// Keycloak, all of that would be live. This module builds a production realm from it and checks a realm file before
// it is imported.
//
//   node apps/api/scripts/keycloak-production-realm.mjs --strata-url https://strata.<domain> --fm-url https://fm.<domain> --out vertex-realm.production.json
//   node apps/api/scripts/keycloak-production-realm.mjs --check vertex-realm.production.json
//
// What the build does (docs/13-devops/DEPLOYMENT.md "Production realm"):
// - drops every person (people are invited through the API, IDENTITY_AND_AUTH.md) and the dev-only clients, but
//   keeps the service-account users of the clients that stay (QA-D18). vertex-api-admin's service account holds the
//   realm-management roles (view-users, manage-users) the API uses to invite people; without it invites fail;
// - drops identity providers and their mappers (tenant SSO is configured per tenant, not shipped in the file);
// - drops every client secret, so the deployed Keycloak holds its own (set or rotate them there, then give the API
//   its admin client secret through KEYCLOAK_ADMIN_CLIENT_SECRET);
// - points the two web clients at the given https origins only;
// - requires TLS for every request (sslRequired "all").

/** Clients that exist only for local development and tests. */
export const DEV_ONLY_CLIENTS = ['mock-resident-app'];

/** The browser clients and the app origin each one belongs to. */
const WEB_CLIENTS = { 'vertex-strata': 'strataUrl', 'vertex-fm': 'fmUrl' };

function httpsOrigin(name, value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name}: not a URL: ${value}`);
  }
  if (url.protocol !== 'https:') throw new Error(`${name}: must use https: ${value}`);
  if (isLocalHost(url.hostname)) throw new Error(`${name}: must not be a local address: ${value}`);
  if (url.pathname !== '/' || url.search || url.hash) throw new Error(`${name}: must be an origin only (no path): ${value}`);
  return url.origin;
}

function isLocalHost(host) {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  return h === 'localhost' || h.endsWith('.localhost') || h === '::1' || /^127\./.test(h) || h === '0.0.0.0';
}

/** True for the user Keycloak creates for a client's service account (client credentials), not a person. */
function isServiceAccount(user) {
  return typeof user.serviceAccountClientId === 'string' && user.serviceAccountClientId !== '';
}

/** Clients in `realm` that use a service account. */
function serviceAccountClients(realm) {
  return (realm.clients ?? []).filter((c) => c.serviceAccountsEnabled).map((c) => c.clientId);
}

/** A production realm built from the development one. Does not change `dev`. */
export function buildProductionRealm(dev, { strataUrl, fmUrl }) {
  const origins = { strataUrl: httpsOrigin('strataUrl', strataUrl), fmUrl: httpsOrigin('fmUrl', fmUrl) };
  const realm = structuredClone(dev);
  const keptClients = new Set((realm.clients ?? []).map((c) => c.clientId).filter((id) => !DEV_ONLY_CLIENTS.includes(id)));
  // Only the service accounts of the clients that stay, each without credentials (they authenticate with the
  // client's own secret, which the deployed Keycloak holds).
  realm.users = (realm.users ?? [])
    .filter((u) => isServiceAccount(u) && keptClients.has(u.serviceAccountClientId))
    .map((u) => {
      const user = { ...u };
      delete user.credentials;
      return user;
    });
  realm.identityProviders = [];
  realm.identityProviderMappers = [];
  realm.sslRequired = 'all';
  realm.clients = (realm.clients ?? [])
    .filter((c) => !DEV_ONLY_CLIENTS.includes(c.clientId))
    .map((client) => {
      const c = { ...client };
      delete c.secret;
      const originKey = WEB_CLIENTS[c.clientId];
      if (originKey) {
        const origin = origins[originKey];
        c.redirectUris = [`${origin}/auth/callback`];
        c.webOrigins = [origin];
        c.attributes = { ...(c.attributes ?? {}), 'post.logout.redirect.uris': `${origin}/` };
      }
      return c;
    });
  return realm;
}

/** Every reason `realm` must not be imported into a deployed Keycloak; empty when it may. */
export function checkProductionRealm(realm) {
  const problems = [];
  const people = (realm.users ?? []).filter((u) => !isServiceAccount(u));
  if (people.length) problems.push(`users: ${people.length} seeded user(s); people are invited through the API`);
  const clientIds = new Set((realm.clients ?? []).map((c) => c.clientId));
  for (const u of (realm.users ?? []).filter(isServiceAccount)) {
    if (u.credentials?.length) problems.push(`users.${u.username}.credentials: a service account must not have credentials`);
    if (!clientIds.has(u.serviceAccountClientId)) problems.push(`users.${u.username}: service account of a client that is not in the realm (${u.serviceAccountClientId})`);
  }
  // QA-D18: a client that uses a service account needs its service-account user, or it gets no roles. For
  // vertex-api-admin that means the API cannot invite anyone.
  for (const clientId of serviceAccountClients(realm)) {
    if (!(realm.users ?? []).some((u) => u.serviceAccountClientId === clientId)) {
      problems.push(`clients.${clientId}: service accounts are on, but its service-account user (and so its roles) is missing`);
    }
  }
  const apiAdmin = (realm.users ?? []).find((u) => u.serviceAccountClientId === 'vertex-api-admin');
  if (clientIds.has('vertex-api-admin')) {
    const roles = apiAdmin?.clientRoles?.['realm-management'] ?? [];
    for (const role of ['view-users', 'manage-users']) {
      if (!roles.includes(role)) problems.push(`users.service-account-vertex-api-admin: missing realm-management role ${role} (the API invites people with it)`);
    }
  }
  // FIX-02: Keycloak's AMR mapper drops an authenticator reference whose max age is missing or 0 (it counts as already
  // expired), so tokens carry amr [] and the API refuses every staff user with 403 MFA_REQUIRED.
  for (const c of realm.authenticatorConfig ?? []) {
    if (c.config?.['default.reference.value'] === undefined) continue;
    const maxAge = Number(c.config['default.reference.maxAge']);
    if (!(maxAge > 0)) problems.push(`authenticatorConfig.${c.alias}: default.reference.maxAge must be a positive number of seconds, or the token's amr loses "${c.config['default.reference.value']}"`);
  }
  if (realm.identityProviders?.length) problems.push(`identityProviders: ${realm.identityProviders.map((i) => i.alias).join(', ')} (tenant SSO is configured per tenant)`);
  if (realm.sslRequired !== 'all') problems.push(`sslRequired: "${realm.sslRequired}", must be "all"`);
  if (realm.bruteForceProtected !== true) problems.push('bruteForceProtected: must be true');
  if (realm.registrationAllowed) problems.push('registrationAllowed: must be false (people are invited)');
  for (const c of realm.clients ?? []) {
    if (DEV_ONLY_CLIENTS.includes(c.clientId)) problems.push(`clients: ${c.clientId} is a development-only client`);
    if (c.secret !== undefined) problems.push(`clients.${c.clientId}.secret: client secrets must not be in the file`);
    if (c.directAccessGrantsEnabled) problems.push(`clients.${c.clientId}.directAccessGrantsEnabled: the password grant must be off`);
    if (c.implicitFlowEnabled) problems.push(`clients.${c.clientId}.implicitFlowEnabled: the implicit flow must be off`);
    for (const uri of [...(c.redirectUris ?? []), ...(c.webOrigins ?? [])]) {
      if (uri === '*' || uri.includes('*')) problems.push(`clients.${c.clientId}: wildcard redirect or origin "${uri}"`);
    }
  }
  walkStrings(realm, (path, value) => {
    if (/dev-only/i.test(value)) problems.push(`${path}: contains a dev-only value`);
    for (const m of value.match(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"#]+/gi) ?? []) {
      let url;
      try {
        url = new URL(m);
      } catch {
        continue;
      }
      if (url.protocol === 'http:') problems.push(`${path}: plain http URL ${m}`);
      if (isLocalHost(url.hostname)) problems.push(`${path}: local address ${m}`);
    }
  });
  return [...new Set(problems)];
}

function walkStrings(node, visit, path = '$') {
  if (typeof node === 'string') visit(path, node);
  else if (Array.isArray(node)) node.forEach((v, i) => walkStrings(v, visit, `${path}[${i}]`));
  else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) walkStrings(v, visit, `${path}.${k}`);
}
