/**
 * FIX-08 (AUD-01 F-D5): 10-year lifecycle (CAPEX) plans.
 *  - Disposed and inactive assets were planned for replacement (only deleted_at was filtered).
 *  - Missing inputs were replaced silently (install year = start year - 5, replacement cost $1,000, useful life 15
 *    years, condition and criticality 3), so a plan could show invented figures with nothing marking them. The defaults
 *    stay (D-11, default used, not signed off) but each line now names the inputs that were assumed.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';

let h: Harness;
let propertyId: string;
const assets: Record<string, string> = {};
const fm = (method: 'GET' | 'POST' | 'PATCH', url: string, body?: unknown) => h.call(method, url, { role: 'fm_manager', body });

beforeAll(async () => {
  h = await startHarness({ tenants: 1 });
  propertyId = (await fm('POST', '/fm/properties', { name: 'F08 Tower', code: 'F08' })).json().id;
  const type = (await fm('POST', '/fm/asset-types', { name: 'F08 Lift', category: 'Vertical transport', defaultUsefulLifeYears: 20 })).json().id;
  const mk = async (code: string, extra: Record<string, unknown>) => {
    const r = await fm('POST', '/fm/assets', { propertyId, assetTypeId: type, code, name: `Asset ${code}`, ...extra });
    expect(r.statusCode, r.body).toBe(201);
    assets[code] = r.json().id;
  };
  await mk('F08-FULL', { installDate: '2010-03-01', replacementCost: { amountCents: 25_000_000, currency: 'AUD' }, usefulLifeYears: 20, condition: 2, criticality: 4 });
  // Only a useful life is recorded (8 years), so with the assumed install year its replacement falls in the plan.
  await mk('F08-SPARSE', { usefulLifeYears: 8 });
  await mk('F08-GONE', { installDate: '2005-01-01', replacementCost: { amountCents: 9_000_000, currency: 'AUD' }, usefulLifeYears: 15, condition: 4, criticality: 3 });
  expect((await fm('PATCH', `/fm/assets/${assets['F08-GONE']}`, { status: 'disposed' })).statusCode).toBe(200);
});
afterAll(async () => h?.close());

describe('FIX-08: lifecycle plans', () => {
  it('leave out disposed assets and name the inputs that were assumed on each line', async () => {
    const plan = await fm('POST', '/fm/asset-plans', { name: 'F08 plan', propertyId, startYear: 2027 });
    expect(plan.statusCode, plan.body).toBe(201);
    const lines = plan.json().lines as Array<{ assetId: string; assumedInputs: string[] }>;
    expect(lines.some((l) => l.assetId === assets['F08-GONE'])).toBe(false);
    const full = lines.filter((l) => l.assetId === assets['F08-FULL']);
    const sparse = lines.filter((l) => l.assetId === assets['F08-SPARSE']);
    expect(full.length).toBeGreaterThan(0);
    expect(sparse.length).toBeGreaterThan(0);
    for (const l of full) expect(l.assumedInputs).toEqual([]);
    // Nothing gives an install year, a replacement cost, a condition or a criticality (the type has no default cost).
    for (const l of sparse) expect(l.assumedInputs).toEqual(['installYear', 'replacementCost', 'condition', 'criticality']);
  });
});
