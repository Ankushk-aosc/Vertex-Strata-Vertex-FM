import { describe, expect, it } from 'vitest';
import { DEFAULT_ARREARS_LEVELS, previousMonth, targetArrearsLevel } from './arrears.service';

describe('Strata arrears level computation (VX-025, BR-ST-08)', () => {
  it('uses the documented thresholds: L1 at 14, L2 at 35, L3 at 60 days overdue', () => {
    const big = 100_000; // above every minimum balance
    expect(targetArrearsLevel(0, big, DEFAULT_ARREARS_LEVELS)).toBe(0);
    expect(targetArrearsLevel(13, big, DEFAULT_ARREARS_LEVELS)).toBe(0);
    expect(targetArrearsLevel(14, big, DEFAULT_ARREARS_LEVELS)).toBe(1);
    expect(targetArrearsLevel(34, big, DEFAULT_ARREARS_LEVELS)).toBe(1);
    expect(targetArrearsLevel(35, big, DEFAULT_ARREARS_LEVELS)).toBe(2);
    expect(targetArrearsLevel(59, big, DEFAULT_ARREARS_LEVELS)).toBe(2);
    expect(targetArrearsLevel(60, big, DEFAULT_ARREARS_LEVELS)).toBe(3);
  });

  it('applies the minimum balance of each level ($10, $10, $500)', () => {
    expect(targetArrearsLevel(90, 999, DEFAULT_ARREARS_LEVELS)).toBe(0); // under $10: no level at all
    expect(targetArrearsLevel(90, 1_000, DEFAULT_ARREARS_LEVELS)).toBe(2); // L3 needs $500
    expect(targetArrearsLevel(90, 49_999, DEFAULT_ARREARS_LEVELS)).toBe(2);
    expect(targetArrearsLevel(90, 50_000, DEFAULT_ARREARS_LEVELS)).toBe(3);
  });

  it('has no default fee (the docs only charge a fee when one is configured)', () => {
    expect(DEFAULT_ARREARS_LEVELS.map((l) => l.feeCents)).toEqual([0, 0, 0]);
    expect(DEFAULT_ARREARS_LEVELS.map((l) => l.action)).toEqual(['notice', 'notice_and_task', 'eligible_for_referral']);
  });

  it('finds the previous calendar month, across years and leap years', () => {
    expect(previousMonth('2026-11-26')).toEqual({ start: '2026-10-01', end: '2026-10-31' });
    expect(previousMonth('2026-01-01')).toEqual({ start: '2025-12-01', end: '2025-12-31' });
    expect(previousMonth('2028-03-15')).toEqual({ start: '2028-02-01', end: '2028-02-29' });
  });
});
