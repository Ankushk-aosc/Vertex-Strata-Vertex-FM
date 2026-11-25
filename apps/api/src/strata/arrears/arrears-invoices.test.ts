import { describe, expect, it } from 'vitest';
import { DEFAULT_ARREARS_LEVELS, targetArrearsLevel } from './arrears.service';

describe('Strata arrears level computation (VX-025)', () => {
  it('computes L0..L3 thresholds from days overdue', () => {
    expect(targetArrearsLevel(0, DEFAULT_ARREARS_LEVELS)).toBe(0);
    expect(targetArrearsLevel(6, DEFAULT_ARREARS_LEVELS)).toBe(0);
    expect(targetArrearsLevel(7, DEFAULT_ARREARS_LEVELS)).toBe(1);
    expect(targetArrearsLevel(21, DEFAULT_ARREARS_LEVELS)).toBe(2);
    expect(targetArrearsLevel(45, DEFAULT_ARREARS_LEVELS)).toBe(3);
  });
});
