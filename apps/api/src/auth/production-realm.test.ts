/**
 * SF-13 (BRD 12.4): the repo's Keycloak realm file is a development file (dev-only secrets, seeded users with a shared
 * password, the mock resident app's client, a test IdP on localhost, localhost redirects). These tests pin what the
 * production realm build removes and what the pre-import check refuses.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const DEV_REALM = JSON.parse(readFileSync(resolve(__dirname, '../../../../infra/keycloak/vertex-realm.json'), 'utf8'));
const ORIGINS = { strataUrl: 'https://strata.example.com', fmUrl: 'https://fm.example.com' };

// @ts-expect-error — plain ESM script without type declarations
const load = () => import('../../scripts/production-realm.mjs');

describe('SF-13: production Keycloak realm', () => {
  it('the development realm is refused for a deployed Keycloak, with each reason named', async () => {
    const { checkProductionRealm } = await load();
    const problems: string[] = checkProductionRealm(DEV_REALM);
    const text = problems.join('\n');
    expect(text).toMatch(/users: 11 seeded user/);
    expect(text).toMatch(/clients: mock-resident-app is a development-only client/);
    expect(text).toMatch(/clients\.vertex-api-admin\.secret/);
    expect(text).toMatch(/identityProviders: corp/);
    expect(text).toMatch(/sslRequired: "external"/);
    expect(text).toMatch(/dev-only value/);
    expect(text).toMatch(/local address http:\/\/localhost:5173/);
  });

  it('the production build keeps the realm settings but no user, secret, test IdP, mock client or local URL', async () => {
    const { buildProductionRealm, checkProductionRealm } = await load();
    const before = JSON.stringify(DEV_REALM);
    const prod = buildProductionRealm(DEV_REALM, ORIGINS);
    expect(JSON.stringify(DEV_REALM)).toBe(before); // the dev realm object is not changed
    expect(checkProductionRealm(prod)).toEqual([]);
    expect(prod.users).toBeUndefined();
    expect(prod.identityProviders).toEqual([]);
    expect(prod.sslRequired).toBe('all');
    expect(prod.clients.map((c: { clientId: string }) => c.clientId)).toEqual(['vertex-strata', 'vertex-fm', 'vertex-api', 'vertex-api-admin']);
    expect(prod.clients.some((c: { secret?: string }) => c.secret !== undefined)).toBe(false);
    const strata = prod.clients.find((c: { clientId: string }) => c.clientId === 'vertex-strata');
    expect(strata.redirectUris).toEqual(['https://strata.example.com/auth/callback']);
    expect(strata.webOrigins).toEqual(['https://strata.example.com']);
    expect(strata.attributes['post.logout.redirect.uris']).toBe('https://strata.example.com/');
    // Security settings carried over unchanged: MFA flow, brute-force protection, password policy, PKCE.
    expect(prod.browserFlow).toBe(DEV_REALM.browserFlow);
    expect(prod.authenticationFlows).toEqual(DEV_REALM.authenticationFlows);
    expect(prod.bruteForceProtected).toBe(true);
    expect(prod.passwordPolicy).toBe(DEV_REALM.passwordPolicy);
    expect(strata.attributes['pkce.code.challenge.method']).toBe('S256');
  });

  it.each([
    ['http://strata.example.com', /https/],
    ['https://localhost:5173', /local address/],
    ['https://strata.example.com/app', /origin only/],
    ['strata.example.com', /not a URL/],
  ])('refuses %s as an app origin', async (strataUrl, message) => {
    const { buildProductionRealm } = await load();
    expect(() => buildProductionRealm(DEV_REALM, { ...ORIGINS, strataUrl })).toThrow(message);
  });

  it('the check refuses settings that would weaken a hand-edited realm', async () => {
    const { buildProductionRealm, checkProductionRealm } = await load();
    const prod = buildProductionRealm(DEV_REALM, ORIGINS);
    const edited = structuredClone(prod);
    edited.bruteForceProtected = false;
    edited.registrationAllowed = true;
    edited.clients[0].directAccessGrantsEnabled = true;
    edited.clients[1].redirectUris = ['https://fm.example.com/*'];
    const text = checkProductionRealm(edited).join('\n');
    expect(text).toMatch(/bruteForceProtected/);
    expect(text).toMatch(/registrationAllowed/);
    expect(text).toMatch(/vertex-strata\.directAccessGrantsEnabled/);
    expect(text).toMatch(/vertex-fm: wildcard/);
  });
});
