/**
 * VX-041 acceptance: LOCATION_PROPERTY_MISMATCH, underWarranty (BR-FM-06), asset list filters with cursor pagination
 * (FT-FM-01, FT-FM-02).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';

let h: Harness;
let propA: string;
let propB: string;
let typeHvac: string;
let typePump: string;
const fm = (method: 'GET' | 'POST' | 'PATCH', url: string, body?: unknown, role = 'fm_manager') => h.call(method, url, { role, body });

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  const region = (await fm('POST', '/fm/regions', { name: 'Metro' })).json();
  const client = (await fm('POST', '/fm/clients', { name: 'Acme Care Group' })).json();
  propA = (await fm('POST', '/fm/properties', { name: 'Acme Care – Northside', code: 'ACME-N', regionId: region.id, clientId: client.id, flags: ['aged_care'], geo: { lat: -27.45, lng: 153.03 } })).json().id;
  propB = (await fm('POST', '/fm/properties', { name: 'Acme Kids – Southside', code: 'ACME-S', clientId: client.id, flags: ['child_safe'] })).json().id;
  typeHvac = (await fm('POST', '/fm/asset-types', { name: 'HVAC split system', category: 'HVAC', defaultUsefulLifeYears: 12, defaultReplacementCostCents: 450_000 })).json().id;
  typePump = (await fm('POST', '/fm/asset-types', { name: 'Pump', category: 'Hydraulics', defaultUsefulLifeYears: 15 })).json().id;
});
afterAll(async () => h?.close());

describe('properties & locations (WF-15)', () => {
  it('stores flags and geo', async () => {
    const p = (await fm('GET', `/fm/properties/${propA}`)).json();
    expect(p).toMatchObject({ code: 'ACME-N', flags: ['aged_care'], geo: { lat: -27.45, lng: 153.03 } });
    expect((await fm('POST', '/fm/properties', { name: 'dup', code: 'ACME-N' })).statusCode).toBe(409);
  });

  it('builds an ltree location tree and rejects a parent from another property (LOCATION_PROPERTY_MISMATCH)', async () => {
    const building = (await fm('POST', `/fm/properties/${propA}/locations`, { name: 'Main building', type: 'building' })).json();
    const floor = (await fm('POST', `/fm/properties/${propA}/locations`, { name: 'Level 1', type: 'floor', parentId: building.id })).json();
    const room = (await fm('POST', `/fm/properties/${propA}/locations`, { name: 'Plant room', type: 'room', parentId: floor.id })).json();
    expect(room.depth).toBe(3);
    expect(room.path.startsWith(`${floor.path}.`)).toBe(true);

    const res = await fm('POST', `/fm/properties/${propB}/locations`, { name: 'Wrong', type: 'room', parentId: floor.id });
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ code: 'LOCATION_PROPERTY_MISMATCH' });

    const asset = await fm('POST', '/fm/assets', { propertyId: propB, locationId: room.id, assetTypeId: typePump, code: 'P-X', name: 'Misplaced pump' });
    expect(asset.statusCode).toBe(422);
    expect(asset.json()).toMatchObject({ code: 'LOCATION_PROPERTY_MISMATCH' });

    const tree = (await fm('GET', `/fm/properties/${propA}/locations`)).json().data;
    expect(tree.map((l: { name: string }) => l.name)).toEqual(['Main building', 'Level 1', 'Plant room']);
  });
});

describe('assets (BR-FM-06, EV-091)', () => {
  it('reports underWarranty for a future expiry, applies type defaults and computes remaining life', async () => {
    const res = await fm('POST', '/fm/assets', { propertyId: propA, assetTypeId: typeHvac, code: 'HVAC-001', name: 'Split system L1', installDate: '2022-03-01', warrantyExpiry: '2030-03-01', condition: 2, criticality: 4 });
    expect(res.statusCode).toBe(201);
    const a = res.json();
    expect(a).toMatchObject({ underWarranty: true, usefulLifeYears: 12, replacementCost: { amountCents: 450_000, currency: 'AUD' }, status: 'active' });
    expect(a.remainingLifeYears).toBe(2022 + 12 - new Date().getFullYear());

    const expired = (await fm('POST', '/fm/assets', { propertyId: propA, assetTypeId: typePump, code: 'PUMP-001', name: 'Old pump', installDate: '2010-01-01', warrantyExpiry: '2012-01-01', condition: 4 })).json();
    expect(expired.underWarranty).toBe(false);
    const none = (await fm('POST', '/fm/assets', { propertyId: propA, assetTypeId: typePump, code: 'PUMP-002', name: 'Pump, no warranty' })).json();
    expect(none.underWarranty).toBe(false);
    expect((await fm('POST', '/fm/assets', { propertyId: propA, assetTypeId: typePump, code: 'PUMP-001', name: 'dup' })).statusCode).toBe(409);
    expect((await fm('POST', '/fm/assets', { propertyId: propA, assetTypeId: typePump, code: 'BAD', name: 'bad', installDate: '2020-01-01', warrantyExpiry: '2019-01-01' })).statusCode).toBe(422);
  });

  it('lists with filters by property, type, warranty and condition, paging by cursor with no duplicates', async () => {
    for (let i = 0; i < 23; i++) {
      await fm('POST', '/fm/assets', {
        propertyId: i % 2 ? propA : propB,
        assetTypeId: i % 3 ? typeHvac : typePump,
        code: `BULK-${String(i).padStart(3, '0')}`,
        name: `Bulk ${i}`,
        condition: (i % 5) + 1,
        warrantyExpiry: i % 4 === 0 ? '2031-01-01' : '2020-01-01',
      });
    }
    const all: string[] = [];
    let cursor: string | null = null;
    do {
      const page: { data: Array<{ code: string }>; nextCursor: string | null } = (await fm('GET', `/fm/assets?limit=7${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)).json();
      all.push(...page.data.map((a: { code: string }) => a.code));
      cursor = page.nextCursor;
    } while (cursor);
    expect(all).toHaveLength(26);
    expect(new Set(all).size).toBe(26);
    expect([...all].sort()).toEqual(all); // default sort: code

    const q = async (qs: string) => (await fm('GET', `/fm/assets?limit=100&${qs}`)).json().data as Array<{ propertyId: string; assetTypeId: string; condition: number; underWarranty: boolean }>;
    expect((await q(`propertyId=${propB}`)).every((a) => a.propertyId === propB)).toBe(true);
    expect((await q(`assetTypeId=${typePump}`)).every((a) => a.assetTypeId === typePump)).toBe(true);
    const active = await q('warranty=active');
    expect(active.length).toBe(7); // HVAC-001 + BULK 0,4,8,12,16,20
    expect(active.every((a) => a.underWarranty)).toBe(true);
    expect((await q('warranty=expired')).every((a) => !a.underWarranty)).toBe(true);
    expect((await q('condition[gte]=4')).every((a) => a.condition >= 4)).toBe(true);
    expect((await fm('GET', '/fm/assets?warranty=soon')).statusCode).toBe(400);
    expect((await fm('GET', '/fm/assets?colour=red')).statusCode).toBe(400);
  });

  it('records history; technicians capture assets (RBAC ✔ capture), fm_client may only read; other tenants get 404', async () => {
    const a = (await fm('POST', '/fm/assets', { propertyId: propA, assetTypeId: typeHvac, code: 'HIST-1', name: 'History' })).json();
    await fm('PATCH', `/fm/assets/${a.id}`, { condition: 3 });
    const hist = (await fm('GET', `/fm/assets/${a.id}/history`)).json();
    expect(hist.events.map((e: { action: string }) => e.action)).toEqual(['fm.asset.updated', 'fm.asset.created']);
    expect((await fm('POST', '/fm/assets', { propertyId: propA, assetTypeId: typeHvac, code: 'T-1', name: 't' }, 'technician')).statusCode).toBe(201);
    // An fm_client scoped to the asset's property (a tenant-wide fm_client reaches no client's records: SEC-15).
    const client = (await h.identity([{ role: 'fm_client', scopeType: 'property', scopeId: propA }])).token;
    expect((await h.call('GET', `/fm/assets/${a.id}`, { token: client })).statusCode).toBe(200);
    expect((await h.call('POST', '/fm/assets', { token: client, body: { propertyId: propA, assetTypeId: typeHvac, code: 'C-1', name: 'c' } })).statusCode).toBe(403);
    expect((await h.call('GET', `/fm/assets/${a.id}`, { role: 'fm_manager', tenant: 1 })).statusCode).toBe(404);
  });
});
