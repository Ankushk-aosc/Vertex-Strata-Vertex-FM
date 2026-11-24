import { randomUUID } from 'node:crypto';
import { type CanActivate, type ExecutionContext, Injectable, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyRequest } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createApp } from '../../src/bootstrap';
import { ConfigModule } from '../../src/core/config.module';
import { CoreModule } from '../../src/core/core.module';
import { DB, TenantTransaction } from '../../src/core/database';
import type { Db, Principal } from '../../src/core/request-context';
import { seedStrataDemo } from '../../src/strata/demo-seed';
import { STRATA_CHANGES } from '../../src/strata/strata-changes';
import {
  type LotCrn, type SchemePermissions, SCHEME_PERMISSIONS, SCHEME_TRUST_ACCOUNTS, STRATA_LOT_CRN, SchemesApiModule,
} from '../../src/strata/schemes-api.module';

const tenantId = randomUUID();
const otherTenantId = randomUUID();
const allowedActor = randomUUID();
const deniedActor = randomUUID();
const demoActors = new Map<string, { tenantId: string; readableSchemes: 'all' | string[] }>();
const demoTenantIds = new Set<string>();
const account = {
  bank: 'Synthetic bank',
  bsb: '000-000',
  encryptedAccountNumber: Buffer.from('synthetic ciphertext fixture'),
  last4: '1234',
};

@Injectable()
class TestAuthentication implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const actorId = request.headers['x-test-actor'];
    if (actorId === allowedActor || actorId === deniedActor) {
      request.principal = { tenantId, actorId, actorType: 'user' };
    }
    if (typeof actorId === 'string') {
      const demo = demoActors.get(actorId);
      if (demo) request.principal = { tenantId: demo.tenantId, actorId, actorType: 'user' };
    }
    return true;
  }
}

@Module({
  providers: [
    { provide: SCHEME_PERMISSIONS, useValue: {
      can: async (actor: Principal) => actor.actorId === allowedActor || demoActors.get(actor.actorId)?.readableSchemes === 'all',
      readableSchemes: async (actor: Principal) => actor.actorId === allowedActor
        ? 'all' : (demoActors.get(actor.actorId)?.readableSchemes ?? null),
    } satisfies SchemePermissions },
    { provide: SCHEME_TRUST_ACCOUNTS, useValue: { resolve: async () => account } },
    { provide: STRATA_LOT_CRN, useValue: {
      profileId: 'synthetic-test-v1',
      uniquenessScope: 'tenant',
      generate: ({ schemeId, lotNumber }: Parameters<LotCrn['generate']>[0]) => {
        if (lotNumber.startsWith('collision-')) return `${schemeId}:collision`;
        if (lotNumber === 'leading-zero') return '0000123';
        return `${schemeId}:${lotNumber}`;
      },
    } satisfies LotCrn },
    { provide: STRATA_CHANGES, useValue: { record: async () => undefined } },
  ],
  exports: [SCHEME_PERMISSIONS, SCHEME_TRUST_ACCOUNTS, STRATA_LOT_CRN, STRATA_CHANGES],
})
class TestSchemeDependencies {}

@Module({
  imports: [ConfigModule, CoreModule, SchemesApiModule.register([TestSchemeDependencies])],
  providers: [{ provide: APP_GUARD, useClass: TestAuthentication }],
})
class TestApp {}

let app: NestFastifyApplication;

beforeAll(async () => {
  app = await createApp({ module: TestApp });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  await app.get<Db>(DB).insertInto('platform.tenants').values([tenantId, otherTenantId].map((id) => ({
    id, name: 'Synthetic scheme API tenant', slug: `t-${id}`, products: ['strata'],
  }))).execute();
});

afterAll(async () => {
  if (!app) return;
  try {
    for (const id of [tenantId, otherTenantId, ...demoTenantIds]) {
      await app.get(TenantTransaction).run(async (tx) => {
        for (const table of ['ownerships', 'occupancies', 'lots', 'buildings', 'portal_sites', 'bank_accounts', 'gl_accounts', 'funds', 'schemes']) {
          await tx.deleteFrom(`strata.${table}`).where('tenant_id', '=', id).execute();
        }
        await tx.deleteFrom('platform.contacts').where('tenant_id', '=', id).execute();
        await tx.deleteFrom('platform.tenants').where('id', '=', id).execute();
      }, { tenantId: id });
    }
  } finally {
    await app.close();
  }
});

it('requires a permitted actor, validates input, creates a scheme and rejects a duplicate', async () => {
  const payload = {
    name: 'Harbour View',
    registrationNo: 'CTS-12345',
    jurisdiction: 'AU-QLD',
    address: { suburb: 'Brisbane' },
    levyFrequency: 'quarterly',
    firstDueDate: '2027-01-01',
    fyStartMonth: 4,
    gstRegistered: true,
  };
  const route = { method: 'POST' as const, url: '/api/v1/strata/schemes' };
  const headers = { 'x-test-actor': allowedActor };
  expect((await app.inject({ ...route, payload })).statusCode).toBe(401);
  expect((await app.inject({ ...route, payload, headers: { 'x-test-actor': deniedActor } })).statusCode).toBe(403);
  expect((await app.inject({ ...route, payload: { ...payload, firstDueDate: '2027-02-30' }, headers })).statusCode).toBe(422);
  expect((await app.inject({ ...route, payload: { ...payload, trustAccount: account }, headers })).statusCode).toBe(422);

  const created = await app.inject({ ...route, payload, headers });
  expect(created.statusCode).toBe(201);
  const scheme = created.json();
  expect(scheme).toEqual({ ...payload, id: expect.any(String), status: 'active', lotCount: 0, totalEntitlement: 0 });
  await app.get(TenantTransaction).run(async (tx) => {
    const saved = await tx.selectFrom('strata.schemes').select(['fy_start_month', 'gst_registered'])
      .where('id', '=', scheme.id).executeTakeFirstOrThrow();
    expect(saved).toEqual({ fy_start_month: 4, gst_registered: true });
  }, { tenantId });

  const duplicate = await app.inject({ ...route, payload, headers });
  expect(duplicate.statusCode).toBe(409);
  expect(duplicate.json().code).toBe('DUPLICATE_REGISTRATION_NO');
});

async function insertScheme(owner: string): Promise<string> {
  const id = randomUUID();
  await app.get(TenantTransaction).run(async (tx) => {
    await tx.insertInto('strata.schemes').values({
      id, tenant_id: owner, name: 'Synthetic scheme', registration_no: id, jurisdiction: 'AU-QLD', address: {},
    }).execute();
  }, { tenantId: owner });
  return id;
}

it('creates and lists buildings and lots within a scheme and enforces access and relationship rules', async () => {
  const scheme = await insertScheme(tenantId);
  const second = await insertScheme(tenantId);
  const external = await insertScheme(otherTenantId);
  const schemeUrl = (id: string) => `/api/v1/strata/schemes/${id}`;
  const headers = { 'x-test-actor': allowedActor };
  const buildingUrl = `${schemeUrl(scheme)}/buildings`;
  const lotUrl = `${schemeUrl(scheme)}/lots`;
  const denied = await app.inject({ method: 'GET', url: lotUrl, headers: { 'x-test-actor': deniedActor } });
  expect(denied.statusCode).toBe(403);
  for (const resource of ['buildings', 'lots']) {
    const hidden = await app.inject({ method: 'GET', url: `${schemeUrl(external)}/${resource}`, headers });
    expect(hidden.statusCode).toBe(404);
  }

  const building = await app.inject({ method: 'POST', url: buildingUrl, headers, payload: { name: 'Block A' } });
  expect(building.statusCode).toBe(201);
  const buildingId = building.json().id;
  const buildings = await app.inject({ method: 'GET', url: buildingUrl, headers });
  expect(buildings.statusCode).toBe(200);
  expect(buildings.json().data).toEqual([{ id: buildingId, name: 'Block A', address: null }]);

  const lot = { lotNumber: '1', entitlement: 2, buildingId };
  const invalid = await app.inject({ method: 'POST', url: lotUrl, headers, payload: { ...lot, entitlement: 0 } });
  expect(invalid.statusCode).toBe(422);
  const wrongBuilding = await app.inject({ method: 'POST', url: `${schemeUrl(second)}/lots`, headers, payload: lot });
  expect(wrongBuilding.statusCode).toBe(422);
  expect(wrongBuilding.json().errors[0].code).toBe('BUILDING_SCHEME_MISMATCH');

  for (const lotNumber of ['1', '2']) {
    const response = await app.inject({ method: 'POST', url: lotUrl, headers, payload: { ...lot, lotNumber } });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ lotNumber, buildingId, crn: `${scheme}:${lotNumber}`, lotType: 'residential' });
  }
  const duplicate = await app.inject({ method: 'POST', url: lotUrl, headers, payload: lot });
  expect(duplicate.statusCode).toBe(409);
  expect(duplicate.json().code).toBe('DUPLICATE_LOT_NUMBER');

  const collisionResults = await Promise.all(['collision-a', 'collision-b'].map((lotNumber) =>
    app.inject({ method: 'POST', url: lotUrl, headers, payload: { ...lot, lotNumber } }),
  ));
  expect(collisionResults.map((response) => response.statusCode).sort()).toEqual([201, 409]);
  expect(collisionResults.find((response) => response.statusCode === 409)?.json().code).toBe('DUPLICATE_CRN');

  const leadingZero = await app.inject({
    method: 'POST', url: lotUrl, headers, payload: { ...lot, lotNumber: 'leading-zero' },
  });
  expect(leadingZero.statusCode).toBe(201);
  const savedLeadingZero = await app.get(TenantTransaction).run((tx) => tx.selectFrom('strata.lots')
    .select(['crn', 'crn_profile as profile', 'crn_uniqueness_scope as scope'])
    .where('id', '=', leadingZero.json().id).executeTakeFirstOrThrow(), { tenantId });
  expect(savedLeadingZero).toEqual({ crn: '0000123', profile: 'synthetic-test-v1', scope: 'tenant' });
  await expect(app.get(TenantTransaction).run((tx) => tx.updateTable('strata.lots')
    .set({ crn: '0000999' }).where('id', '=', leadingZero.json().id).execute(), { tenantId }))
    .rejects.toThrow(/CRN_IMMUTABLE/);

  const first = await app.inject({ method: 'GET', url: `${lotUrl}?limit=1`, headers });
  expect(first.statusCode).toBe(200);
  expect(first.json().data.map((row: { lotNumber: string }) => row.lotNumber)).toEqual(['1']);
  expect(first.json().data[0]).not.toHaveProperty('unitLabel');
  const cursor = first.json().nextCursor;
  expect(cursor).toEqual(expect.any(String));
  const next = await app.inject({ method: 'GET', url: `${lotUrl}?limit=1&cursor=${cursor}`, headers });
  expect(next.statusCode).toBe(200);
  expect(next.json().data.map((row: { lotNumber: string }) => row.lotNumber)).toEqual(['2']);
  const reused = await app.inject({ method: 'GET', url: `${schemeUrl(second)}/lots?limit=1&cursor=${cursor}`, headers });
  expect(reused.statusCode).toBe(400);
  expect(reused.json().code).toBe('INVALID_CURSOR');
});

it('creates, lists and updates contacts, then links only local contacts to a lot', async () => {
  const headers = { 'x-test-actor': allowedActor };
  const contactsUrl = '/api/v1/contacts';
  const denied = await app.inject({ method: 'GET', url: contactsUrl, headers: { 'x-test-actor': deniedActor } });
  expect(denied.statusCode).toBe(403);
  const invalidContact = await app.inject({ method: 'POST', url: contactsUrl, headers, payload: { kind: 'company' } });
  expect(invalidContact.statusCode).toBe(422);
  const created = await app.inject({
    method: 'POST', url: contactsUrl, headers, payload: { kind: 'person', lastName: 'Example', email: 'resident@example.test' },
  });
  expect(created.statusCode).toBe(201);
  expect(created.headers.etag).toBe('"1"');
  const contactId = created.json().id;
  const contactUrl = `${contactsUrl}/${contactId}`;
  const updated = await app.inject({
    method: 'PATCH', url: contactUrl, headers: { ...headers, 'if-match': '"1"' }, payload: { phone: '0400000000' },
  });
  expect(updated.statusCode).toBe(200);
  expect(updated.headers.etag).toBe('"2"');
  expect(updated.json()).toMatchObject({ lastName: 'Example', version: 2, phone: '0400000000' });
  const stale = await app.inject({
    method: 'PATCH', url: contactUrl, headers: { ...headers, 'if-match': '"1"' }, payload: { phone: null },
  });
  expect(stale.statusCode).toBe(409);
  expect(stale.json().code).toBe('VERSION_CONFLICT');
  const removedName = await app.inject({
    method: 'PATCH', url: contactUrl, headers: { ...headers, 'if-match': '"2"' }, payload: { lastName: null },
  });
  expect(removedName.statusCode).toBe(422);
  expect((await app.inject({ method: 'GET', url: contactUrl, headers })).headers.etag).toBe('"2"');

  const otherContactId = randomUUID();
  await app.get(TenantTransaction).run(async (tx) => {
    await tx.insertInto('platform.contacts').values({
      id: otherContactId, tenant_id: otherTenantId, kind: 'company', company_name: 'External',
    }).execute();
  }, { tenantId: otherTenantId });
  expect((await app.inject({ method: 'GET', url: `${contactsUrl}/${otherContactId}`, headers })).statusCode).toBe(404);
  const contacts = await app.inject({ method: 'GET', url: contactsUrl, headers });
  expect(contacts.json().data.map((row: { id: string }) => row.id)).toEqual([contactId]);

  const scheme = await insertScheme(tenantId);
  const lot = await app.inject({
    method: 'POST', url: `/api/v1/strata/schemes/${scheme}/lots`, headers, payload: { lotNumber: '1', entitlement: 2 },
  });
  expect(lot.statusCode).toBe(201);
  const lotId = lot.json().id;
  const occupanciesUrl = `/api/v1/strata/lots/${lotId}/occupancies`;
  const payload = { contactId, validFrom: '2027-01-01' };
  const foreign = await app.inject({
    method: 'POST', url: occupanciesUrl, headers, payload: { ...payload, contactId: otherContactId },
  });
  expect(foreign.statusCode).toBe(404);
  const backwards = await app.inject({
    method: 'POST', url: occupanciesUrl, headers, payload: { ...payload, validTo: '2026-12-31' },
  });
  expect(backwards.statusCode).toBe(422);

  const occupancy = await app.inject({ method: 'POST', url: occupanciesUrl, headers, payload });
  expect(occupancy.statusCode).toBe(201);
  expect(occupancy.json()).toEqual({ ...payload, lotId, id: expect.any(String), validTo: null });
  const occupancies = await app.inject({ method: 'GET', url: occupanciesUrl, headers });
  expect(occupancies.statusCode).toBe(200);
  expect(occupancies.json().data).toEqual([occupancy.json()]);

  const directInsert = (tenant: string, contact: string, validTo?: string) =>
    app.get(TenantTransaction).run(async (tx) => {
      await tx.insertInto('strata.occupancies').values({
        id: randomUUID(), tenant_id: tenant, lot_id: lotId, contact_id: contact,
        valid_from: payload.validFrom, valid_to: validTo,
      }).execute();
    }, { tenantId: tenant });
  await expect(directInsert(tenantId, otherContactId)).rejects.toMatchObject({ constraint: 'occupancies_tenant_contact_fk' });
  await expect(directInsert(otherTenantId, otherContactId)).rejects.toMatchObject({ constraint: 'occupancies_tenant_lot_fk' });
  await expect(directInsert(tenantId, contactId, '2026-12-31')).rejects.toMatchObject({ constraint: 'occupancies_valid_dates_check' });
});

it('transfers ownership without losing history and shows the owner as of the report date', async () => {
  const headers = { 'x-test-actor': allowedActor };
  const schemeId = await insertScheme(tenantId);
  const otherScheme = await insertScheme(otherTenantId);
  const firstId = randomUUID();
  const newId = randomUUID();
  const otherContactId = randomUUID();
  for (const [id, tenant, companyName] of [
    [firstId, tenantId, 'Previous owner'],
    [newId, tenantId, 'New owner'],
    [otherContactId, otherTenantId, 'External owner'],
  ] as const) {
    await app.get(TenantTransaction).run(async (tx) => {
      await tx.insertInto('platform.contacts').values({
        id, tenant_id: tenant, kind: 'company', company_name: companyName, postal_address: { suburb: 'Brisbane' },
      }).execute();
    }, { tenantId: tenant });
  }
  const lot = await app.inject({
    method: 'POST', url: `/api/v1/strata/schemes/${schemeId}/lots`, headers, payload: { lotNumber: '1', entitlement: 2 },
  });
  expect(lot.statusCode).toBe(201);
  const lotId = lot.json().id;
  const url = `/api/v1/strata/lots/${lotId}/ownerships`;
  const transfer = (contactId: string, validFrom: string, extra = {}) =>
    app.inject({ method: 'POST', url, headers, payload: { contactId, validFrom, ...extra } });
  const oldOwner = await transfer(firstId, '2027-01-01');
  expect(oldOwner.statusCode).toBe(201);
  const excessive = await transfer(newId, '2027-01-02', { endCurrentOwnership: false, sharePct: 0.01 });
  expect(excessive.statusCode).toBe(409);
  expect(excessive.json().code).toBe('OWNERSHIP_SHARE_EXCEEDED');
  expect((await transfer(otherContactId, '2027-02-01')).statusCode).toBe(404);
  const newOwner = await transfer(newId, '2027-02-01');
  expect(newOwner.statusCode).toBe(201);
  const repeated = await transfer(firstId, '2027-02-01');
  expect(repeated.statusCode).toBe(409);
  expect(repeated.json().code).toBe('OWNERSHIP_ALREADY_STARTS_ON_DATE');
  const history = await app.inject({ method: 'GET', url, headers });
  expect(history.statusCode).toBe(200);
  expect(history.json().data).toEqual([
    newOwner.json(),
    { ...oldOwner.json(), validTo: '2027-01-31' },
  ]);
  const dated = await app.inject({ method: 'GET', url: `${url}?asAt=2027-02-01`, headers });
  expect(dated.json().data).toEqual([newOwner.json()]);

  const report = (scheme: string, asAt: string) => app.inject({
    method: 'GET', url: `/api/v1/strata/reports/strata-roll?schemeId=${scheme}&asAt=${asAt}`, headers,
  });
  for (const [asAt, contactId, name] of [
    ['2027-01-31', firstId, 'Previous owner'],
    ['2027-02-01', newId, 'New owner'],
  ] as const) {
    const snapshot = await report(schemeId, asAt);
    expect(snapshot.statusCode).toBe(200);
    expect(snapshot.json()).toMatchObject({ schemeId, asAt, data: [{
      lotId, lotNumber: '1', entitlement: 2, owners: [{ contactId, name, sharePct: 100, addressForService: { suburb: 'Brisbane' } }],
    }] });
  }
  expect((await report(otherScheme, '2027-02-01')).statusCode).toBe(404);

  const earlier = await transfer(firstId, '2027-01-15');
  expect(earlier.statusCode).toBe(201);
  expect(earlier.json().validTo).toBe('2027-01-31');
  expect((await report(schemeId, '2027-02-01')).json().data[0].owners[0].contactId).toBe(newId);

  const ended = await app.inject({
    method: 'POST', url: `/api/v1/strata/ownerships/${newOwner.json().id}/end`, headers, payload: { validTo: '2027-02-28' },
  });
  expect(ended.statusCode).toBe(200);
  expect(ended.json().validTo).toBe('2027-02-28');
  expect((await report(schemeId, '2027-03-01')).json().data[0].owners).toEqual([]);

  const concurrent = await Promise.all([transfer(firstId, '2027-03-01'), transfer(newId, '2027-03-01')]);
  expect(concurrent.map((response) => response.statusCode).sort()).toEqual([201, 409]);
  const finalOwners = (await report(schemeId, '2027-03-01')).json().data[0].owners;
  expect(finalOwners).toHaveLength(1);
  expect(finalOwners[0].contactId).toBe(concurrent.find((response) => response.statusCode === 201)?.json().contactId);
});

it('seeds both demo tenants repeatedly and runs the full scheme-to-transfer workflow', async () => {
  const namespace = randomUUID();
  const db = app.get<Db>(DB);
  const fixtures = await seedStrataDemo(db, namespace);
  for (const tenant of fixtures) demoTenantIds.add(tenant.id);
  expect(await seedStrataDemo(db, namespace)).toEqual(fixtures);
  const [northshore, riverbend] = fixtures;
  if (!northshore || !riverbend) throw new Error('Expected both Strata demo tenants');
  const harbour = northshore.schemes.find((scheme) => scheme.name === 'Harbour View');
  if (!harbour) throw new Error('Expected Harbour View in the first tenant');

  function demoHeaders(owner: string, readableSchemes: 'all' | string[]) {
    const actor = randomUUID();
    demoActors.set(actor, { tenantId: owner, readableSchemes });
    return { 'x-test-actor': actor };
  }
  const headers = demoHeaders(northshore.id, 'all');
  const riverbendHeaders = demoHeaders(riverbend.id, 'all');
  const scopedHeaders = demoHeaders(northshore.id, [harbour.id]);
  const root = '/api/v1';
  const schemesUrl = `${root}/strata/schemes`;
  const northshorePage = await app.inject({ method: 'GET', url: `${schemesUrl}?status=active&include=total`, headers });
  expect(northshorePage.statusCode).toBe(200);
  expect(northshorePage.json()).toMatchObject({ total: 2, data: [
    { name: 'Garden Terrace', lotCount: 6 },
    { name: 'Harbour View', lotCount: 12, id: harbour.id },
  ] });
  const riverbendPage = await app.inject({ method: 'GET', url: `${schemesUrl}?q=Harbour`, headers: riverbendHeaders });
  expect(riverbendPage.statusCode).toBe(200);
  expect(riverbendPage.json().data).toHaveLength(1);
  expect(riverbendPage.json().data[0]).toMatchObject({ name: 'Harbour View', lotCount: 2 });
  expect(riverbendPage.json().data[0].id).not.toBe(harbour.id);

  const scope = await app.inject({ method: 'GET', url: `${schemesUrl}?include=total`, headers: scopedHeaders });
  expect(scope.json()).toMatchObject({ total: 1, data: [{ id: harbour.id }] });
  const hidden = await app.inject({ method: 'GET', url: `${schemesUrl}?q=77881`, headers: scopedHeaders });
  expect(hidden.statusCode).toBe(200);
  expect(hidden.json().data).toEqual([]);
  const first = await app.inject({ method: 'GET', url: `${schemesUrl}?limit=1`, headers });
  const { nextCursor } = first.json();
  expect(nextCursor).toEqual(expect.any(String));
  const next = await app.inject({ method: 'GET', url: `${schemesUrl}?limit=1&cursor=${nextCursor}`, headers });
  expect(next.json().data).toMatchObject([{ id: harbour.id }]);
  const wrongScope = await app.inject({ method: 'GET', url: `${schemesUrl}?cursor=${nextCursor}`, headers: scopedHeaders });
  expect(wrongScope.statusCode).toBe(400);

  async function create(url: string, payload: Record<string, unknown>) {
    const response = await app.inject({ method: 'POST', url, payload, headers });
    expect(response.statusCode).toBe(201);
    return response.json();
  }

  const scheme = await create(schemesUrl, {
    name: 'Workflow Scheme', registrationNo: 'CTS 90000', jurisdiction: 'AU-QLD',
    address: {}, levyFrequency: 'quarterly', firstDueDate: '2027-01-01',
  });
  const building = await create(`${schemesUrl}/${scheme.id}/buildings`, { name: 'Block A' });
  const lot = await create(`${schemesUrl}/${scheme.id}/lots`, { lotNumber: '1', buildingId: building.id, entitlement: 10 });
  const previous = await create(`${root}/contacts`, { kind: 'person', lastName: 'Previous' });
  const replacement = await create(`${root}/contacts`, { kind: 'person', lastName: 'Replacement' });
  const lotUrl = `${root}/strata/lots/${lot.id}`;
  const occupancy = await create(`${lotUrl}/occupancies`, { contactId: previous.id, validFrom: '2027-01-01' });
  expect(occupancy).toMatchObject({ lotId: lot.id, contactId: previous.id });
  await create(`${lotUrl}/ownerships`, { contactId: previous.id, validFrom: '2027-01-01' });
  await create(`${lotUrl}/ownerships`, { contactId: replacement.id, validFrom: '2027-02-01' });

  const report = await app.inject({
    method: 'GET', url: `${root}/strata/reports/strata-roll?schemeId=${scheme.id}&asAt=2027-02-01`, headers,
  });
  expect(report.statusCode).toBe(200);
  expect(report.json().data).toMatchObject([{ lotId: lot.id, owners: [{ contactId: replacement.id }] }]);
});
