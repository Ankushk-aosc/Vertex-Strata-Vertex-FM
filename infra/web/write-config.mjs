#!/usr/bin/env node
// Writes a product web app's runtime config (window.__VERTEX_CONFIG__) into a built dist folder, for static hosting
// (S3 + CloudFront: infra/aws/static-web-deploy.sh; AWS Amplify: amplify.yml). Same values and checks as the
// container entrypoint infra/web/40-vertex-config.sh, so one build can go to any domain.
//
//   STRATA_APP_URL=... FM_APP_URL=... API_BASE_URL=... AUTH_BASE_URL=... OIDC_CLIENT_ID=vertex-fm \
//     node infra/web/write-config.mjs apps/fm-frontend/dist
//
// Production values must be https (set VERTEX_ALLOW_HTTP=1 only for a local test).
import { writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dist = process.argv[2];
const fail = (msg) => {
  console.error(`write-config: ${msg}`);
  process.exit(1);
};
if (!dist || !existsSync(join(dist, 'index.html'))) fail('usage: write-config.mjs <dist folder containing index.html>');

const SAFE = /^[A-Za-z0-9._~:/?#@!$&()*+,;=%-]+$/;
const scheme = process.env.VERTEX_ALLOW_HTTP === '1' ? /^https?:\/\// : /^https:\/\//;
const value = (name, { url = true } = {}) => {
  const v = process.env[name];
  if (!v) fail(`${name} is required`);
  if (!SAFE.test(v)) fail(`${name} contains characters that are not allowed`);
  if (url && !scheme.test(v)) fail(`${name} must be an ${process.env.VERTEX_ALLOW_HTTP === '1' ? 'http(s)' : 'https'} URL`);
  return v;
};

const realm = process.env.OIDC_REALM || 'vertex';
if (!/^[A-Za-z0-9_-]+$/.test(realm)) fail('OIDC_REALM is invalid');

const config = {
  apiBaseUrl: value('API_BASE_URL'),
  authBaseUrl: value('AUTH_BASE_URL'),
  oidcRealm: realm,
  oidcClientId: value('OIDC_CLIENT_ID', { url: false }),
  strataAppUrl: value('STRATA_APP_URL'),
  fmAppUrl: value('FM_APP_URL'),
};
writeFileSync(join(dist, 'config.js'), `window.__VERTEX_CONFIG__ = ${JSON.stringify(config)};\n`);
console.info(`write-config: wrote ${join(dist, 'config.js')} for ${config.oidcClientId} (API ${new URL(config.apiBaseUrl).origin})`);
