/**
 * VX-066 / AIT-03: AI read tools see only what the caller can see (audit 2026-11-28 bug). The scheme summary was
 * reading every scheme and arrears case in the tenant, and the work-order summary every work order, regardless of
 * the caller's scope. Tenant A scheme-A manager vs scheme B, a property-scoped FM user, and tenant B isolation.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let schemeA: string;
let schemeB: string;
let propertyA: string;

const scheme = (name: string, registrationNo: string) => ({
  name,
  registrationNo,
  jurisdiction: 'AU-QLD',
  address: { line1: '1 Test St', suburb: 'Brisbane', state: 'QLD', postcode: '4000', country: 'AU' },
  levyFrequency: 'quarterly',
  firstDueDate: '2026-07-01',
});

async function lotWithArrears(schemeId: string, lotNumber: string, balanceCents: number) {
  const lot = await h.call('POST', `/strata/schemes/${schemeId}/lots`, { role: 'strata_manager', body: { lotNumber, entitlement: 10 } });
  expect(lot.statusCode).toBe(201);
  await asTenant(h.db, h.tenants[0]!, "INSERT INTO strata.arrears_cases (id, tenant_id, lot_id, level, status, balance_cents) VALUES ($1, $2, $3, 1, 'open', $4)", [randomUUID(), h.tenants[0], lot.json().id, balanceCents]);
}

async function insertWo(propertyId: string) {
  const id = randomUUID();
  await asTenant(
    h.db,
    h.tenants[0]!,
    "INSERT INTO fm.work_orders (id, tenant_id, number, type, property_id, priority, category, description, status) VALUES ($1, $2, $3, 'reactive', $4, 'P3', 'general', 'ai scope', 'new')",
    [id, h.tenants[0], `AIS-${id.slice(0, 8)}`, propertyId],
  );
}

async function tool(token: string, name: 'strata_scheme_summary' | 'fm_work_order_summary', product: 'strata' | 'fm') {
  const convo = await h.call('POST', '/ai/conversations', { token, body: { product } });
  expect(convo.statusCode).toBe(201);
  return h.call('POST', `/ai/conversations/${convo.json().id}/tools`, { token, body: { tool: name, args: {} } });
}

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  const a = await h.call('POST', '/strata/schemes', { role: 'strata_manager', body: scheme('Scheme A', 'CTS 70001') });
  const b = await h.call('POST', '/strata/schemes', { role: 'strata_manager', body: scheme('Scheme B', 'CTS 70002') });
  expect(a.statusCode).toBe(201);
  expect(b.statusCode).toBe(201);
  schemeA = a.json().id;
  schemeB = b.json().id;
  await lotWithArrears(schemeA, '1', 10_000);
  await lotWithArrears(schemeB, '1', 99_000);
  // Tenant B has its own scheme, which no tenant A user may see.
  expect((await h.call('POST', '/strata/schemes', { role: 'strata_manager', tenant: 1, body: scheme('Other tenant', 'CTS 70003') })).statusCode).toBe(201);

  const pA = await h.call('POST', '/fm/properties', { role: 'fm_manager', body: { name: 'AI Scope A', code: 'AIS-A' } });
  const pB = await h.call('POST', '/fm/properties', { role: 'fm_manager', body: { name: 'AI Scope B', code: 'AIS-B' } });
  expect(pA.statusCode).toBe(201);
  expect(pB.statusCode).toBe(201);
  propertyA = pA.json().id;
  await insertWo(propertyA);
  await insertWo(pB.json().id);
  await insertWo(pB.json().id);
});
afterAll(async () => h?.close());

describe('VX-066: AI read tools are scope-filtered (AIT-03)', () => {
  it('a scheme-A manager sees only scheme A and its arrears, not scheme B or another tenant', async () => {
    const managerA = await h.identity([{ role: 'strata_manager', scopeType: 'scheme', scopeId: schemeA }]);
    const res = await tool(managerA.token, 'strata_scheme_summary', 'strata');
    expect(res.statusCode).toBe(201);
    const s = res.json().summary;
    expect(s.schemes.map((x: { id: string }) => x.id)).toEqual([schemeA]);
    expect(s.schemeCount).toBe(1);
    expect(s.openArrearsCount).toBe(1);
    expect(s.openArrearsCents).toBe(10_000);
  });

  it('a tenant-wide manager sees both tenant A schemes and all their arrears, still not tenant B', async () => {
    const manager = await h.identity([{ role: 'strata_manager' }]);
    const s = (await tool(manager.token, 'strata_scheme_summary', 'strata')).json().summary;
    expect(s.schemes.map((x: { id: string }) => x.id).sort()).toEqual([schemeA, schemeB].sort());
    expect(s.openArrearsCents).toBe(109_000);
  });

  it('a property-scoped FM user counts only that property’s work orders', async () => {
    const coordinatorA = await h.identity([{ role: 'fm_coordinator', scopeType: 'property', scopeId: propertyA }]);
    const res = await tool(coordinatorA.token, 'fm_work_order_summary', 'fm');
    expect(res.statusCode).toBe(201);
    expect(res.json().summary.total).toBe(1);
  });
});
