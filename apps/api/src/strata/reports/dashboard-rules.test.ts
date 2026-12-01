import { describe, expect, it } from 'vitest';
import { monthsEnding, schemeHealth } from './strata-reports.service';

describe('FE-06 dashboard rules', () => {
  it('rates scheme health by the share of lots in arrears', () => {
    expect(schemeHealth(0, 0)).toBe('healthy');
    expect(schemeHealth(5, 100)).toBe('healthy');
    expect(schemeHealth(6, 100)).toBe('attention');
    expect(schemeHealth(15, 100)).toBe('attention');
    expect(schemeHealth(16, 100)).toBe('critical');
  });

  it('lists the months ending with the as-at month, across a year end', () => {
    expect(monthsEnding('2026-02-14', 4)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
    expect(monthsEnding('2026-12-01', 24)).toHaveLength(24);
  });
});
