import { describe, expect, it } from 'vitest';
import { DEFAULT_APPROVAL_THRESHOLDS, ROUTE_ROLES, approvalRoute, fiscalYearOf } from './invoices.service';

describe('Supplier invoice approval routing (VX-026, BR-ST-14)', () => {
  it('routes > $5,000 to the committee and > $1,000 to the strata manager (FT-ST-17/18)', () => {
    expect(approvalRoute(300_000, false)).toBe('manager');
    expect(approvalRoute(600_000, false)).toBe('committee');
    expect(approvalRoute(600_000, true)).toBe('committee'); // a work order does not lift the committee requirement
    expect(approvalRoute(500_000, false)).toBe('manager'); // "more than" $5,000
    expect(approvalRoute(100_001, true)).toBe('manager');
  });

  it('auto-approves at or below $1,000 only with an approved work order; otherwise staff approve', () => {
    expect(approvalRoute(100_000, true)).toBe('auto');
    expect(approvalRoute(100_000, false)).toBe('staff');
    expect(approvalRoute(5_000, false)).toBe('staff');
  });

  it('honours per-scheme thresholds', () => {
    const t = { staffThresholdCents: 50_000, committeeThresholdCents: 200_000 };
    expect(approvalRoute(60_000, false, t)).toBe('manager');
    expect(approvalRoute(250_000, false, t)).toBe('committee');
    expect(DEFAULT_APPROVAL_THRESHOLDS).toEqual({ staffThresholdCents: 100_000, committeeThresholdCents: 500_000 });
  });

  it('maps each route to its approver roles', () => {
    expect(ROUTE_ROLES).toEqual({ staff: ['strata_manager', 'strata_accountant'], manager: ['strata_manager'], committee: ['committee_member'] });
  });
});

describe('fiscalYearOf', () => {
  it('uses the fiscal-year convention of budgets (FY N starts N-<start month>-01)', () => {
    expect(fiscalYearOf('2026-11-20', 7)).toEqual({ year: 2026, start: '2026-07-01', end: '2027-06-30' });
    expect(fiscalYearOf('2026-03-01', 7)).toEqual({ year: 2025, start: '2025-07-01', end: '2026-06-30' });
    expect(fiscalYearOf('2026-03-01', 1)).toEqual({ year: 2026, start: '2026-01-01', end: '2026-12-31' });
    expect(fiscalYearOf('2028-01-15', 3)).toEqual({ year: 2027, start: '2027-03-01', end: '2028-02-29' });
  });
});
