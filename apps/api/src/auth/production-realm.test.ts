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
    expect(text).toMatch(/users: 10 seeded user/); // the 11th is vertex-api-admin's service account, not a person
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
    // QA-D18: no person, but the API admin client's service account stays, with the roles invites need.
    expect(prod.users).toEqual([
      {
        username: 'service-account-vertex-api-admin',
        enabled: true,
        serviceAccountClientId: 'vertex-api-admin',
        clientRoles: { 'realm-management': ['view-users', 'manage-users'] },
      },
    ]);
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

  it('FIX-02: every amr reference has a positive max age, or Keycloak drops it and staff tokens carry amr []', async () => {
    // Real Keycloak 26.1 (2026-11-30, throwaway container, this realm): without default.reference.maxAge a password +
    // one-time-code sign-in gave amr [] and the API refused every staff request (403 MFA_REQUIRED); with 36000 it
    // gave ["pwd","otp"]. The API's MFA tests use hand-made tokens, so only the realm file can pin this.
    const refs = (DEV_REALM.authenticatorConfig as Array<{ alias: string; config: Record<string, string> }>).filter((c) => c.config['default.reference.value']);
    expect(refs.map((c) => c.config['default.reference.value']).sort()).toEqual(['otp', 'pwd']);
    for (const c of refs) expect(Number(c.config['default.reference.maxAge']), c.alias).toBeGreaterThan(0);

    const { buildProductionRealm, checkProductionRealm } = await load();
    const prod = buildProductionRealm(DEV_REALM, ORIGINS);
    expect(prod.authenticatorConfig).toEqual(DEV_REALM.authenticatorConfig); // the production build keeps them
    for (const maxAge of [undefined, '0']) {
      const broken = structuredClone(prod);
      for (const c of broken.authenticatorConfig) {
        if (maxAge === undefined) delete c.config['default.reference.maxAge'];
        else c.config['default.reference.maxAge'] = maxAge;
      }
      const problems: string[] = checkProductionRealm(broken);
      expect(problems).toContain('authenticatorConfig.vertex amr otp: default.reference.maxAge must be a positive number of seconds, or the token\'s amr loses "otp"');
      expect(problems.filter((p) => p.startsWith('authenticatorConfig.'))).toHaveLength(2);
    }
  });

  it('QA-D18: a realm without the API admin service account, or with its roles cut, is refused', async () => {
    const { buildProductionRealm, checkProductionRealm } = await load();
    const prod = buildProductionRealm(DEV_REALM, ORIGINS);

    const dropped = structuredClone(prod);
    delete dropped.users; // what the first version of the build produced
    const droppedText = checkProductionRealm(dropped).join('\n');
    expect(droppedText).toMatch(/clients\.vertex-api-admin: service accounts are on, but its service-account user/);
    expect(droppedText).toMatch(/missing realm-management role manage-users/);

    const cut = structuredClone(prod);
    cut.users[0].clientRoles['realm-management'] = ['view-users'];
    expect(checkProductionRealm(cut)).toEqual([
      'users.service-account-vertex-api-admin: missing realm-management role manage-users (the API invites people with it)',
    ]);

    const withPassword = structuredClone(prod);
    withPassword.users[0].credentials = [{ type: 'password', value: 'x' }];
    expect(checkProductionRealm(withPassword).join('\n')).toMatch(/service-account-vertex-api-admin\.credentials/);

    const orphan = structuredClone(prod);
    orphan.users.push({ username: 'service-account-mock-resident-app', enabled: true, serviceAccountClientId: 'mock-resident-app' });
    expect(checkProductionRealm(orphan).join('\n')).toMatch(/client that is not in the realm \(mock-resident-app\)/);
  });
});
