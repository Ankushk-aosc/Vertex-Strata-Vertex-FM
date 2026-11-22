import { describe, expect, it } from 'vitest';
import { cents } from './index';

describe('cents', () => {
  it('accepts safe integers', () => {
    expect(cents(12345)).toBe(12345);
    expect(cents(-50)).toBe(-50);
  });

  it('rejects fractional and unsafe values', () => {
    expect(() => cents(10.5)).toThrow(RangeError);
    expect(() => cents(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
    expect(() => cents(Number.NaN)).toThrow(RangeError);
  });
});
