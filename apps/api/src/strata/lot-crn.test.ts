import { describe, expect, it } from 'vitest';
import {
  CrnGenerationError, type CrnProviderProfile, ProfiledLotCrn, numericPocCrn,
} from './lot-crn';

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

const testProfile: CrnProviderProfile = {
  id: 'synthetic-test-v1',
  minLength: 4,
  maxLength: 8,
  allowedCharacters: '0123456789ABC',
  prefix: 'A',
  checkDigitAlgorithm: 'none',
  uniquenessScope: 'scheme',
  leadingZeroHandling: 'preserve',
};

describe('ProfiledLotCrn', () => {
  const input = { tenantId: 'tenant', schemeId: 'scheme', registrationNo: 'registration', lotNumber: 'lot' };

  it('applies profile prefixes and exposes the declared uniqueness scope', () => {
    const generator = new ProfiledLotCrn(testProfile, { build: () => '001' });
    expect(generator.generate(input)).toBe('A001');
    expect(generator.profileId).toBe('synthetic-test-v1');
    expect(generator.uniquenessScope).toBe('scheme');
  });

  it('preserves a leading zero because references are strings', () => {
    const profile = { ...testProfile, prefix: '', leadingZeroHandling: 'preserve' as const };
    expect(new ProfiledLotCrn(profile, { build: () => '0001' }).generate(input)).toBe('0001');
  });

  it('enforces allowed characters, leading-zero policy and maximum length', () => {
    expect(() => new ProfiledLotCrn(testProfile, { build: () => 'Z12' }).generate(input))
      .toThrowError(expect.objectContaining({ code: 'CRN_CHARACTERS' }));
    expect(() => new ProfiledLotCrn({ ...testProfile, prefix: '', leadingZeroHandling: 'forbid' }, { build: () => '0001' }).generate(input))
      .toThrowError(expect.objectContaining({ code: 'CRN_LEADING_ZERO' }));
    expect(() => new ProfiledLotCrn(testProfile, { build: () => '12345678' }).generate(input))
      .toThrowError(expect.objectContaining({ code: 'CRN_LENGTH' }));
  });

  it('rejects invalid profiles and unregistered check-digit algorithms', () => {
    expect(() => new ProfiledLotCrn({ ...testProfile, allowedCharacters: '0012' }, { build: () => '001' }))
      .toThrowError(expect.objectContaining({ code: 'CRN_PROFILE_CHARACTERS' }));
    expect(() => new ProfiledLotCrn({ ...testProfile, checkDigitAlgorithm: 'unapproved' }, { build: () => '001' }))
      .toThrowError(expect.objectContaining({ code: 'CRN_ALGORITHM_UNAVAILABLE' }));
  });

  it('uses a registered provider check-digit algorithm without changing the interface', () => {
    const algorithms = new Map([['synthetic-v1', { id: 'synthetic-v1', calculate: () => 'C' }]]);
    const profile = { ...testProfile, checkDigitAlgorithm: 'synthetic-v1' };
    expect(new ProfiledLotCrn(profile, { build: () => '001' }, algorithms).generate(input)).toBe('A001C');
  });

  it('returns structured generation errors', () => {
    try {
      new ProfiledLotCrn(testProfile, { build: () => 'Z12' }).generate(input);
      throw new Error('Expected generation to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(CrnGenerationError);
      expect((error as CrnGenerationError).code).toBe('CRN_CHARACTERS');
    }
  });
});
