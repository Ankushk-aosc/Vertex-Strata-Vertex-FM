import { describe, expect, it } from 'vitest';
import { plannedOccurrences } from '@vertex/domain-kit';
import { planLines } from '../domain/lifecycle';

describe('FM PPM & Lifecycle integration with domain-kit (VX-044, VX-047)', () => {
  it('generates 52-week occurrences with lead-day WO trigger dates', () => {
    const occs = plannedOccurrences('FREQ=MONTHLY;BYMONTHDAY=1', '2026-01-01', '2026-01-01', 7);
    expect(occs.length).toBe(12);
    expect(occs[0]).toEqual({ dueDate: '2026-01-01', generateOn: '2025-12-25' });
  });

  it('produces 10-year escalated replacement lines from asset attributes', () => {
    const lines = planLines(
      [{ assetId: 'a1', installYear: 2016, usefulLifeYears: 12, condition: 3, criticality: 4, replacementCostCents: 1_000_000 }],
      2026,
      300,
    );
    expect(lines.length).toBeGreaterThanOrEqual(1);
    expect(lines[0]!.year).toBe(2028);
    expect(lines[0]!.costCents).toBe(1_060_900);
  });
});
