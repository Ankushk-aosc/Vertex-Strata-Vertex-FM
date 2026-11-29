#!/usr/bin/env node
// Builds the Keycloak realm for the single-server DEMO environment (DEP-02) from the development realm
// (infra/keycloak/vertex-realm.json), and a credentials file for the synthetic demo users.
//
//   node build-demo-realm.mjs --domain <DOMAIN> --in vertex-realm.json --out realm.json --users demo-users.txt
//
// Same hardening as the production realm (SEC-18, PR #73: https origins only, TLS required, no identity providers,
// no client secrets in the file, no password grant, no wildcards), with three differences a demo needs:
// - the synthetic demo users stay (their ids match seed/identity.json), each with its OWN random password, never the
//   shared dev password; staff still have to set up MFA (TOTP) at first sign-in;
// - the vertex-api-admin service-account user stays: it holds the realm-management roles the API uses to manage
//   users (dropping it, as PR #73 does, breaks invites and logout);
// - the mock-resident-app client stays (the demo runs the mock providers); Keycloak generates its secret.
// The credentials file must stay on the server (chmod 600); it is never committed.
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { domain: { type: 'string' }, in: { type: 'string' }, out: { type: 'string' }, users: { type: 'string' } } });
for (const k of ['domain', 'in', 'out', 'users']) if (!values[k]) throw new Error(`--${k} is required`);
if (!/^[a-z0-9.-]+\.[a-z0-9-]{2,}$/i.test(values.domain)) throw new Error(`--domain is not a domain: ${values.domain}`);

const realm = JSON.parse(readFileSync(values.in, 'utf8'));
const origins = { 'vertex-strata': `https://strata.${values.domain}`, 'vertex-fm': `https://fm.${values.domain}` };

// The development realm is named "Vertex (local)"; the sign-in page must not say that on a live site (QA audit).
realm.displayName = 'Vertex';
realm.displayNameHtml = 'Vertex';
realm.sslRequired = 'all';
realm.registrationAllowed = false;
realm.bruteForceProtected = true;
realm.identityProviders = [];
realm.identityProviderMappers = [];
realm.clients = (realm.clients ?? []).map((client) => {
  const c = { ...client };
  delete c.secret;
  c.directAccessGrantsEnabled = false;
  c.implicitFlowEnabled = false;
  const origin = origins[c.clientId];
  if (origin) {
    c.redirectUris = [`${origin}/auth/callback`];
    c.webOrigins = [origin];
    c.attributes = { ...(c.attributes ?? {}), 'post.logout.redirect.uris': `${origin}/` };
  }
  return c;
});

// A readable but strong password: 4 groups of 5 base32 characters (100 bits).
const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
const password = () => [...randomBytes(20)].map((b) => alphabet[b % alphabet.length]).join('').match(/.{5}/g).join('-');
const lines = ['# Vertex demo users (synthetic). Keep this file on the server only. Staff set up MFA at first sign-in.', ''];
realm.users = (realm.users ?? []).map((user) => {
  const u = { ...user };
  if (u.serviceAccountClientId || u.username.startsWith('service-account-')) {
    delete u.credentials;
    return u;
  }
  const pw = password();
  u.credentials = [{ type: 'password', value: pw, temporary: false }];
  lines.push(`${u.username.padEnd(36)} ${pw}`);
  return u;
});

// Same final check as the production realm, except for the demo users and the mock client kept on purpose.
const problems = [];
const walk = (node, path) => {
  if (typeof node === 'string') {
    if (/dev-only/i.test(node)) problems.push(`${path}: dev-only value`);
    for (const m of node.match(/\bhttps?:\/\/[^\s"#]+/gi) ?? []) {
      const url = new URL(m);
      if (url.protocol === 'http:') problems.push(`${path}: plain http URL ${m}`);
      if (/^(localhost|127\.|0\.0\.0\.0)|\.localhost$/.test(url.hostname)) problems.push(`${path}: local address ${m}`);
    }
  } else if (Array.isArray(node)) node.forEach((v, i) => walk(v, `${path}[${i}]`));
  else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) if (k !== 'credentials') walk(v, `${path}.${k}`);
};
walk(realm, '$');
for (const c of realm.clients) {
  if (c.secret !== undefined) problems.push(`clients.${c.clientId}: secret in file`);
  for (const uri of [...(c.redirectUris ?? []), ...(c.webOrigins ?? [])]) if (uri.includes('*')) problems.push(`clients.${c.clientId}: wildcard ${uri}`);
}
if (problems.length) {
  console.error(`demo realm refused:\n- ${[...new Set(problems)].join('\n- ')}`);
  process.exit(1);
}
writeFileSync(values.out, `${JSON.stringify(realm, null, 2)}\n`, { mode: 0o600 });
writeFileSync(values.users, `${lines.join('\n')}\n`, { mode: 0o600 });
console.info(`build-demo-realm: wrote ${values.out} (${realm.users.length} users, ${realm.clients.length} clients) and ${values.users}`);
