/**
 * BACKEND_AUDIT S2 / S3: FM dashboards, planned maintenance and lifecycle plans respect each user's reach inside a
 * tenant, not only tenant isolation.
 *  - Property A belongs to client C; property B has no client.
 *  - An fm_client scoped to C sees only A's work orders, plans and published lifecycle plans, and no supplier list.
 *  - An fm_manager scoped to property A sees only A's maintenance plans and planner occurrences.
 *  - A tenant-wide fm_manager still sees everything.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let propA: string;
let propB: string;
let planA: string;
let planB: string;
let lifeA: string;
let lifeB: string;
let lifeTenant: string;
let clientToken: string;
let scopedMgrToken: string;

const today = new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  h = await startHarness({ tenants: 1 });
  const t0 = h.tenants[0]!;

  const client = await h.call('POST', '/fm/clients', { role: 'fm_manager', body: { name: 'Client C' } });
  expect(client.statusCode).toBe(201);
  const clientId = client.json().id as string;

  const a = await h.call('POST', '/fm/properties', { role: 'fm_manager', body: { name: 'Property A', clientId } });
  const b = await h.call('POST', '/fm/properties', { role: 'fm_manager', body: { name: 'Property B' } });
  expect([a.statusCode, b.statusCode]).toEqual([201, 201]);
  propA = a.json().id;
  propB = b.json().id;

  for (const [propertyId, description] of [
    [propA, 'Leak at A'],
    [propB, 'Leak at B'],
  ] as const) {
    const wo = await h.call('POST', '/fm/work-orders', { role: 'fm_coordinator', body: { propertyId, priority: 'P2', category: 'plumbing', description } });
    expect(wo.statusCode).toBe(201);
  }

  // Maintenance plans with a schedule due today, one per property (direct rows: plan targets are not under test).
  const plans = await asTenant(
    h.db,
    t0,
    `INSERT INTO fm.maintenance_plans (id, tenant_id, name, target_type, target_id, property_id, rrule)
     VALUES (gen_random_uuid(), $1, 'Plan A', 'location', gen_random_uuid(), $2, 'FREQ=MONTHLY'),
            (gen_random_uuid(), $1, 'Plan B', 'location', gen_random_uuid(), $3, 'FREQ=MONTHLY')
     RETURNING id, name`,
    [t0, propA, propB],
  );
  planA = plans.rows.find((r) => r.name === 'Plan A').id;
  planB = plans.rows.find((r) => r.name === 'Plan B').id;
  await asTenant(
    h.db,
    t0,
    `INSERT INTO fm.maintenance_schedules (id, tenant_id, plan_id, due_date, status)
     VALUES (gen_random_uuid(), $1, $2, $4::date, 'planned'), (gen_random_uuid(), $1, $3, $4::date, 'planned')`,
    [t0, planA, planB, today],
  );

  // Lifecycle plans: one per property and one tenant-wide; only A's is published.
  const mk = async (body: Record<string, unknown>) => {
    const r = await h.call('POST', '/fm/asset-plans', { role: 'fm_manager', body: { startYear: 2027, ...body } });
    expect(r.statusCode).toBe(201);
    return r.json().id as string;
  };
  lifeA = await mk({ name: 'Life A', propertyId: propA });
  lifeB = await mk({ name: 'Life B', propertyId: propB });
  lifeTenant = await mk({ name: 'Life portfolio' });
  expect((await h.call('POST', `/fm/asset-plans/${lifeA}/publish`, { role: 'fm_manager' })).statusCode).toBeLessThan(300);
  expect((await h.call('POST', `/fm/asset-plans/${lifeB}/publish`, { role: 'fm_manager' })).statusCode).toBeLessThan(300);

  clientToken = (await h.identity([{ role: 'fm_client', scopeType: 'client', scopeId: clientId }])).token;
  scopedMgrToken = (await h.identity([{ role: 'fm_manager', scopeType: 'property', scopeId: propA }])).token;
});

afterAll(async () => h?.close());

describe('BACKEND_AUDIT S2: Ops Centre and Analytics follow reach', () => {
  it('a client-scoped fm_client sees only its client’s work orders and no supplier list; a tenant-wide manager sees all', async () => {
    const mine = await h.call('GET', '/fm/ops-centre', { token: clientToken });
    expect(mine.statusCode).toBe(200);
    expect(mine.json().openTotal).toBe(1);
    expect(mine.json().sla.alerts.every((x: { description: string }) => x.description !== 'Leak at B')).toBe(true);
    expect(mine.json().complianceAlerts).toBeNull();

    const all = await h.call('GET', '/fm/ops-centre', { role: 'fm_manager' });
    expect(all.json().openTotal).toBe(2);
    expect(all.json().complianceAlerts).not.toBeNull();

    // Filtering by a property out of reach returns nothing, not B's figures.
    const outOfReach = await h.call('GET', `/fm/ops-centre?propertyId=${propB}`, { token: clientToken });
    expect(outOfReach.json().openTotal).toBe(0);
    expect(outOfReach.json().todayPlanned.total).toBe(0);
  });

  it('analytics counts and costs only work orders in reach', async () => {
    const mine = await h.call('GET', '/fm/analytics', { token: clientToken });
    expect(mine.statusCode).toBe(200);
    expect(mine.json().kpis.totalWorkOrders).toBe(1);
    expect(mine.json().costByProperty.map((r: { propertyId: string }) => r.propertyId)).toEqual([propA]);

    const all = await h.call('GET', '/fm/analytics', { role: 'fm_manager' });
    expect(all.json().kpis.totalWorkOrders).toBe(2);
  });
});

describe('BACKEND_AUDIT B10: the property picker works for read-only roles', () => {
  it('lists properties in read reach by default, and needs fm.workorder.manage for purpose=create', async () => {
    const mine = await h.call('GET', '/fm/work-orders/property-options', { token: clientToken });
    expect(mine.statusCode).toBe(200);
    expect(mine.json().data.map((p: { id: string }) => p.id)).toEqual([propA]);

    const auditor = await h.call('GET', '/fm/work-orders/property-options', { role: 'auditor' });
    expect(auditor.statusCode).toBe(200);
    expect(auditor.json().data.map((p: { id: string }) => p.id).sort()).toEqual([propA, propB].sort());

    expect((await h.call('GET', '/fm/work-orders/property-options?purpose=create', { token: clientToken })).statusCode).toBe(403);
    const forCreate = await h.call('GET', '/fm/work-orders/property-options?purpose=create', { role: 'fm_coordinator' });
    expect(forCreate.statusCode).toBe(200);
    expect(forCreate.json().data.length).toBe(2);
  });
});

describe('BACKEND_AUDIT S3: planned maintenance and lifecycle plans follow reach', () => {
  it('a property-scoped manager sees only that property’s maintenance plans and planner occurrences', async () => {
    const list = await h.call('GET', '/fm/maintenance-plans', { token: scopedMgrToken });
    expect(list.statusCode).toBe(200);
    expect(list.json().items.map((p: { id: string }) => p.id)).toEqual([planA]);
    expect((await h.call('GET', `/fm/maintenance-plans/${planB}`, { token: scopedMgrToken })).statusCode).toBe(404);

    const planner = await h.call('GET', '/fm/planner/52-week', { token: scopedMgrToken });
    expect(planner.statusCode).toBe(200);
    expect(new Set(planner.json().items.map((i: { planId: string }) => i.planId))).toEqual(new Set([planA]));

    const all = await h.call('GET', '/fm/maintenance-plans', { role: 'fm_manager' });
    expect(all.json().items.map((p: { id: string }) => p.id).sort()).toEqual([planA, planB].sort());
  });

  it('an fm_client sees only published lifecycle plans for its own properties', async () => {
    const list = await h.call('GET', '/fm/asset-plans', { token: clientToken });
    expect(list.statusCode).toBe(200);
    expect(list.json().items.map((p: { id: string }) => p.id)).toEqual([lifeA]);
    expect((await h.call('GET', `/fm/asset-plans/${lifeB}`, { token: clientToken })).statusCode).toBe(404);
    expect((await h.call('GET', `/fm/asset-plans/${lifeTenant}`, { token: clientToken })).statusCode).toBe(404);
    expect((await h.call('GET', `/fm/asset-plans/${lifeA}/export`, { token: clientToken })).statusCode).toBe(200);

    const all = await h.call('GET', '/fm/asset-plans', { role: 'fm_manager' });
    expect(all.json().items.map((p: { id: string }) => p.id).sort()).toEqual([lifeA, lifeB, lifeTenant].sort());
  });
});
