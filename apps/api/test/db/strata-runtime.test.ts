import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { createApp } from '../../src/bootstrap';
import { createDb, TenantTransaction } from '../../src/core/database';
import { requestContext } from '../../src/core/request-context';
import { seedStrataDemo } from '../../src/strata/demo-seed';
import { StrataChangeWriter } from '../../src/strata/strata-changes';
import { InvariantsService } from '../../src/core/invariants.service';
import { StandardPostings } from '../../src/strata/standard-postings';
import { LedgerService } from '../../src/strata/ledger.service';
import { PeriodClose } from '../../src/strata/period-close';
import { APP_DATABASE_URL } from './helpers';
import { keycloakSmokeClient } from './keycloak-smoke-client';

type TestIdentity = { id: string; sub: string; tenantId: string; membershipId: string };
const db = createDb(APP_DATABASE_URL);
const transactions = new TenantTransaction(db);
let jwks: Server | undefined;
let keycloak: Awaited<ReturnType<typeof keycloakSmokeClient>> | undefined;
let app: NestFastifyApplication | undefined;
let first: TestIdentity;
let second: TestIdentity;
let scoped: TestIdentity;
let sign: (actor: TestIdentity, overrides?: Record<string, string>) => Promise<string>;
const fixtureTenants = new Set<string>();
const fixtureUsers = new Set<string>();
const ciphertext = Buffer.alloc(36, 0xa7);
let harbourViewId: string;

async function provisionIdentity(tenantId: string, role: string, schemeId?: string): Promise<TestIdentity> {
  const membershipId = randomUUID();
  const sub = keycloak ? await keycloak.createUser(tenantId, membershipId) : randomUUID();
  const actor = { id: randomUUID(), sub, membershipId, tenantId };
  await transactions.run(async (tx) => {
    await tx.insertInto('platform.users').values({ id: actor.id, name: 'Synthetic API user', kc_subject: actor.sub }).execute();
    await tx.insertInto('platform.memberships').values({
      id: actor.membershipId, tenant_id: tenantId, user_id: actor.id,
    }).execute();
    await tx.insertInto('platform.role_assignments').values({
      id: randomUUID(), tenant_id: tenantId, membership_id: actor.membershipId,
      role, scope_type: schemeId ? 'scheme' : 'tenant', scope_id: schemeId ?? null,
    }).execute();
  }, { tenantId });
  fixtureUsers.add(actor.id);
  return actor;
}

beforeAll(async () => {
  const livePassword = process.env.VERTEX_TEST_KEYCLOAK_PASSWORD;
  if (livePassword) keycloak = await keycloakSmokeClient(livePassword);
  const [northshore, riverbend] = await seedStrataDemo(db, randomUUID());
  if (!northshore || !riverbend) throw new Error('Expected two seeded tenants');
  fixtureTenants.add(northshore.id);
  fixtureTenants.add(riverbend.id);
  const harbour = northshore.schemes.find((scheme) => scheme.name === 'Harbour View');
  if (!harbour) throw new Error('Expected Harbour View');
  harbourViewId = harbour.id;
  first = await provisionIdentity(northshore.id, 'strata_manager');
  second = await provisionIdentity(riverbend.id, 'strata_manager');
  scoped = await provisionIdentity(northshore.id, 'committee_member', harbourViewId);

  if (keycloak) {
    const live = keycloak;
    vi.stubEnv('OIDC_ISSUER', live.issuer);
    sign = (actor) => live.signIn(actor.sub);
  } else {
    const { exportJWK, generateKeyPair, SignJWT } = await import('jose');
    const { privateKey, publicKey } = await generateKeyPair('RS256');
    const key = { ...await exportJWK(publicKey), kid: 'strata-test-key', alg: 'RS256', use: 'sig' };
    jwks = createServer((request, response) => {
      if (request.url !== '/realms/vertex/protocol/openid-connect/certs') {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ keys: [key] }));
    }).listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => jwks?.once('listening', resolve));
    const issuer = `http://127.0.0.1:${(jwks.address() as AddressInfo).port}/realms/vertex`;
    vi.stubEnv('OIDC_ISSUER', issuer);
    sign = (actor, overrides) => new SignJWT({
      sub: actor.sub, tid: actor.tenantId, mid: actor.membershipId, iss: issuer, aud: 'vertex-api', ...overrides,
    }).setProtectedHeader({ alg: 'RS256', kid: key.kid }).setIssuedAt().setExpirationTime('5m').sign(privateKey);
  }
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('DATABASE_URL', APP_DATABASE_URL);
  vi.stubEnv('OIDC_AUDIENCE', 'vertex-api');
  vi.stubEnv('STRATA_CRN_PROFILE', 'numeric-luhn-poc');
  vi.stubEnv('STRATA_TRUST_ACCOUNTS_JSON', JSON.stringify([first, second].map(({ tenantId }) => ({
    tenantId, registrationNo: 'CTS 90999', jurisdiction: 'AU-QLD',
    bank: 'Synthetic bank', bsb: '000-000', last4: '0000', encryptedAccountNumber: ciphertext.toString('base64'),
  }))));
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
}, 20_000);

afterAll(async () => {
  // The migrator owns the tables. Cleanup only touches this test's disposable tenants and users.
  const admin = createDb(process.env.DATABASE_MIGRATOR_URL ?? 'postgres://migrator:dev-only-migrator-password@localhost:5432/vertex');
  const cleanup = new TenantTransaction(admin);
  try {
    if (app) await app.close();
    for (const tenantId of fixtureTenants) {
      await cleanup.run(async (tx) => {
        for (const table of ['ledger_lines', 'journal_entries', 'reconciliations', 'periods', 'ownerships', 'occupancies', 'lots', 'buildings', 'portal_sites', 'bank_accounts', 'gl_accounts', 'funds', 'schemes']) {
          await tx.deleteFrom(`strata.${table}`).where('tenant_id', '=', tenantId).execute();
        }
        for (const table of ['contacts', 'audit_events', 'outbox_events', 'role_assignments', 'memberships']) {
          await tx.deleteFrom(`platform.${table}`).where('tenant_id', '=', tenantId).execute();
        }
        await tx.deleteFrom('platform.tenants').where('id', '=', tenantId).execute();
      }, { tenantId });
    }
    if (fixtureUsers.size) await admin.deleteFrom('platform.users').where('id', 'in', [...fixtureUsers]).execute();
  } finally {
    await admin.destroy();
    await db.destroy();
    if (jwks) await new Promise<void>((resolve, reject) => jwks?.close((err) => err ? reject(err) : resolve()));
    vi.unstubAllEnvs();
    await keycloak?.cleanup();
  }
}, 20_000);

it('runs the main API with verified bearer tokens, scoped permissions and transactional audit events', async () => {
  if (!app) throw new Error('Expected main app');
  const api = app;
  const root = '/api/v1';
  const schemesUrl = `${root}/strata/schemes`;
  const headers = { authorization: `Bearer ${await sign(first)}` };
  const headersSecond = { authorization: `Bearer ${await sign(second)}` };
  const scopeHeaders = { authorization: `Bearer ${await sign(scoped)}` };
  expect((await api.inject({ method: 'GET', url: schemesUrl })).statusCode).toBe(401);
  const invalidTokens = ['invalid-token'];
  if (!keycloak) invalidTokens.push(
    await sign(first, { aud: 'another-api' }),
    await sign(first, { tid: second.tenantId }),
    await sign(first, { sub: randomUUID() }),
  );
  for (const token of invalidTokens) {
    expect((await api.inject({ method: 'GET', url: schemesUrl, headers: { authorization: `Bearer ${token}` } })).statusCode).toBe(401);
  }
  const northshore = await api.inject({ method: 'GET', url: schemesUrl, headers });
  expect(northshore.json().data).toMatchObject([{ name: 'Garden Terrace', lotCount: 6 }, { name: 'Harbour View', lotCount: 12 }]);
  const riverbend = await api.inject({ method: 'GET', url: schemesUrl, headers: headersSecond });
  expect(riverbend.json().data).toMatchObject([{ name: 'Harbour View', lotCount: 2 }]);
  expect(riverbend.json().data[0].id).not.toBe(harbourViewId);
  const scopedList = await api.inject({ method: 'GET', url: schemesUrl, headers: scopeHeaders });
  expect(scopedList.json().data).toMatchObject([{ id: harbourViewId }]);
  const unconfigured = {
    name: 'Integrated scheme', registrationNo: 'CTS 90000', jurisdiction: 'AU-QLD',
    address: {}, levyFrequency: 'quarterly', firstDueDate: '2027-01-01',
  };
  expect((await api.inject({ method: 'POST', url: schemesUrl, payload: unconfigured, headers: scopeHeaders })).statusCode).toBe(403);
  const blocked = await api.inject({ method: 'POST', url: schemesUrl, payload: unconfigured, headers });
  expect(blocked.statusCode).toBe(503);
  expect(blocked.json().code).toBe('TRUST_ACCOUNT_UNAVAILABLE');

  async function create(url: string, payload: Record<string, unknown>, actorHeaders = headers) {
    const response = await api.inject({ method: 'POST', url, payload, headers: actorHeaders });
    expect(response.statusCode).toBe(201);
    return response.json();
  }
  const scheme = await create(schemesUrl, { ...unconfigured, registrationNo: 'CTS 90999' });
  expect(scheme).not.toHaveProperty('trustAccount');
  const building = await create(`${schemesUrl}/${scheme.id}/buildings`, { name: 'Block A' });
  const lot = await create(`${schemesUrl}/${scheme.id}/lots`, { lotNumber: '1', buildingId: building.id, entitlement: 10 });
  expect(lot.crn).toMatch(/^909990001\d$/);
  const lotUrl = `${root}/strata/lots/${lot.id}`;
  const previousOwner = await create(`${root}/contacts`, { kind: 'person', lastName: 'Fixture Previous', email: 'previous@example.test' });
  const newOwner = await create(`${root}/contacts`, { kind: 'person', lastName: 'Fixture Current' });
  await create(`${lotUrl}/occupancies`, { validFrom: '2027-01-01', contactId: previousOwner.id });
  await create(`${lotUrl}/ownerships`, { validFrom: '2027-01-01', contactId: previousOwner.id });
  await create(`${lotUrl}/ownerships`, { validFrom: '2027-02-01', contactId: newOwner.id });
  const reportUrl = `${root}/strata/reports/strata-roll?schemeId=${scheme.id}&asAt=2027-02-01`;
  expect((await api.inject({ method: 'GET', url: reportUrl, headers })).json().data)
    .toMatchObject([{ lotId: lot.id, owners: [{ contactId: newOwner.id }] }]);
  expect((await api.inject({ method: 'GET', url: reportUrl, headers: headersSecond })).statusCode).toBe(404);
  expect((await api.inject({ method: 'GET', url: reportUrl, headers: scopeHeaders })).statusCode).toBe(404);

  const secondScheme = await create(schemesUrl, { ...unconfigured, registrationNo: 'CTS 90999' }, headersSecond);
  const secondBuilding = await create(`${schemesUrl}/${secondScheme.id}/buildings`, { name: 'Block A' }, headersSecond);
  const secondLot = await create(`${schemesUrl}/${secondScheme.id}/lots`, {
    lotNumber: '1', buildingId: secondBuilding.id, entitlement: 10,
  }, headersSecond);
  expect(secondLot.crn).toBe(lot.crn);
  const secondLotUrl = `${root}/strata/lots/${secondLot.id}`;
  const former = await create(`${root}/contacts`, { kind: 'person', lastName: 'Fixture Former' }, headersSecond);
  const incoming = await create(`${root}/contacts`, { kind: 'person', lastName: 'Fixture Incoming' }, headersSecond);
  await create(`${secondLotUrl}/occupancies`, { validFrom: '2027-01-01', contactId: former.id }, headersSecond);
  await create(`${secondLotUrl}/ownerships`, { validFrom: '2027-01-01', contactId: former.id }, headersSecond);
  await create(`${secondLotUrl}/ownerships`, { validFrom: '2027-02-01', contactId: incoming.id }, headersSecond);
  const secondReport = await api.inject({
    method: 'GET', url: `${root}/strata/reports/strata-roll?schemeId=${secondScheme.id}&asAt=2027-02-01`, headers: headersSecond,
  });
  expect(secondReport.json().data).toMatchObject([{ lotId: secondLot.id, owners: [{ contactId: incoming.id }] }]);

  await transactions.run(async (tx) => {
    const trust = await tx.selectFrom('strata.bank_accounts').select('account_no_enc')
      .where('scheme_id', '=', scheme.id).executeTakeFirstOrThrow();
    expect(trust.account_no_enc).toEqual(ciphertext);
    const audit = await tx.selectFrom('platform.audit_events').selectAll().orderBy('occurred_at').execute();
    const events = await tx.selectFrom('platform.outbox_events').selectAll().orderBy('created_at').execute();
    expect(audit).toHaveLength(8);
    expect(audit.map((event) => event.id)).toEqual(events.map((event) => event.id));
    expect(audit.map((event) => event.prev_hash)).toEqual([null, ...audit.slice(0, -1).map((event) => event.hash)]);
    expect(audit.every((event) => event.actor_id === first.id)).toBe(true);
    expect(events.at(-1)?.type).toBe('strata.ownership.changed');
    expect(JSON.stringify({ audit, events })).not.toContain('previous@example.test');
    expect(JSON.stringify({ audit, events })).not.toContain(ciphertext.toString('base64'));
  }, { tenantId: first.tenantId });
});

it('rolls a business write and both event records back together', async () => {
  const actor = first;
  const id = randomUUID();
  const writer = new StrataChangeWriter(transactions);
  const marker = new Error('rollback fixture');
  await expect(requestContext.run({ principal: { tenantId: actor.tenantId, actorId: actor.id, actorType: 'user' } }, () =>
    transactions.run(async (tx) => {
      await tx.insertInto('platform.contacts').values({
        id, tenant_id: actor.tenantId, kind: 'person', first_name: 'Fixture',
      }).execute();
      await writer.record('strata.contact.created', 'contact', id);
      throw marker;
    }),
  )).rejects.toBe(marker);

  await transactions.run(async (tx) => {
    expect(await tx.selectFrom('platform.contacts').select('id').where('id', '=', id).execute()).toEqual([]);
    expect(await tx.selectFrom('platform.audit_events').select('id').where('entity_id', '=', id).execute()).toEqual([]);
    expect(await tx.selectFrom('platform.outbox_events').select('id').where('subject_id', '=', id).execute()).toEqual([]);
  }, { tenantId: actor.tenantId });
});

it('serves lot balances with verified identity and RBAC; serializes reversals and period close', async () => {
  const api = app!;
  const runtimeTransactions = api.get(TenantTransaction);
  const posting = api.get(StandardPostings);
  const ledger = api.get(LedgerService);
  const close = api.get(PeriodClose);
  const principal = { tenantId: first.tenantId, actorId: first.id, actorType: 'user' as const };
  const data = await transactions.run(async (tx) => ({
    lot: await tx.selectFrom('strata.lots').select('id').where('scheme_id', '=', harbourViewId).orderBy('lot_number').executeTakeFirstOrThrow(),
    fund: await tx.selectFrom('strata.funds').select('id').where('scheme_id', '=', harbourViewId).where('type', '=', 'admin').executeTakeFirstOrThrow(),
  }), { tenantId: first.tenantId });
  const input = { schemeId: harbourViewId, fundId: data.fund.id, lotId: data.lot.id,
    type: 'levy' as const, date: '2026-11-01', amountCents: 12345 };
  const original = await requestContext.run({ principal }, () => posting.post(input));
  const url = `/api/v1/strata/lots/${data.lot.id}/ledger`;
  const headers = { authorization: `Bearer ${await sign(first)}` };
  expect((await api.inject({ method: 'GET', url })).statusCode).toBe(401);
  const response = await api.inject({ method: 'GET', url, headers });
  expect(response.statusCode).toBe(200);
  expect(await transactions.run((tx) => tx.selectFrom('platform.audit_events').select('id')
    .where('action', '=', 'strata.lot_ledger.read').where('entity_id', '=', data.lot.id).execute(),
  { tenantId: first.tenantId })).toHaveLength(1);
  expect((await requestContext.run({ principal }, () =>
    new InvariantsService(transactions).checkInv03AuditHashChain(first.tenantId))).passed).toBe(true);
  expect(response.json()).toMatchObject({ lotId: data.lot.id, closingBalance: { amountCents: 12345, currency: 'AUD' },
    lines: [{ type: 'levy', runningBalance: { amountCents: 12345 } }] });
  expect((await api.inject({ method: 'GET', url, headers: { authorization: `Bearer ${await sign(second)}` } })).statusCode).toBe(404);
  expect((await api.inject({ method: 'GET', url, headers: { authorization: `Bearer ${await sign(scoped)}` } })).statusCode).toBe(403);
  expect((await api.inject({ method: 'GET', url: `${url}?from=2026-12-01&to=2026-11-01`, headers })).statusCode).toBe(422);
  const owner = await provisionIdentity(first.tenantId, 'owner', harbourViewId);
  const ownerHeaders = { authorization: `Bearer ${await sign(owner)}` };
  expect((await api.inject({ method: 'GET', url, headers: ownerHeaders })).statusCode).toBe(403);
  await transactions.run(async (tx) => {
    await tx.updateTable('platform.role_assignments').set({ scope_type: 'lot', scope_id: data.lot.id })
      .where('membership_id', '=', owner.membershipId).execute();
  }, { tenantId: first.tenantId });
  expect((await api.inject({ method: 'GET', url, headers: ownerHeaders })).statusCode).toBe(200);
  const reversals = await Promise.allSettled([1, 2].map(() => requestContext.run({ principal }, () => ledger.reverse(original.id, '2026-12-01'))));
  expect(reversals.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  expect(reversals.find((result) => result.status === 'rejected')).toMatchObject({ reason: { code: 'ALREADY_REVERSED' } });
  expect((await api.inject({ method: 'GET', url, headers })).json().closingBalance.amountCents).toBe(0);

  await transactions.run(async (tx) => {
    const bank = await tx.selectFrom('strata.bank_accounts').select('id').where('scheme_id', '=', harbourViewId).executeTakeFirstOrThrow();
    await tx.insertInto('strata.reconciliations').values({ id: randomUUID(), tenant_id: first.tenantId,
      bank_account_id: bank.id, period: '2026-11-01', statement_balance_cents: 0, ledger_balance_cents: 0,
      unpresented_cents: 0, outstanding_deposits_cents: 0, status: 'locked', locked_by: first.id, locked_at: new Date() }).execute();
  }, { tenantId: first.tenantId });
  let unlock!: () => void; let signal!: () => void;
  const gate = new Promise<void>((resolve) => { unlock = resolve; });
  const ready = new Promise<void>((resolve) => { signal = resolve; });
  const closing = requestContext.run({ principal }, () => runtimeTransactions.run(async () => {
    const result = await close.close(harbourViewId, '2026-11-01');
    signal(); await gate; return result;
  }));
  await Promise.race([ready, closing]);
  const competing = requestContext.run({ principal }, () => posting.post(input));
  unlock();
  await expect(closing).resolves.toMatchObject({ status: 'closed' });
  await expect(competing).rejects.toMatchObject({ code: 'PERIOD_CLOSED' });
});
