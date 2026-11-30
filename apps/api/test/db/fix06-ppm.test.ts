/**
 * FIX-06 (AUD-01, docs/14-traceability/REAL_STATUS_2026-11-30.md): planned work orders from the PPM generator.
 *  - Plan checklists were copied as plain strings, but work orders hold {id, label, required, done}: required items
 *    could not be ticked (POST /checklist answered 422) and the completion guard passed trivially.
 *  - Planned work orders had no completion target, no "created" event and no fm.workorder.created outbox event, so
 *    they counted as SLA-met in analytics and never reached notifications or webhooks.
 *  - skip-if-open matched open planned jobs on the property by `description LIKE %plan name%`, so a plan was skipped
 *    because of another plan with a similar name (BR-FM-04: the previous occurrence of the same plan).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let propId: string;
let locationA: string;
let locationB: string;
let today: string;
let tech: { userId: string; token: string };
const fm = (method: 'GET' | 'POST', url: string, body?: unknown) => h.call(method, url, { role: 'fm_manager', body });
const q = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => (await asTenant(h.db, h.tenants[0]!, text, params)).rows as T[];

async function planAndGenerate(name: string, targetId: string, extra: Record<string, unknown> = {}) {
  const plan = await fm('POST', '/fm/maintenance-plans', { name, targetType: 'location', targetId, propertyId: propId, rrule: 'FREQ=DAILY', startDate: today, leadDays: 1, ...extra });
  expect(plan.statusCode, plan.body).toBe(201);
  const gen = await fm('POST', `/fm/maintenance-plans/${plan.json().id}/generate`);
  expect(gen.statusCode, gen.body).toBe(201);
  return { planId: plan.json().id as string, gen: gen.json() as { workOrdersCreated: number; skipped: number } };
}
const workOrdersOf = (planId: string) =>
  q<{ id: string; checklist: Array<Record<string, unknown>>; complete_due_at: Date | null; due_date: string; status: string }>(
    `SELECT w.id, w.checklist, w.complete_due_at, s.due_date::text AS due_date, w.status
       FROM fm.work_orders w JOIN fm.maintenance_schedules s ON s.id = w.maintenance_schedule_id WHERE s.plan_id = $1 ORDER BY s.due_date`,
    [planId],
  );

beforeAll(async () => {
  h = await startHarness({ tenants: 1 });
  const p = await fm('POST', '/fm/properties', { name: 'F06 Plant', code: 'F06-1' });
  expect(p.statusCode).toBe(201);
  propId = p.json().id;
  const loc = async (name: string) => { const r = await fm('POST', `/fm/properties/${propId}/locations`, { name, type: 'room' }); expect(r.statusCode, r.body).toBe(201); return r.json().id as string; };
  locationA = await loc('Pump room east');
  locationB = await loc('Pump room');
  today = (await h.call('GET', `/fm/ops-centre?propertyId=${propId}`, { role: 'fm_manager' })).json().asAt;
  // The default assignee ticks the checklist (fm.workorder.execute on an assigned job).
  tech = await h.identity([{ role: 'technician' }]);
  await q("INSERT INTO fm.technicians (id, tenant_id, user_id, trades, hourly_rate_cents) VALUES (gen_random_uuid(), $1, $2, ARRAY['plumbing'], 9000)", [h.tenants[0], tech.userId]);
});
afterAll(async () => h?.close());

describe('FIX-06: planned work orders', () => {
  it('carry the plan checklist as tickable items, a completion target at the end of the due date, and a created event', async () => {
    const { planId, gen } = await planAndGenerate('Fire pumps check', locationA, { checklist: ['Check pressure', 'Log reading'], defaultAssignee: { type: 'technician', userId: tech.userId } });
    expect(gen.workOrdersCreated).toBeGreaterThanOrEqual(1);
    const [wo] = await workOrdersOf(planId);
    expect(wo!.checklist).toEqual([
      { id: expect.any(String), label: 'Check pressure', required: true, done: false },
      { id: expect.any(String), label: 'Log reading', required: true, done: false },
    ]);
    // The completion target is the end of the occurrence's due date in the tenant's time zone.
    const [expected] = await q<{ at: Date }>(`SELECT ((($1::date + 1)::timestamp AT TIME ZONE t.timezone) - interval '1 second') AS at FROM platform.tenants t WHERE t.id = $2`, [wo!.due_date, h.tenants[0]]);
    expect(new Date(wo!.complete_due_at!).toISOString()).toBe(new Date(expected!.at).toISOString());
    expect(await q("SELECT 1 FROM fm.work_order_events WHERE work_order_id = $1 AND type = 'created'", [wo!.id])).toHaveLength(1);
    expect(await q("SELECT 1 FROM platform.outbox_events WHERE subject_id = $1 AND type = 'fm.workorder.created'", [wo!.id])).toHaveLength(1);
    // The items can now be ticked through the API.
    const as = (method: 'POST', url: string, body: unknown) => h.call(method, url, { token: tech.token, body });
    expect((await as('POST', `/fm/work-orders/${wo!.id}/transitions`, { to: 'accepted', clientEventId: randomUUID() })).statusCode).toBe(200);
    expect((await as('POST', `/fm/work-orders/${wo!.id}/check-in`, { clientEventId: randomUUID() })).statusCode).toBe(200);
    const start = await as('POST', `/fm/work-orders/${wo!.id}/transitions`, { to: 'in_progress', clientEventId: randomUUID() });
    expect(start.statusCode, start.body).toBe(200);
    const tick = await as('POST', `/fm/work-orders/${wo!.id}/checklist`, { items: [{ id: wo!.checklist[0]!.id, done: true }] });
    expect(tick.statusCode, tick.body).toBe(200);
  });

  it('skip-if-open looks at the same plan only, not at another plan with a similar name', async () => {
    // "Fire pumps" is a substring of "Fire pumps east": the old LIKE match skipped the second plan.
    const east = await planAndGenerate('Fire pumps east', locationA);
    expect(east.gen.workOrdersCreated).toBeGreaterThanOrEqual(1);
    const plain = await planAndGenerate('Fire pumps', locationB, { skipIfOpen: true });
    // Today's occurrence gets its work order (the old code skipped it because of "Fire pumps east"); tomorrow's is
    // skipped because today's own work order is still open (BR-FM-04).
    expect(plain.gen.workOrdersCreated).toBe(1);
  });

  it('skip-if-open still skips when the same plan has an open work order', async () => {
    const { planId } = await planAndGenerate('Daily boiler round', locationB, { skipIfOpen: true });
    // Make tomorrow's occurrence due for generation by moving its schedule back to planned and generating again.
    const before = await workOrdersOf(planId);
    expect(before.length).toBeGreaterThanOrEqual(1);
    await q("UPDATE fm.maintenance_schedules SET status = 'planned', work_order_id = NULL WHERE plan_id = $1 AND work_order_id IS NULL", [planId]);
    await q("INSERT INTO fm.maintenance_schedules (id, tenant_id, plan_id, due_date, status) VALUES (gen_random_uuid(), $1, $2, $3::date - 1, 'planned') ON CONFLICT DO NOTHING", [h.tenants[0], planId, today]);
    const again = await fm('POST', `/fm/maintenance-plans/${planId}/generate`);
    expect(again.statusCode).toBe(201);
    expect(again.json().skipped).toBeGreaterThanOrEqual(1);
  });
});
