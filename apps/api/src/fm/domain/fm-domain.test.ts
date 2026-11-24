/** VX-040 acceptance: FM calculation library (SLA, WO state table, lifecycle). */
import { WEEKDAYS_8_TO_5, localParts, zonedInstant } from '@vertex/domain-kit';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../core/errors';
import { adjustedRemainingLife, escalatedCost, planLines } from './lifecycle';
import { dueWithPauses, slaDueTimes, slaState } from './sla';
import { type WorkOrderStatus, type WorkOrderTransitionContext, WORK_ORDER_STATES, transitionWorkOrder, workOrderMachine } from './work-order';

const TZ = 'Australia/Sydney';
const at = (date: string, hhmm: string) => zonedInstant(date, hhmm, TZ);
const local = (d: Date) => {
  const p = localParts(d, TZ);
  return `${p.date} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
};
const cal = WEEKDAYS_8_TO_5(TZ);

describe('SLA (BR-FM-01..03, PROPOSED matrix)', () => {
  it('VX-040 AC1: P3 created Friday 16:30 → response due Monday 16:30; completion 5 business days', () => {
    const { responseDueAt, completeDueAt } = slaDueTimes(at('2026-11-27', '16:30'), 'P3', cal);
    expect(local(responseDueAt)).toBe('2026-11-30 16:30');
    expect(local(completeDueAt)).toBe('2026-12-04 16:30');
  });

  it('P1 runs 24×7 even on a business calendar', () => {
    const { responseDueAt, completeDueAt } = slaDueTimes(at('2026-11-28', '22:00'), 'P1', cal);
    expect(local(responseDueAt)).toBe('2026-11-28 23:00');
    expect(local(completeDueAt)).toBe('2026-11-29 02:00');
  });

  it('FT-FM-10: 2 h on_hold extends the due time by the paused working time', () => {
    const created = at('2026-11-23', '09:00');
    const pause = { from: at('2026-11-23', '10:00'), to: at('2026-11-23', '12:00') };
    expect(local(dueWithPauses(created, 240, cal))).toBe('2026-11-23 13:00');
    expect(local(dueWithPauses(created, 240, cal, [pause]))).toBe('2026-11-23 15:00');
    // a pause after the due time does not move it
    expect(local(dueWithPauses(created, 60, cal, [pause]))).toBe('2026-11-23 10:00');
  });

  it('FT-FM-09: at risk at 80 %, breached at 100 %, pauses excluded', () => {
    const created = at('2026-11-23', '08:00');
    expect(slaState(created, at('2026-11-23', '11:00'), 240, cal)).toBe('on_track');
    expect(slaState(created, at('2026-11-23', '11:12'), 240, cal)).toBe('at_risk');
    expect(slaState(created, at('2026-11-23', '12:00'), 240, cal)).toBe('breached');
    expect(slaState(created, at('2026-11-23', '12:15'), 240, cal, [{ from: at('2026-11-23', '09:00'), to: at('2026-11-23', '10:00') }])).toBe('at_risk');
  });
});

describe('WorkOrder state machine (SM-17)', () => {
  const coordinator = { userId: 'u-coord', roles: ['fm_coordinator'] };
  const tech = { userId: 'u-tech', roles: ['technician'] };
  const base: WorkOrderTransitionContext = { actor: coordinator, assignee: { kind: 'technician', userId: 'u-tech' } };

  it('walks the happy path new → … → closed', () => {
    const steps: Array<[WorkOrderStatus, WorkOrderTransitionContext]> = [
      ['assigned', base],
      ['accepted', { ...base, actor: tech }],
      ['in_progress', { ...base, actor: tech, checkInRecorded: true }],
      ['completed', { ...base, actor: tech, requiredChecklistItemsDone: true, timeEntryMinutes: 30 }],
      ['verified', base],
      ['closed', base],
    ];
    let s: WorkOrderStatus = 'new';
    for (const [to, ctx] of steps) s = transitionWorkOrder(s, to, ctx);
    expect(s).toBe('closed');
  });

  it('VX-040 AC4: an illegal transition throws INVALID_STATE_TRANSITION (409)', () => {
    const err = (() => {
      try {
        transitionWorkOrder('new', 'completed', base);
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(AppError);
    expect(err).toMatchObject({ status: 409, code: 'INVALID_STATE_TRANSITION' });
    for (const terminal of ['closed', 'cancelled'] as const) {
      for (const to of WORK_ORDER_STATES) expect(() => workOrderMachine.transition(terminal, to, base)).toThrow(expect.objectContaining({ code: 'INVALID_STATE_TRANSITION' }));
    }
    expect(() => transitionWorkOrder('completed', 'cancelled', base)).toThrow(expect.objectContaining({ code: 'INVALID_STATE_TRANSITION' }));
  });

  it('enforces the documented guards', () => {
    expect(() => transitionWorkOrder('new', 'assigned', { ...base, assignee: { kind: 'supplier', supplierCompliant: false } })).toThrow(expect.objectContaining({ status: 422, code: 'SUPPLIER_NON_COMPLIANT' }));
    expect(() => transitionWorkOrder('assigned', 'accepted', base)).toThrow(expect.objectContaining({ status: 403, code: 'FORBIDDEN' }));
    expect(() => transitionWorkOrder('accepted', 'in_progress', { ...base, actor: tech })).toThrow(expect.objectContaining({ code: 'VALIDATION_FAILED' }));
    expect(() => transitionWorkOrder('in_progress', 'completed', { ...base, requiredChecklistItemsDone: true, timeEntryMinutes: 10, evidenceRequired: true, photoCount: 0 })).toThrow(expect.objectContaining({ code: 'EVIDENCE_REQUIRED' }));
    expect(() => transitionWorkOrder('completed', 'verified', { ...base, actor: { userId: 'c', roles: ['fm_client'] } })).toThrow(expect.objectContaining({ code: 'FORBIDDEN' }));
    expect(transitionWorkOrder('completed', 'verified', { ...base, actor: { userId: 'c', roles: ['fm_client'] }, clientVerificationEnabled: true })).toBe('verified');
    expect(() => transitionWorkOrder('in_progress', 'on_hold', { ...base, holdReason: 'lunch' })).toThrow(expect.objectContaining({ code: 'VALIDATION_FAILED' }));
    expect(transitionWorkOrder('in_progress', 'on_hold', { ...base, holdReason: 'awaiting_parts' })).toBe('on_hold');
  });

  it('awaiting_approval only above NTE, and approval returns to the previous status (BR-FM-09)', () => {
    expect(() => transitionWorkOrder('in_progress', 'awaiting_approval', { ...base, costEstimateCents: 50_000, nteCents: 50_000 })).toThrow(expect.objectContaining({ code: 'VALIDATION_FAILED' }));
    expect(transitionWorkOrder('in_progress', 'awaiting_approval', { ...base, costEstimateCents: 50_001, nteCents: 50_000 })).toBe('awaiting_approval');
    expect(transitionWorkOrder('awaiting_approval', 'in_progress', { ...base, statusBeforeApproval: 'in_progress' })).toBe('in_progress');
    expect(() => transitionWorkOrder('awaiting_approval', 'new', { ...base, statusBeforeApproval: 'in_progress' })).toThrow(expect.objectContaining({ code: 'INVALID_STATE_TRANSITION' }));
    expect(transitionWorkOrder('awaiting_approval', 'cancelled', base)).toBe('cancelled');
  });
});

describe('lifecycle (ASSET_LIFECYCLE.md formula, BR-FM-12, PROPOSED)', () => {
  const asset = (condition: 1 | 2 | 3 | 4 | 5, over: Partial<{ installYear: number; usefulLifeYears: number; criticality: 1 | 2 | 3 | 4 | 5 }> = {}) => ({
    assetId: `A${condition}`,
    installYear: 2020,
    usefulLifeYears: 15,
    condition,
    criticality: 3 as const,
    replacementCostCents: 1_000_000,
    ...over,
  });

  it('adjusts remaining life by condition: base 8 → 10 / 8 / 6 / 5 / 3', () => {
    expect([1, 2, 3, 4, 5].map((c) => adjustedRemainingLife(asset(c as 1), 2027))).toEqual([10, 8, 6, 5, 3]); // 9.6, 8, 6.4, 4.8, 3.2
    expect(adjustedRemainingLife(asset(3, { installYear: 2000 }), 2027)).toBe(0);
  });

  it('escalates cost with compounding, in whole cents', () => {
    expect(escalatedCost(1_000_000, 300, 0)).toBe(1_000_000);
    expect(escalatedCost(1_000_000, 300, 1)).toBe(1_030_000);
    expect(escalatedCost(1_000_000, 300, 6)).toBe(1_194_052); // 1.03^6 = 1.19405230…
  });

  it('FT-FM-03: plan lines follow the formula within the 10-year horizon, with recurrence and priority', () => {
    const lines = planLines([asset(1), asset(3), asset(5), asset(2, { installYear: 2010, usefulLifeYears: 5, criticality: 5 })], 2027, 300);
    expect(lines.map((l) => [l.assetId, l.year, l.priority])).toEqual([
      ['A2', 2027, 30], // overdue (base 0) → this year; priority 5 × (6 − 0)
      ['A5', 2030, 9], // 3 years → 3 × (6 − 3)
      ['A3', 2033, 3], // 6 years → clamped to 5 → 3 × 1
      ['A2', 2032, 30],
      ['A2', 2037, 30],
    ].filter(([, y]) => (y as number) <= 2036).sort((a, b) => (a[1] as number) - (b[1] as number)));
    expect(lines.find((l) => l.assetId === 'A1')).toBeUndefined(); // 10 years → 2037, outside 2027–2036
    expect(lines.find((l) => l.assetId === 'A3')?.costCents).toBe(1_194_052);
  });
});
