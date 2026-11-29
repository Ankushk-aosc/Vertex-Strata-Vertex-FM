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
// - drops every user (people are invited through the API, IDENTITY_AND_AUTH.md) and the dev-only clients;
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

/** A production realm built from the development one. Does not change `dev`. */
export function buildProductionRealm(dev, { strataUrl, fmUrl }) {
  const origins = { strataUrl: httpsOrigin('strataUrl', strataUrl), fmUrl: httpsOrigin('fmUrl', fmUrl) };
  const realm = structuredClone(dev);
  delete realm.users;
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
  if (realm.users?.length) problems.push(`users: ${realm.users.length} seeded user(s); people are invited through the API`);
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
