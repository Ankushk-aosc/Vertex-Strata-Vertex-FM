import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addDays, addMonths, daysBetween, divRoundHalfUp, luhnCheckDigit, luhnValid } from './index';

describe('divRoundHalfUp', () => {
  it('rounds half away from zero, exactly', () => {
    expect(divRoundHalfUp(5n, 2n)).toBe(3n);
    expect(divRoundHalfUp(4n, 2n)).toBe(2n);
    expect(divRoundHalfUp(7n, 3n)).toBe(2n);
    expect(divRoundHalfUp(-5n, 2n)).toBe(-3n);
    expect(() => divRoundHalfUp(1n, 0n)).toThrow(RangeError);
  });

  it('is within half a unit of the true quotient', () => {
    fc.assert(
      fc.property(fc.bigInt({ min: -(10n ** 15n), max: 10n ** 15n }), fc.bigInt({ min: 1n, max: 10n ** 6n }), (a, b) => {
        const q = divRoundHalfUp(a, b);
        const diff2 = (q * b - a) * 2n;
        return diff2 <= b && diff2 >= -b;
      }),
    );
  });
});

describe('Luhn', () => {
  it('matches the standard example and detects single-digit errors', () => {
    expect(luhnCheckDigit('7992739871')).toBe(3);
    expect(luhnValid('79927398713')).toBe(true);
    expect(luhnValid('79927398714')).toBe(false);
  });
});

describe('calendar dates', () => {
  it('adds months with end-of-month clamping, and days across months and leap years', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-07-01', 3)).toBe('2026-10-01');
    expect(addMonths('2026-10-01', 3)).toBe('2027-01-01');
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(daysBetween('2026-10-01', '2026-11-30')).toBe(60);
  });
});
