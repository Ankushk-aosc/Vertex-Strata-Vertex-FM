/**
 * VX-046: exact Ops Centre and analytics figures against known rows (audit 2026-11-28 bugs).
 * - SLA completion % compares completed_at with complete_due_at only: the due time already excludes on_hold pauses
 *   (WorkOrdersService.recomputeDue, BR-FM-02), so adding sla_paused_minutes again counted paused time twice.
 * - "Done today" and PPM compliance % count a planned occurrence as done when its work order is done; nothing sets
 *   maintenance_schedules.status to completed, so both were always 0.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let propertyId: string;
let today: string;

const insertWo = (status: string, extra: { completedAt?: string; dueAt?: string; pausedMinutes?: number; scheduleId?: string } = {}) => {
  const id = randomUUID();
  return asTenant(
    h.db,
    h.tenants[0]!,
    `INSERT INTO fm.work_orders (id, tenant_id, number, type, property_id, priority, category, description, status, completed_at, complete_due_at, sla_paused_minutes, maintenance_schedule_id)
     VALUES ($1, $2, $3, $4, $5, 'P3', 'general', 'analytics figures', $6, $7, $8, $9, $10)`,
    [id, h.tenants[0], `AF-${id.slice(0, 8)}`, extra.scheduleId ? 'planned' : 'reactive', propertyId, status, extra.completedAt ?? null, extra.dueAt ?? null, extra.pausedMinutes ?? 0, extra.scheduleId ?? null],
  ).then(() => id);
};

beforeAll(async () => {
  h = await startHarness({ tenants: 1 });
  const p = await h.call('POST', '/fm/properties', { role: 'fm_manager', body: { name: 'Figures Tower', code: 'FIG-1' } });
  expect(p.statusCode).toBe(201);
  propertyId = p.json().id;
  // The Ops Centre's "today" is the tenant-local date it reports.
  today = (await h.call('GET', `/fm/ops-centre?propertyId=${propertyId}`, { role: 'fm_manager' })).json().asAt;

  // SLA: one WO completed 30 min before its due time (met); one completed 30 min after its due time but inside the
  // 60 paused minutes (missed: the due time already includes the pause).
  const due = new Date('2026-11-20T12:00:00Z');
  await insertWo('completed', { dueAt: due.toISOString(), completedAt: new Date(due.getTime() - 30 * 60_000).toISOString() });
  await insertWo('completed', { dueAt: due.toISOString(), completedAt: new Date(due.getTime() + 30 * 60_000).toISOString(), pausedMinutes: 60 });

  // PPM: two plans, each with one occurrence due today (one occurrence per plan per date). One WO is completed,
  // the other still open.
  for (const status of ['completed', 'in_progress']) {
    const planId = randomUUID();
    await asTenant(
      h.db,
      h.tenants[0]!,
      `INSERT INTO fm.maintenance_plans (id, tenant_id, name, target_type, target_id, property_id, rrule) VALUES ($1, $2, $3, 'location', $4, $5, 'FREQ=DAILY')`,
      [planId, h.tenants[0], `Figures plan ${status}`, randomUUID(), propertyId],
    );
    const schedId = randomUUID();
    await asTenant(h.db, h.tenants[0]!, `INSERT INTO fm.maintenance_schedules (id, tenant_id, plan_id, due_date, status) VALUES ($1, $2, $3, $4, 'generated')`, [schedId, h.tenants[0], planId, today]);
    const woId = await insertWo(status, { scheduleId: schedId, ...(status === 'completed' ? { completedAt: new Date().toISOString() } : {}) });
    await asTenant(h.db, h.tenants[0]!, 'UPDATE fm.maintenance_schedules SET work_order_id = $1 WHERE id = $2', [woId, schedId]);
  }
});
afterAll(async () => h?.close());

describe('VX-046: Ops Centre and analytics figures', () => {
  it('counts a planned occurrence as done when its work order is done ("done today")', async () => {
    const res = await h.call('GET', `/fm/ops-centre?propertyId=${propertyId}`, { role: 'fm_manager' });
    expect(res.statusCode).toBe(200);
    expect(res.json().todayPlanned).toEqual({ total: 2, done: 1 });
  });

  it('does not count paused time twice in SLA completion %, and reports PPM compliance from WO status', async () => {
    const res = await h.call('GET', `/fm/analytics?propertyId=${propertyId}`, { role: 'fm_manager' });
    expect(res.statusCode).toBe(200);
    const k = res.json().kpis;
    // Completed WOs: the two SLA rows (1 met, 1 missed) and the completed planned WO. KPI-FM-02 counts only work
    // orders with a completion target, so the planned WO (no due time) is left out: 1 of 2. (FIX-02: it used to count
    // as met, giving 2 of 3 = 66.7.)
    expect(k.completedCount).toBe(3);
    expect(k.slaCompletionPct).toBe(50);
    // Two occurrences, one with a completed WO.
    expect(k.ppmCompliancePct).toBe(50);
  });
});
