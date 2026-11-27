/**
 * BACKEND_AUDIT C6: lifecycle plan money carries the tenant's currency (it was shown as AUD whatever the tenant), and
 * GET /me tells the screens the active tenant's currency. A tenant in NZD sees NZD everywhere; the response contract
 * hook checks each response's shape against OPENAPI.yaml.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';

let h: Harness;

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  await h.db.query("UPDATE platform.tenants SET currency = 'NZD' WHERE id = $1", [h.tenants[0]]);
});
afterAll(async () => h?.close());

describe('C6: money is in the tenant currency', () => {
  it('lifecycle plans state the tenant currency in JSON (create, list, detail, publish, export) and the CSV', async () => {
    const created = await h.call('POST', '/fm/asset-plans', { role: 'fm_manager', body: { name: 'NZ 10-year plan', startYear: 2027 } });
    expect(created.statusCode).toBe(201);
    const plan = created.json();
    expect(plan.currency).toBe('NZD');

    const list = (await h.call('GET', '/fm/asset-plans', { role: 'fm_manager' })).json();
    expect(list.items.map((p: { currency: string }) => p.currency)).toEqual(['NZD']);
    expect((await h.call('GET', `/fm/asset-plans/${plan.id}`, { role: 'fm_manager' })).json().currency).toBe('NZD');
    expect((await h.call('GET', `/fm/asset-plans/${plan.id}/export?format=json`, { role: 'fm_manager' })).json().currency).toBe('NZD');

    const csv = await h.call('GET', `/fm/asset-plans/${plan.id}/export`, { role: 'fm_manager' });
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.body.split('\n')[0]).toBe('year,asset_id,asset_code,asset_name,action,cost_cents,priority,currency');

    expect((await h.call('POST', `/fm/asset-plans/${plan.id}/publish`, { role: 'fm_manager' })).json().currency).toBe('NZD');
  });

  it('CSV rows end with the tenant currency', async () => {
    const property = (await h.call('POST', '/fm/properties', { role: 'tenant_admin', body: { name: 'NZ Site' } })).json().id;
    const type = (await h.call('POST', '/fm/asset-types', { role: 'fm_manager', body: { name: 'Boiler', category: 'HVAC', defaultUsefulLifeYears: 10, defaultReplacementCostCents: 500_000 } })).json().id;
    const asset = await h.call('POST', '/fm/assets', { role: 'fm_manager', body: { propertyId: property, assetTypeId: type, code: 'NZ-B1', name: 'Boiler', installDate: '2010-01-01' } });
    expect(asset.statusCode).toBe(201);
    const plan = (await h.call('POST', '/fm/asset-plans', { role: 'fm_manager', body: { name: 'NZ site plan', startYear: 2027, propertyId: property } })).json();
    expect(plan.lines.length).toBeGreaterThan(0);
    const rows = (await h.call('GET', `/fm/asset-plans/${plan.id}/export`, { role: 'fm_manager' })).body.split('\n').slice(1);
    expect(rows.length).toBe(plan.lines.length);
    for (const row of rows) expect(row.endsWith(',NZD')).toBe(true);
  });

  it('GET /me gives the active tenant currency, and each tenant its own in the switch list', async () => {
    const me = (await h.call('GET', '/me', { role: 'tenant_admin' })).json();
    expect(me.tenant.currency).toBe('NZD');
    expect(me.tenants.find((x: { id: string }) => x.id === h.tenants[0]).currency).toBe('NZD');
    // the other tenant keeps the default
    expect((await h.call('GET', '/me', { role: 'tenant_admin', tenant: 1 })).json().tenant.currency).toBe('AUD');
  });
});
