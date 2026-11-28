/**
 * BRD SF-07 (docs/17-brd): FM write paths stay within the caller's property reach (tenant / region / property /
 * client scope), like the FM read paths (BACKEND_AUDIT.md S3).
 *  - POST /fm/maintenance-plans: the property must be in fm.maintenanceplan.manage reach (404), and an asset or
 *    location target must be on that property (422 /targetId);
 *  - POST /fm/maintenance-plans/{id}/generate: the plan must be in reach (404) before anything is generated;
 *  - POST /fm/asset-plans: a property plan needs the property in fm.assetplan.manage reach (404); a tenant-wide plan
 *    (no propertyId) needs tenant scope (403);
 *  - GET and PATCH /fm/locations/{id}: the location's property must be in fm.property.manage reach (404).
 * Tenant-wide FM managers keep full access; tenant isolation A → B and B → A.
 * The property-B cases failed on the earlier code, which loaded these records by id only.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
type Method = 'GET' | 'POST' | 'PATCH';
const fm = (method: Method, url: string, body?: unknown, tenant = 0) => h.call(method, url, { role: 'fm_manager', body, tenant });
const as = (token: string, method: Method, url: string, body?: unknown) => h.call(method, url, { token, body });
const count = async (sqlText: string, params: unknown[]) => Number((await asTenant(h.db, h.tenants[0]!, sqlText, params)).rows[0].n);

let propA: string;
let propB: string;
let assetA: string;
let assetB: string;
let locA: string;
let locB: string;
let planB: string;
let mgrA: string; // fm_manager scoped to property A

const plan = (propertyId: string, targetId: string, targetType = 'asset') => ({ name: 'Scope PPM', targetType, targetId, propertyId, rrule: 'FREQ=MONTHLY', startDate: '2026-01-05' });

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  propA = (await fm('POST', '/fm/properties', { name: 'Write scope A' })).json().id;
  propB = (await fm('POST', '/fm/properties', { name: 'Write scope B' })).json().id;
  const typeId = (await fm('POST', '/fm/asset-types', { name: 'Scope pump', category: 'Hydraulics', defaultUsefulLifeYears: 15 })).json().id;
  const asset = async (propertyId: string, code: string) => {
    const r = await fm('POST', '/fm/assets', { propertyId, assetTypeId: typeId, code, name: `Pump ${code}` });
    expect(r.statusCode, r.body).toBe(201);
    return r.json().id as string;
  };
  [assetA, assetB] = [await asset(propA, 'WS-A'), await asset(propB, 'WS-B')];
  locA = (await fm('POST', `/fm/properties/${propA}/locations`, { name: 'Plant A', type: 'room' })).json().id;
  locB = (await fm('POST', `/fm/properties/${propB}/locations`, { name: 'Plant B', type: 'room' })).json().id;
  const p = await fm('POST', '/fm/maintenance-plans', plan(propB, assetB));
  expect(p.statusCode, p.body).toBe(201);
  planB = p.json().id;
  mgrA = (await h.identity([{ role: 'fm_manager', scopeType: 'property', scopeId: propA }])).token;
});
afterAll(async () => h?.close());

describe('SF-07 PPM plans', () => {
  it('a property-A manager cannot create a plan on property B', async () => {
    const before = await count('SELECT count(*)::int AS n FROM fm.maintenance_plans WHERE property_id = $1', [propB]);
    expect((await as(mgrA, 'POST', '/fm/maintenance-plans', plan(propB, assetB))).statusCode).toBe(404);
    expect(await count('SELECT count(*)::int AS n FROM fm.maintenance_plans WHERE property_id = $1', [propB])).toBe(before);
  });

  it("the target asset or location must be on the plan's property", async () => {
    for (const body of [plan(propA, assetB), plan(propA, locB, 'location')]) {
      const r = await as(mgrA, 'POST', '/fm/maintenance-plans', body);
      expect(r.statusCode, r.body).toBe(422);
      expect(r.json().errors[0]).toMatchObject({ path: '/targetId' });
    }
    expect((await as(mgrA, 'POST', '/fm/maintenance-plans', plan(propA, assetA))).statusCode).toBe(201);
    expect((await as(mgrA, 'POST', '/fm/maintenance-plans', plan(propA, locA, 'location'))).statusCode).toBe(201);
  });

  it("a property-A manager cannot generate property B's plan", async () => {
    const before = await count('SELECT count(*)::int AS n FROM fm.maintenance_schedules WHERE plan_id = $1', [planB]);
    expect((await as(mgrA, 'POST', `/fm/maintenance-plans/${planB}/generate`)).statusCode).toBe(404);
    expect(await count('SELECT count(*)::int AS n FROM fm.maintenance_schedules WHERE plan_id = $1', [planB])).toBe(before);
    expect((await fm('POST', `/fm/maintenance-plans/${planB}/generate`)).statusCode).toBe(201); // tenant-wide manager
  });
});

describe('SF-07 lifecycle plans', () => {
  it('a property-A manager plans property A only; a tenant-wide plan needs tenant scope', async () => {
    const before = await count('SELECT count(*)::int AS n FROM fm.asset_plans', []);
    expect((await as(mgrA, 'POST', '/fm/asset-plans', { name: 'B capex', startYear: 2027, propertyId: propB })).statusCode).toBe(404);
    expect((await as(mgrA, 'POST', '/fm/asset-plans', { name: 'Everything', startYear: 2027 })).statusCode).toBe(403);
    expect(await count('SELECT count(*)::int AS n FROM fm.asset_plans', [])).toBe(before);
    const ok = await as(mgrA, 'POST', '/fm/asset-plans', { name: 'A capex', startYear: 2027, propertyId: propA });
    expect(ok.statusCode, ok.body).toBe(201);
    expect((await fm('POST', '/fm/asset-plans', { name: 'Tenant capex', startYear: 2027 })).statusCode).toBe(201);
  });
});

describe('SF-07 locations', () => {
  it("a property-A manager cannot read or rename property B's location", async () => {
    expect((await as(mgrA, 'GET', `/fm/locations/${locB}`)).statusCode).toBe(404);
    expect((await as(mgrA, 'PATCH', `/fm/locations/${locB}`, { name: 'Hijacked' })).statusCode).toBe(404);
    expect((await fm('GET', `/fm/locations/${locB}`)).json().name).toBe('Plant B');
    expect((await as(mgrA, 'GET', `/fm/locations/${locA}`)).statusCode).toBe(200);
    expect((await as(mgrA, 'PATCH', `/fm/locations/${locA}`, { name: 'Plant A1' })).json().name).toBe('Plant A1');
  });

  it('tenants never reach each other', async () => {
    const otherProp = (await fm('POST', '/fm/properties', { name: 'Other tenant' }, 1)).json().id;
    const otherLoc = (await fm('POST', `/fm/properties/${otherProp}/locations`, { name: 'Other room', type: 'room' }, 1)).json().id;
    expect((await fm('GET', `/fm/locations/${otherLoc}`)).statusCode).toBe(404); // A → B
    expect((await fm('GET', `/fm/locations/${locA}`, undefined, 1)).statusCode).toBe(404); // B → A
    expect((await fm('POST', `/fm/maintenance-plans/${planB}/generate`, undefined, 1)).statusCode).toBe(404);
  });
});
