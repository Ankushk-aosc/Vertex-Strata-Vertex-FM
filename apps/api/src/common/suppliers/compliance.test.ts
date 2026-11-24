/** BR-SUP-01 / BR-FM-07 unit level: required types per context, verified + unexpired + cover, 30-day expiring. */
import { describe, expect, it } from 'vitest';
import { type ComplianceTypeDef, evaluateCompliance } from './compliance';

const types: ComplianceTypeDef[] = [
  { id: 'pl', code: 'PUBLIC_LIABILITY', requiresExpiry: true, minCoverCents: 2_000_000_000, appliesToTrades: null, appliesToPropertyFlags: null },
  { id: 'lic', code: 'TRADE_LICENCE', requiresExpiry: true, minCoverCents: null, appliesToTrades: ['electrical'], appliesToPropertyFlags: null },
  { id: 'wwc', code: 'WORKING_WITH_CHILDREN', requiresExpiry: true, minCoverCents: null, appliesToTrades: null, appliesToPropertyFlags: ['child_safe'] },
  { id: 'swms', code: 'SWMS', requiresExpiry: false, minCoverCents: null, appliesToTrades: null, appliesToPropertyFlags: null },
];
const ok = (typeId: string, expiryDate: string | null = '2027-12-31', coverCents: number | null = null) => ({ typeId, status: 'verified' as const, expiryDate, coverCents });
const base = [ok('pl', '2027-12-31', 2_000_000_000), ok('lic'), ok('swms', null)];
const ctx = (over: Partial<{ trades: string[]; propertyFlags: string[]; date: string }> = {}) => ({ trades: ['electrical'], propertyFlags: [], date: '2026-11-25', ...over });

describe('evaluateCompliance', () => {
  it('compliant when every required type has a verified, unexpired record with enough cover', () => {
    expect(evaluateCompliance(types, base, ctx())).toMatchObject({ status: 'compliant', required: ['PUBLIC_LIABILITY', 'TRADE_LICENCE', 'SWMS'], missing: [] });
  });

  it('FT-FM-13 logic: expired insurance → non_compliant', () => {
    const r = evaluateCompliance(types, [ok('pl', '2026-11-24', 2_000_000_000), ok('lic'), ok('swms', null)], ctx());
    expect(r).toMatchObject({ status: 'non_compliant', missing: ['PUBLIC_LIABILITY'] });
  });

  it('FT-FM-14 logic: WWC is required only at child_safe properties', () => {
    expect(evaluateCompliance(types, base, ctx({ propertyFlags: ['child_safe'] }))).toMatchObject({ status: 'non_compliant', missing: ['WORKING_WITH_CHILDREN'] });
    expect(evaluateCompliance(types, base, ctx({ propertyFlags: ['aged_care'] })).status).toBe('compliant');
    expect(evaluateCompliance(types, [...base, ok('wwc')], ctx({ propertyFlags: ['child_safe'] })).status).toBe('compliant');
  });

  it('expiring at ≤ 30 days; pending, rejected or under-covered records do not count; trade-specific types', () => {
    expect(evaluateCompliance(types, [ok('pl', '2026-12-25', 2_000_000_000), ok('lic'), ok('swms', null)], ctx())).toMatchObject({ status: 'expiring', expiringSoon: ['PUBLIC_LIABILITY'] });
    expect(evaluateCompliance(types, [ok('pl', '2026-12-26', 2_000_000_000), ok('lic'), ok('swms', null)], ctx()).status).toBe('compliant');
    expect(evaluateCompliance(types, [{ ...ok('pl', '2027-12-31', 2_000_000_000), status: 'pending_review' }, ok('lic'), ok('swms', null)], ctx()).status).toBe('non_compliant');
    expect(evaluateCompliance(types, [ok('pl', '2027-12-31', 1_000_000_000), ok('lic'), ok('swms', null)], ctx()).missing).toEqual(['PUBLIC_LIABILITY']);
    expect(evaluateCompliance(types, [ok('pl', '2027-12-31', 2_000_000_000), ok('swms', null)], ctx({ trades: ['cleaning'] })).status).toBe('compliant');
  });
});
