#!/usr/bin/env node
// Live, non-destructive security probe of a deployed Vertex environment (QA, 2026-11-29). No credentials needed and
// none used. Every request is either a read or one the server must refuse; nothing is created.
//   node infra/aws/live-security-probe.mjs <domain> [--out results.json]
// Checks: every authenticated API operation refuses an anonymous call (401), forged/expired/alg:none/wrong-issuer
// tokens are refused, public endpoints validate input, webhook signatures are enforced, errors leak no internals,
// security headers on API and web apps, CORS allow-list, cookies, exposed files and source maps, HTTP methods,
// injection strings in public inputs, oversized bodies, rate limiting.
import { createHmac, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const domain = process.argv[2];
if (!domain) throw new Error('usage: live-security-probe.mjs <domain> [--out file]');
const outIx = process.argv.indexOf('--out');
const api = `https://api.${domain}/api/v1`;
const apiRoot = `https://api.${domain}`;
const webs = { strata: `https://strata.${domain}`, fm: `https://fm.${domain}` };
const auth = `https://auth.${domain}`;
const results = [];
const record = (id, title, ok, evidence) => {
  results.push({ id, title, result: ok ? 'PASS' : 'FAIL', evidence });
  console.info(`${ok ? 'PASS' : 'FAIL'}  ${id}  ${title}${ok ? '' : `  -> ${evidence}`}`);
};
async function req(url, init = {}) {
  const res = await fetch(url, { redirect: 'manual', ...init });
  const text = await res.text();
  return { status: res.status, headers: res.headers, text };
}
// Internals only: stack frames, file paths, driver/SQL errors. (A field NAMED password in a validation error is fine.)
const LEAK = /(at\s+\S+\s+\(|node_modules|\/app\/dist|"stack"|QueryFailedError|syntax error at or near|kysely|SELECT\s.+FROM|ECONNREFUSED|"password"\s*:\s*"[^"]+")/i;

// ---- 1. Every authenticated operation refuses an anonymous call --------------------------------------------------
const ops = JSON.parse(readFileSync(new URL('../../tmp/qa/ops.json', import.meta.url), 'utf8'));
const fill = (p) => p.replace(/\{[^}]+\}/g, (m) => (/kind/.test(m) ? 'payments' : /provider/.test(m) ? 'mock' : randomUUID()));
let anonOk = 0;
const anonFail = [];
const notImplemented = [];
const planned = [];
for (const [method, path, kind, , isPlanned] of ops) {
  if (kind !== 'auth') continue;
  // x-planned in OPENAPI.yaml: documented on purpose before it is built; reported, not failed.
  if (isPlanned) { planned.push(`${method} ${path}`); continue; }
  const r = await req(api + fill(path), { method, headers: { 'content-type': 'application/json' }, body: method === 'GET' || method === 'DELETE' ? undefined : '{}' });
  if (r.status === 401) anonOk++;
  else if (r.status === 404 && /Cannot (GET|POST|PUT|PATCH|DELETE)/.test(r.text)) notImplemented.push(`${method} ${path}`);
  else anonFail.push(`${method} ${path} -> ${r.status}`);
  if (LEAK.test(r.text)) anonFail.push(`${method} ${path} leaks: ${r.text.slice(0, 120)}`);
}
record('LIVE-AUTH-01', `Every implemented authenticated API operation (${anonOk + anonFail.length}) refuses an anonymous call with 401`, anonFail.length === 0, anonFail.slice(0, 10).join('; ') || `${anonOk}/${anonOk} returned 401`);
record('LIVE-CONTRACT-01', `Every operation documented in OPENAPI.yaml and not x-planned exists on the server (${planned.length} x-planned skipped: ${planned.join(', ')})`, notImplemented.length === 0, notImplemented.join('; ') || 'all documented operations routed');
{
  const r = await req(`${api}/identity/api-clients/verify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ apiClientId: randomUUID(), code: 'x'.repeat(32) }) });
  record('LIVE-AUTH-04', 'POST /identity/api-clients/verify with a valid body but no token is refused with 401', r.status === 401, `status ${r.status}`);
}

// ---- 2. Forged tokens ----------------------------------------------------------------------------------------------
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const claims = { iss: `${auth}/realms/vertex`, aud: 'vertex-api', sub: randomUUID(), tid: '11111111-1111-4111-8111-111111111111', exp: now + 600, iat: now, acr: 'mfa', amr: ['otp'] };
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const rs256 = (payload, header = { alg: 'RS256', typ: 'JWT', kid: 'attacker' }) => {
  const data = `${b64(header)}.${b64(payload)}`;
  return `${data}.${sign('RSA-SHA256', Buffer.from(data), privateKey).toString('base64url')}`;
};
const tokens = {
  'alg none': `${b64({ alg: 'none', typ: 'JWT' })}.${b64(claims)}.`,
  'self-signed RS256 (attacker key)': rs256(claims),
  'HS256 signed with the public realm name': (() => { const d = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}`; return `${d}.${createHmac('sha256', 'vertex').update(d).digest('base64url')}`; })(),
  'expired': rs256({ ...claims, exp: now - 3600 }),
  'wrong issuer': rs256({ ...claims, iss: 'https://evil.example/realms/vertex' }),
  'garbage': 'not.a.jwt',
  'empty bearer': '',
};
const tokenFails = [];
for (const [name, t] of Object.entries(tokens)) {
  const r = await req(`${api}/me`, { headers: { authorization: `Bearer ${t}` } });
  if (r.status !== 401) tokenFails.push(`${name} -> ${r.status}`);
  if (LEAK.test(r.text)) tokenFails.push(`${name} leaks`);
}
record('LIVE-AUTH-02', 'Forged, expired, alg:none, wrong-issuer and malformed tokens are refused (401) without leaking details', tokenFails.length === 0, tokenFails.join('; ') || `${Object.keys(tokens).length} token variants -> 401`);
{
  const r = await req(`${api}/me`, { headers: { authorization: 'Basic YWRtaW46YWRtaW4=' } });
  record('LIVE-AUTH-03', 'Basic auth is not accepted', r.status === 401, `status ${r.status}`);
}

// ---- 3. Public endpoints: validation and no leaks -----------------------------------------------------------------
const publicChecks = [
  ['POST', '/identity/invites/accept', {}, [400, 401, 404, 422]],
  ['POST', '/identity/invites/accept', { token: "' OR 1=1 --", password: 'x' }, [400, 401, 404, 422]],
  ['POST', '/identity/home-realm', {}, [400, 422]],
  ['POST', '/identity/home-realm', { email: '<script>alert(1)</script>@x' }, [200, 400, 422]],
  ['GET', `/pay/${encodeURIComponent("1' OR '1'='1")}`, undefined, [400, 401, 404, 410, 422]],
  ['GET', '/pay/../../etc/passwd', undefined, [400, 401, 404]],
  ['POST', `/pay/${randomUUID()}/checkout`, {}, [400, 401, 404, 410, 422]],
];
const pubFails = [];
for (const [method, path, body, okStatuses] of publicChecks) {
  const r = await req(api + path, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!okStatuses.includes(r.status)) pubFails.push(`${method} ${path} -> ${r.status}`);
  if (r.status >= 500) pubFails.push(`${method} ${path} server error ${r.status}`);
  if (LEAK.test(r.text)) pubFails.push(`${method} ${path} leaks: ${r.text.slice(0, 160)}`);
  if (/<script>alert/.test(r.text) && /text\/html/.test(r.headers.get('content-type') ?? '')) pubFails.push(`${path} reflects script as HTML`);
}
record('LIVE-PUB-01', 'Public endpoints reject empty, injection and traversal input with 4xx and no internals', pubFails.length === 0, pubFails.join('; ') || `${publicChecks.length} requests handled`);

// ---- 4. Webhooks: signature enforced -------------------------------------------------------------------------------
const whFails = [];
for (const kind of ['payments', 'collections']) {
  for (const [name, headers] of [['no signature', {}], ['wrong signature', { 'x-signature': 'sha256=deadbeef', 'x-vertex-signature': 't=1,v1=deadbeef', 'stripe-signature': 't=1,v1=deadbeef' }]]) {
    const r = await req(`${api}/integrations/${kind}/mock/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ id: randomUUID(), type: 'payment.succeeded', data: { amount: 100000 } }) });
    if (![400, 401, 403, 404, 422].includes(r.status)) whFails.push(`${kind} ${name} -> ${r.status}`);
    if (LEAK.test(r.text)) whFails.push(`${kind} ${name} leaks`);
  }
}
record('LIVE-WH-01', 'Provider webhooks without a valid signature are refused', whFails.length === 0, whFails.join('; ') || '4 unsigned/wrongly signed webhooks refused');

// ---- 5. Headers ---------------------------------------------------------------------------------------------------
{
  const r = await req(`${api}/health`);
  const h = (n) => r.headers.get(n) ?? '';
  const missing = ['x-content-type-options', 'strict-transport-security'].filter((n) => !h(n));
  const bad = [];
  if (h('x-powered-by')) bad.push(`x-powered-by: ${h('x-powered-by')}`);
  if (h('server')) bad.push(`server: ${h('server')}`);
  if (h('cache-control') !== 'no-store') bad.push(`cache-control: ${h('cache-control') || 'absent'}`);
  record('LIVE-HDR-01', 'API sends nosniff, HSTS and Cache-Control: no-store, and no X-Powered-By/Server banner', missing.length === 0 && bad.length === 0, [...missing.map((m) => `missing ${m}`), ...bad].join('; ') || 'ok');
}
for (const [name, url] of Object.entries(webs)) {
  const r = await req(`${url}/`);
  const h = (n) => r.headers.get(n) ?? '';
  const csp = h('content-security-policy');
  const problems = [];
  if (!csp) problems.push('no CSP');
  if (/'unsafe-inline'|'unsafe-eval'/.test(csp.replace(/style-src[^;]*/, ''))) problems.push('script unsafe-inline/eval');
  if (!/frame-ancestors 'none'/.test(csp)) problems.push('no frame-ancestors none');
  if (!/object-src 'none'/.test(csp)) problems.push('no object-src none');
  for (const n of ['x-content-type-options', 'referrer-policy', 'strict-transport-security', 'x-frame-options']) if (!h(n)) problems.push(`missing ${n}`);
  if (h('server')) problems.push(`server banner ${h('server')}`);
  record(`LIVE-HDR-${name.toUpperCase()}`, `${name} web app: CSP without unsafe script sources, no framing, nosniff, referrer policy`, problems.length === 0, problems.join('; ') || csp.slice(0, 140));
}

// ---- 6. CORS ------------------------------------------------------------------------------------------------------
{
  const probe = async (origin) => (await req(`${api}/me`, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization' } })).headers;
  const good = await probe(webs.strata);
  const evil = await probe('https://evil.example');
  const nul = await probe('null');
  const sub = await probe(`https://evil.strata.${domain}`);
  const problems = [];
  if (good.get('access-control-allow-origin') !== webs.strata) problems.push('strata origin not allowed');
  for (const [n, h] of [['evil', evil], ['null', nul], ['look-alike subdomain', sub]]) if (h.get('access-control-allow-origin')) problems.push(`${n} origin allowed: ${h.get('access-control-allow-origin')}`);
  if (good.get('access-control-allow-origin') === '*') problems.push('wildcard');
  record('LIVE-CORS-01', 'CORS allows exactly the product origins (not *, null, look-alikes or others)', problems.length === 0, problems.join('; ') || 'only https://strata/fm allowed');
}

// ---- 7. Exposed files, source maps, methods, errors --------------------------------------------------------------
{
  const paths = ['/.env', '/.git/config', '/package.json', '/config.js.map', '/server-status', '/.DS_Store'];
  const exposed = [];
  for (const [name, url] of Object.entries(webs)) {
    const html = (await req(`${url}/`)).text;
    for (const p of paths) {
      const r = await req(url + p);
      // The SPA answers unknown paths with its own index.html; that is not an exposed file. Anything else served
      // with 200 is: compare with the shell byte for byte (the shell's markup differs between the product apps).
      if (r.status === 200 && r.text !== html) exposed.push(`${name}${p}`);
    }
    for (const src of [...html.matchAll(/src="([^"]+\.js)"/g)].map((m) => m[1])) {
      const js = await req(new URL(src, url).href);
      if (/sourceMappingURL=/.test(js.text.slice(-300))) exposed.push(`${name} ${src} references a source map`);
      // Secret VALUES, not names (oidc-client-ts ships the constant "client_secret_post").
      if (/(sk-ant-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|client_secret["']?\s*[:=]\s*["'][A-Za-z0-9_-]{16,}|BEGIN (RSA |EC )?PRIVATE KEY|dev-only-[a-z0-9-]+)/.test(js.text)) exposed.push(`${name} ${src} contains a secret-looking value`);
    }
  }
  for (const p of ['/api/v1/../../.env', '/.env', '/api/docs', '/api/v1/docs', '/swagger', '/metrics', '/debug']) {
    const r = await req(apiRoot + p);
    if (r.status === 200) exposed.push(`api${p} -> 200`);
  }
  record('LIVE-EXPO-01', 'No secrets, dotfiles, source maps, API docs, metrics or debug endpoints are served', exposed.length === 0, exposed.join('; ') || 'none exposed');
}
{
  const problems = [];
  for (const m of ['TRACE', 'TRACK']) {
    const r = await req(`${api}/health`, { method: m }).catch((e) => ({ status: `error ${e.message}`, text: '' }));
    if (r.status === 200) problems.push(`${m} 200`);
  }
  const notFound = await req(`${api}/definitely-not-a-route`);
  if (notFound.status !== 404 || LEAK.test(notFound.text)) problems.push(`unknown route -> ${notFound.status}`);
  const badJson = await req(`${api}/identity/home-realm`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"email":' });
  if (badJson.status >= 500 || LEAK.test(badJson.text)) problems.push(`malformed JSON -> ${badJson.status} ${badJson.text.slice(0, 80)}`);
  const big = await req(`${api}/identity/home-realm`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'a'.repeat(5_000_000) + '@x.example' }) });
  if (![400, 413, 422].includes(big.status)) problems.push(`5 MB body -> ${big.status}`);
  const ct = notFound.headers.get('content-type') ?? '';
  if (!/problem\+json|application\/json/.test(ct)) problems.push(`error content-type ${ct}`);
  record('LIVE-ERR-01', 'TRACE refused; unknown route 404 problem+json; malformed JSON and a 5 MB body refused without 5xx or internals', problems.length === 0, problems.join('; ') || `404 ${ct}; big body ${big.status}; bad json ${badJson.status}`);
}

// ---- 8. Keycloak exposure -----------------------------------------------------------------------------------------
{
  const problems = [];
  for (const p of ['/admin/', '/admin/master/console/', '/realms/master/', '/admin/realms/vertex/users']) {
    const r = await req(auth + p);
    if (r.status !== 403) problems.push(`${p} -> ${r.status}`);
  }
  const reg = await req(`${auth}/realms/vertex/protocol/openid-connect/registrations?client_id=vertex-strata&response_type=code`);
  if (reg.status === 200 && /register/i.test(reg.text) && !/not allowed|disabled/i.test(reg.text)) problems.push('self-registration page served');
  const pw = await req(`${auth}/realms/vertex/protocol/openid-connect/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'password', client_id: 'vertex-strata', username: 'admin@northshore.example', password: 'wrong-password-probe' }) });
  if (pw.status === 200) problems.push('password grant issued a token');
  const body = pw.text;
  if (!/unauthorized_client|invalid_grant|invalid_client/.test(body)) problems.push(`password grant answer: ${body.slice(0, 80)}`);
  record('LIVE-KC-01', 'Keycloak admin/master realm 403 from the internet; no self-registration; password grant disabled', problems.length === 0, problems.join('; ') || `password grant: ${body.slice(0, 60)}`);
}

// ---- 9. Rate limit (burst of 260 cheap anonymous requests; the limit is 200 per 10 s per client) -------------------
{
  const statuses = await Promise.all(Array.from({ length: 260 }, () => fetch(`${api}/me`).then((r) => r.status).catch(() => 0)));
  const limited = statuses.filter((s) => s === 429).length;
  record('LIVE-RATE-01', 'A burst above the per-client limit is answered with 429', limited > 0, `${limited} of 260 got 429; others: ${[...new Set(statuses.filter((s) => s !== 429))].join(',')}`);
}

const passed = results.filter((r) => r.result === 'PASS').length;
console.info(`\n${passed}/${results.length} live checks passed on ${domain}`);
if (outIx > 0) writeFileSync(process.argv[outIx + 1], JSON.stringify({ domain, at: new Date().toISOString(), results }, null, 2));
process.exit(passed === results.length ? 0 : 1);
