/**
 * VX-044 acceptance: PPM anchor date (startDate) prevents monthly schedule drift (FT-FM-04),
 * 52-week planner weekly buckets with hour totals (FT-FM-05), defaultAssignee assignment &
 * notification event (NOT-05), and tenant isolation on PPM endpoints.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let propId: string;
let assetId: string;
let techUserId: string;
let techToken: string;
let technicianId: string;
const fm = (method: 'GET' | 'POST' | 'PATCH', url: string, body?: unknown, role = 'fm_manager', tenant = 0) =>
  h.call(method, url, { role, body, tenant });

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  const pRes = await fm('POST', '/fm/properties', { name: 'PPM Tower', code: 'PPM-1' });
  expect(pRes.statusCode).toBe(201);
  propId = pRes.json().id;
  const tRes = await fm('POST', '/fm/asset-types', { name: 'Chiller', category: 'HVAC', defaultUsefulLifeYears: 12 });
  expect(tRes.statusCode).toBe(201);
  const typeId = tRes.json().id;
  const aRes = await fm('POST', '/fm/assets', { propertyId: propId, assetTypeId: typeId, code: 'CH-1', name: 'Chiller 1' });
  expect(aRes.statusCode).toBe(201);
  assetId = aRes.json().id;
  // A real technician: a user with the technician role and their fm.technicians row (as the seed and the API create them).
  const tech = await h.identity([{ role: 'technician' }]);
  techUserId = tech.userId;
  techToken = tech.token;
  technicianId = randomUUID();
  await asTenant(h.db, h.tenants[0]!, "INSERT INTO fm.technicians (id, tenant_id, user_id, trades, hourly_rate_cents) VALUES ($1, $2, $3, ARRAY['hvac'], 9000)", [technicianId, h.tenants[0], techUserId]);
});
afterAll(async () => h?.close());

describe('VX-044: FM PPM anchor date, 52-week planner, assignee notification, isolation', () => {
  it('anchors monthly RRULE to startDate so due dates do not shift to today (FT-FM-04)', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const anchorDay = today.slice(8, 10) === '15' ? '14' : '15';
    const anchorDate = `2025-01-${anchorDay}`;

    const createRes = await fm('POST', '/fm/maintenance-plans', {
      name: 'Monthly Chiller Service',
      targetType: 'asset',
      targetId: assetId,
      propertyId: propId,
      rrule: 'FREQ=MONTHLY',
      startDate: anchorDate,
      leadDays: 7,
      durationMinutes: 90,
    });
    expect(createRes.statusCode).toBe(201);
    const plan = createRes.json();
    expect(plan.startDate).toBe(anchorDate);

    const getRes = await fm('GET', `/fm/maintenance-plans/${plan.id}`);
    expect(getRes.statusCode).toBe(200);
    expect(getRes.json().startDate).toBe(anchorDate);

    const gen = await fm('POST', `/fm/maintenance-plans/${plan.id}/generate`);
    expect(gen.statusCode).toBe(201);
    expect(gen.json().schedulesCreated).toBeGreaterThanOrEqual(11);

    const plannerRes = await fm('GET', `/fm/planner/52-week?propertyId=${propId}`);
    expect(plannerRes.statusCode).toBe(200);
    const planner = plannerRes.json();
    const planItems = planner.items.filter((it: { planId: string }) => it.planId === plan.id);
    expect(planItems.length).toBeGreaterThanOrEqual(11);
    expect(planItems.every((it: { dueDate: string }) => it.dueDate.endsWith(`-${anchorDay}`))).toBe(true);
  });

  it('buckets 52-week planner hours, emits assignee notification, and enforces tenant isolation (FT-FM-05, NOT-05)', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const createRes = await fm('POST', '/fm/maintenance-plans', {
      name: 'Assigned Filter Check',
      targetType: 'asset',
      targetId: assetId,
      propertyId: propId,
      rrule: 'FREQ=MONTHLY',
      startDate: today,
      leadDays: 35,
      durationMinutes: 90,
      defaultAssignee: { type: 'technician', userId: techUserId },
    });
    expect(createRes.statusCode).toBe(201);
    const plan = createRes.json();
    expect(plan.defaultAssignee).toEqual({ type: 'technician', userId: techUserId });

    const gen = await fm('POST', `/fm/maintenance-plans/${plan.id}/generate`);
    expect(gen.statusCode).toBe(201);
    expect(gen.json().workOrdersCreated).toBeGreaterThanOrEqual(1);

    const plannerRes = await fm('GET', `/fm/planner/52-week?propertyId=${propId}`);
    expect(plannerRes.statusCode).toBe(200);
    const planner = plannerRes.json();
    expect(planner.weeks).toHaveLength(52);
    const totalMinutesAll = planner.weeks.reduce((s: number, w: { totalMinutes: number }) => s + w.totalMinutes, 0);
    const expectedMinutes = planner.items.reduce((s: number, it: { durationMinutes: number }) => s + it.durationMinutes, 0);
    expect(totalMinutesAll).toBe(expectedMinutes);
    const nonEmptyWeek = planner.weeks.find((w: { items: unknown[] }) => w.items.length > 0);
    expect(nonEmptyWeek.totalMinutes).toBeGreaterThanOrEqual(90);
    expect(nonEmptyWeek.totalHours).toBe(Number((nonEmptyWeek.totalMinutes / 60).toFixed(2)));

    const outbox = await asTenant(
      h.db,
      h.tenants[0]!,
      "SELECT type, payload FROM platform.outbox_events WHERE type = 'fm.workorder.assigned'",
      [],
    );
    expect(outbox.rows.length).toBeGreaterThanOrEqual(1);
    const payload = outbox.rows[0]!.payload as { assigneeUserId?: string };
    expect(payload.assigneeUserId).toBe(techUserId);

    // The assignment points at the technician's fm.technicians row, so the job is in that technician's own job list.
    const assigned = await asTenant(
      h.db,
      h.tenants[0]!,
      "SELECT a.technician_id, w.id, w.status FROM fm.assignments a JOIN fm.work_orders w ON w.id = a.work_order_id WHERE w.description LIKE '%Assigned Filter Check%'",
      [],
    );
    expect(assigned.rows.length).toBeGreaterThanOrEqual(1);
    expect(assigned.rows.every((r) => r.technician_id === technicianId && r.status === 'assigned')).toBe(true);
    const myJobs = await h.call('GET', '/fm/me/work-orders', { token: techToken });
    expect(myJobs.statusCode).toBe(200);
    const myIds = (myJobs.json().data as Array<{ id: string }>).map((w) => w.id);
    expect(myIds).toEqual(expect.arrayContaining(assigned.rows.map((r) => r.id as string)));

    // Tenant isolation: Tenant 2 cannot read or generate Tenant 1's maintenance plan
    expect((await fm('GET', `/fm/maintenance-plans/${plan.id}`, undefined, 'fm_manager', 1)).statusCode).toBe(404);
    expect((await fm('POST', `/fm/maintenance-plans/${plan.id}/generate`, undefined, 'fm_manager', 1)).statusCode).toBe(404);
  });

  it('leaves the planned WO unassigned when the default assignee is not an active technician', async () => {
    const notATechnician = randomUUID();
    const createRes = await fm('POST', '/fm/maintenance-plans', {
      name: 'Unmatched Assignee Check',
      targetType: 'asset',
      targetId: assetId,
      propertyId: propId,
      rrule: 'FREQ=MONTHLY',
      startDate: new Date().toISOString().slice(0, 10),
      leadDays: 35,
      durationMinutes: 30,
      defaultAssignee: { type: 'technician', userId: notATechnician },
    });
    expect(createRes.statusCode).toBe(201);
    const gen = await fm('POST', `/fm/maintenance-plans/${createRes.json().id}/generate`);
    expect(gen.statusCode).toBe(201);
    expect(gen.json().workOrdersCreated).toBeGreaterThanOrEqual(1);

    const rows = await asTenant(
      h.db,
      h.tenants[0]!,
      "SELECT w.status, (SELECT count(*)::int FROM fm.assignments a WHERE a.work_order_id = w.id) AS assignments FROM fm.work_orders w WHERE w.description LIKE '%Unmatched Assignee Check%'",
      [],
    );
    expect(rows.rows.length).toBeGreaterThanOrEqual(1);
    expect(rows.rows.every((r) => r.status === 'new' && r.assignments === 0)).toBe(true);
  });
});
