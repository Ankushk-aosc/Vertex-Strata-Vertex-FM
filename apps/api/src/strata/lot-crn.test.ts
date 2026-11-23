import { describe, expect, it } from 'vitest';
import { numericPocCrn } from './lot-crn';

describe('numericPocCrn (Luhn Checksum for CRN)', () => {
  it('generates a deterministic numeric CRN with a valid Luhn checksum', () => {
    const crn1 = numericPocCrn('12345', '1');
    expect(crn1).toMatch(/^123450001\d$/);

    const crn2 = numericPocCrn('12345', '2');
    expect(crn2).toMatch(/^123450002\d$/);
    expect(crn1).not.toBe(crn2);
  });

  it('pads lot numbers correctly to 4 digits', () => {
    const crn = numericPocCrn('999', '42');
    expect(crn.startsWith('9990042')).toBe(true);
    expect(crn).toHaveLength(8); // 3 (plan) + 4 (lot) + 1 (check digit)
  });

  it('produces known Luhn check digits', () => {
    const crn = numericPocCrn('100', '1'); // base = '1000001', sum = 4, check digit = 6
    expect(crn).toBe('10000016');
  });
});
