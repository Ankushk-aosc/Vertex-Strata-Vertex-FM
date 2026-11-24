import { describe, expect, it } from 'vitest';
import type { AppConfig } from '../config';
import { ConfiguredLotCrn } from './strata-runtime.module';

const input = {
  tenantId: '00000000-0000-0000-0000-000000000001',
  schemeId: '00000000-0000-0000-0000-000000000002',
  registrationNo: 'CTS 12345',
  lotNumber: '1',
};

describe('ConfiguredLotCrn production gate', () => {
  it('keeps the existing POC selector working outside production', () => {
    const generator = new ConfiguredLotCrn({ NODE_ENV: 'development', STRATA_CRN_PROFILE: 'numeric-luhn-poc' } as AppConfig);
    expect(generator.generate(input)).toBe('1234500013');
    expect(generator.profileId).toBe('numeric-luhn-poc-v1');
  });

  it('rejects the POC selector in production', () => {
    const generator = new ConfiguredLotCrn({ NODE_ENV: 'production', STRATA_CRN_PROFILE: 'numeric-luhn-poc' } as AppConfig);
    expect(() => generator.generate(input)).toThrowError(expect.objectContaining({ code: 'CRN_UNAVAILABLE', status: 503 }));
  });

  it('rejects an unavailable provider profile', () => {
    const generator = new ConfiguredLotCrn({ NODE_ENV: 'development', STRATA_CRN_PROFILE: 'provider-profile-v1' } as AppConfig);
    expect(() => generator.generate(input)).toThrowError(expect.objectContaining({ code: 'CRN_UNAVAILABLE', status: 503 }));
  });
});
