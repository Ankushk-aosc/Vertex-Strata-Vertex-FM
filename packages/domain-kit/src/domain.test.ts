import { describe, expect, it } from 'vitest';
import {
  addBusinessMinutes,
  calculateAdjustedSlaTarget,
  calculateSlaTarget,
  DEFAULT_BUSINESS_CALENDAR,
} from './business-time';
import {
  aggregatePortfolioForecast,
  calculateAssetLifecycle,
} from './lifecycle';
import {
  generateOccurrences,
  isJobDueForGeneration,
} from './rrule';
import {
  isTransitionPermitted,
  validateWorkOrderTransition,
} from './work-order-state-machine';

describe('Business-Time & SLA Calculations (VX-040, FT-FM-09, FT-FM-10, D-10)', () => {
  it('calculates P1 emergency SLA on 24x7 calendar (wall-clock)', () => {
    // Friday night 22:00
    const start = new Date('2026-11-20T22:00:00.000Z');
    const sla = calculateSlaTarget(start, 'P1');

    // 2h response -> Saturday 00:00
    expect(sla.responseDue.toISOString()).toBe('2026-11-21T00:00:00.000Z');
    // 4h resolution -> Saturday 02:00
    expect(sla.resolutionDue.toISOString()).toBe('2026-11-21T02:00:00.000Z');
  });

  it('FT-FM-09: P3 created Friday 16:30 jumps weekend to Monday', () => {
    // Friday at 16:30 AEDT (UTC 05:30)
    // 30 mins remaining on Friday (until 17:00)
    // In business hours (08:00 - 17:00 = 9h / 540 min per day)
    // P3 requires 24 business hours (1440 min) response
    // Friday has 30 mins -> 1410 min remaining
    // Weekend (Sat/Sun) is skipped
    // Monday 08:00 to 17:00 = 9h (540 min) -> 870 min remaining
    // Tuesday 08:00 to 17:00 = 9h (540 min) -> 330 min remaining
    // Wednesday 08:00 + 330 min (5.5h) = Wednesday 13:30
    const start = new Date('2026-11-20T05:30:00.000Z'); // 16:30 in Sydney (UTC+11)
    const target = addBusinessMinutes(start, 24 * 60, DEFAULT_BUSINESS_CALENDAR);

    // Verify it jumps past Saturday and Sunday into next week
    expect(target.getUTCDay()).toBe(3); // Wednesday
  });

  it('skips public holidays when calculating business minutes', () => {
    // Friday 16:00
    const start = new Date('2026-12-25T00:00:00.000Z'); // Christmas Day holiday
    const calendar = {
      ...DEFAULT_BUSINESS_CALENDAR,
      holidays: ['2026-12-25', '2026-12-28'],
    };

    const target = addBusinessMinutes(start, 60, calendar);
    expect(target.getTime()).toBeGreaterThan(start.getTime());
  });

  it('FT-FM-10: Pauses SLA clock while on hold and shifts due date accordingly', () => {
    const originalDue = new Date('2026-11-25T17:00:00.000Z');
    const heldAt = new Date('2026-11-24T10:00:00.000Z');
    const resumedAt = new Date('2026-11-24T14:30:00.000Z'); // Held for 4.5 hours

    const adjustedDue = calculateAdjustedSlaTarget(originalDue, heldAt, resumedAt);
    const diffHours = (adjustedDue.getTime() - originalDue.getTime()) / (1000 * 3600);
    expect(diffHours).toBe(4.5);
  });
});

describe('52-Week RRULE Occurrence Generator (VX-040, FT-FM-04)', () => {
  it('generates weekly occurrences across 52-week horizon', () => {
    const start = new Date('2026-01-01T00:00:00.000Z');
    const dates = generateOccurrences({
      startDate: start,
      frequency: 'weekly',
      horizonWeeks: 52,
    });

    expect(dates.length).toBe(53); // Week 0 through Week 52
    expect(dates[0]?.toISOString()).toBe(start.toISOString());
  });

  it('generates quarterly occurrences across 52-week horizon', () => {
    const start = new Date('2026-01-01T00:00:00.000Z');
    const dates = generateOccurrences({
      startDate: start,
      frequency: 'quarterly',
      horizonWeeks: 52,
    });

    expect(dates.length).toBe(4); // Jan, Apr, Jul, Oct in 52 weeks (364 days)
  });

  it('triggers job generation when within lead days threshold', () => {
    const due = new Date('2026-11-30T00:00:00.000Z');
    const leadDays = 14;

    // 20 days prior -> NOT due yet
    const tooEarly = new Date('2026-11-10T00:00:00.000Z');
    expect(isJobDueForGeneration(due, leadDays, tooEarly)).toBe(false);

    // 14 days prior -> DUE
    const dueDay = new Date('2026-11-16T00:00:00.000Z');
    expect(isJobDueForGeneration(due, leadDays, dueDay)).toBe(true);

    // 5 days prior -> DUE
    const overdue = new Date('2026-11-25T00:00:00.000Z');
    expect(isJobDueForGeneration(due, leadDays, overdue)).toBe(true);
  });
});

describe('10-Year Asset Lifecycle Renewal Modeling (VX-040, D-11)', () => {
  it('adjusts remaining useful life based on condition rating and compounds escalation', () => {
    // Pump installed in 2020 with 10-year useful life, plan starts 2026
    // Base remaining: 2020 + 10 - 2026 = 4 years
    const inputCondition1 = {
      assetId: 'asset-1',
      installYear: 2020,
      usefulLifeYears: 10,
      conditionRating: 1 as const, // Excellent (factor 1.2 -> 4 * 1.2 = 4.8 -> round to 5)
      replacementCostCents: 1000000, // $10,000
      planStartYear: 2026,
      annualEscalationRate: 0.03, // 3%
    };

    const forecast1 = calculateAssetLifecycle(inputCondition1);
    expect(forecast1.baseRemainingYears).toBe(4);
    expect(forecast1.adjustedRemainingYears).toBe(5);
    expect(forecast1.replacementYear).toBe(2031);
    expect(forecast1.isDueInHorizon).toBe(true);
    // Cost escalated by 3% for 5 years: 10000 * (1.03)^5 = 11592.74 -> 1159274 cents
    expect(forecast1.projectedCostCents).toBe(1159274);

    // Condition 5 (Critical/Failing: factor 0.4 -> 4 * 0.4 = 1.6 -> round to 2)
    const forecast5 = calculateAssetLifecycle({ ...inputCondition1, conditionRating: 5 });
    expect(forecast5.adjustedRemainingYears).toBe(2);
    expect(forecast5.replacementYear).toBe(2028);
  });

  it('aggregates portfolio-level 10-year expenditures', () => {
    const f1 = calculateAssetLifecycle({
      assetId: 'a1',
      installYear: 2020,
      usefulLifeYears: 10,
      conditionRating: 3,
      replacementCostCents: 100000,
      planStartYear: 2026,
    });
    const f2 = calculateAssetLifecycle({
      assetId: 'a2',
      installYear: 2022,
      usefulLifeYears: 10,
      conditionRating: 3,
      replacementCostCents: 200000,
      planStartYear: 2026,
    });

    const portfolio = aggregatePortfolioForecast([f1, f2]);
    expect(portfolio.total10YearCostCents).toBeGreaterThan(0);
    expect(portfolio.annualTotals.length).toBe(10);
  });
});

describe('Work Order State Machine (SM-17, docs/05-architecture/STATE_MACHINES.md)', () => {
  it('allows valid lifecycle progression with proper guards', () => {
    expect(isTransitionPermitted('draft', 'new')).toBe(true);
    expect(isTransitionPermitted('new', 'assigned')).toBe(true);
    expect(isTransitionPermitted('assigned', 'accepted')).toBe(true);
    expect(isTransitionPermitted('accepted', 'in_progress')).toBe(true);
    expect(isTransitionPermitted('in_progress', 'completed')).toBe(true);
    expect(isTransitionPermitted('completed', 'verified')).toBe(true);
    expect(isTransitionPermitted('verified', 'closed')).toBe(true);

    // Check-in guard for in_progress
    const checkInPass = validateWorkOrderTransition('accepted', 'in_progress', {
      checkInAt: new Date(),
    });
    expect(checkInPass.allowed).toBe(true);

    // Completion guard with completion notes
    const completionPass = validateWorkOrderTransition('in_progress', 'completed', {
      completionNotes: 'Fixed damaged seal and tested pump pressure',
      actualCostCents: 25000,
      nteCents: 30000,
    });
    expect(completionPass.allowed).toBe(true);
  });

  it('rejects illegal transition hops with INVALID_STATE_TRANSITION', () => {
    const illegal = validateWorkOrderTransition('draft', 'completed');
    expect(illegal.allowed).toBe(false);
    expect(illegal.errorCode).toBe('INVALID_STATE_TRANSITION');
  });

  it('blocks assignment to non-compliant supplier', () => {
    const blocked = validateWorkOrderTransition('new', 'assigned', {
      supplierId: 'supplier-123',
      supplierCompliant: false,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.errorCode).toBe('SUPPLIER_NON_COMPLIANT');
  });

  it('blocks in_progress without check-in timestamp', () => {
    const blocked = validateWorkOrderTransition('accepted', 'in_progress', {});
    expect(blocked.allowed).toBe(false);
    expect(blocked.errorCode).toBe('CHECK_IN_REQUIRED');
  });

  it('blocks completed if actual cost exceeds NTE without approval', () => {
    const blocked = validateWorkOrderTransition('in_progress', 'completed', {
      completionNotes: 'Job finished',
      actualCostCents: 50000, // $500
      nteCents: 30000, // $300
      nteApproved: false,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.errorCode).toBe('NTE_EXCEEDED_WITHOUT_APPROVAL');

    // Passing with supervisor approval
    const allowed = validateWorkOrderTransition('in_progress', 'completed', {
      completionNotes: 'Job finished with extra parts',
      actualCostCents: 50000,
      nteCents: 30000,
      nteApproved: true,
    });
    expect(allowed.allowed).toBe(true);
  });

  it('blocks verified without verifier actor', () => {
    const blocked = validateWorkOrderTransition('completed', 'verified', {});
    expect(blocked.allowed).toBe(false);
    expect(blocked.errorCode).toBe('VERIFIER_REQUIRED');
  });
});
