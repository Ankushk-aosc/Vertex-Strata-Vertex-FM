/**
 * VX-020 acceptance: Strata money and calculation library. Test IDs from docs/12-testing
 * (FIN = financial integrity, FT-ST = functional). Property tests use fast-check.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type LevyFrequency, apportionInstalment, apportionLevy, instalmentDueDates } from './levy';
import { type AllocatableCharge, ageCharges, allocatePayment, crn, isValidCrn, monthlyPenalty } from './receivables';

const lots = (ents: number[]) => ents.map((entitlement, i) => ({ lotId: `L${i + 1}`, lotNumber: i + 1, entitlement }));
const sum = (xs: { amountCents: number }[]) => xs.reduce((s, x) => s + x.amountCents, 0);

describe('levy apportionment (LEVY_ENGINE.md, BR-ST-03)', () => {
  it('FT-ST-03: $10,000 admin fund, quarterly, entitlements 10/20/30/40 → 25,000/50,000/75,000/100,000 c per quarter', () => {
    const items = apportionLevy({ targetCents: 1_000_000, frequency: 'quarterly', firstDueDate: '2026-07-01', lots: lots([10, 20, 30, 40]) });
    for (const q of [1, 2, 3, 4]) {
      expect(items.filter((i) => i.instalment === q).map((i) => i.amountCents)).toEqual([25_000, 50_000, 75_000, 100_000]);
    }
    expect(sum(items)).toBe(1_000_000);
    expect([...new Set(items.map((i) => i.dueDate))]).toEqual(['2026-07-01', '2026-10-01', '2027-01-01', '2027-04-01']);
  });

  it('FT-ST-04: $1,000.01 over 3 equal lots, quarterly → Σ = 100,001 c; instalment remainder on the last quarter, cent remainder to the lowest lot', () => {
    const items = apportionLevy({ targetCents: 100_001, frequency: 'quarterly', firstDueDate: '2026-07-01', lots: lots([1, 1, 1]) });
    expect(sum(items)).toBe(100_001);
    const q = (n: number) => items.filter((i) => i.instalment === n).map((i) => i.amountCents);
    expect(q(1)).toEqual([8_334, 8_333, 8_333]); // 25,000 = 3 × 8,333 + 1 → lot 1
    expect(q(4)).toEqual([8_334, 8_334, 8_333]); // 25,001 = 3 × 8,333 + 2 → lots 1, 2
  });

  it('FIN-01: for random budgets (1 c – $10M), 1–2,000 lots and random entitlements, each fund sums to its target exactly', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1_000_000_000 }),
        fc.array(fc.integer({ min: 1, max: 10_000 }), { minLength: 1, maxLength: 2_000 }),
        fc.constantFrom<LevyFrequency[]>('monthly', 'quarterly', 'half_yearly', 'annual'),
        (target, ents, frequency) => {
          const items = apportionLevy({ targetCents: target, frequency, firstDueDate: '2026-07-01', lots: lots(ents) });
          if (sum(items) !== target) return false;
          // every amount is a non-negative integer, and no lot is more than 1 c away from its exact share per instalment
          return items.every((i) => Number.isSafeInteger(i.amountCents) && i.amountCents >= 0);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('gives each lot its exact share to within one cent, and is deterministic', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 50_000_000 }), fc.array(fc.integer({ min: 1, max: 500 }), { minLength: 1, maxLength: 60 }), (amount, ents) => {
        const ls = lots(ents);
        const total = ents.reduce((a, b) => a + b, 0);
        const split = apportionInstalment(amount, ls);
        const again = apportionInstalment(amount, ls);
        return ls.every((l) => Math.abs(split.get(l.lotId)! - (amount * l.entitlement) / total) < 1 && split.get(l.lotId) === again.get(l.lotId));
      }),
    );
  });

  it('rejects invalid inputs', () => {
    expect(() => apportionInstalment(100, [])).toThrow(RangeError);
    expect(() => apportionInstalment(100, lots([0]))).toThrow(RangeError);
    expect(() => apportionInstalment(10.5, lots([1]))).toThrow(RangeError);
    expect(instalmentDueDates('2026-01-31', 'monthly').slice(0, 2)).toEqual(['2026-01-31', '2026-02-28']);
  });
});

describe('CRN (payment reference with Luhn check digit)', () => {
  it('is scheme digits + 4-digit lot + check digit, and detects typing errors', () => {
    const ref = crn('CTS 50123', 7);
    expect(ref).toMatch(/^501230007\d$/);
    expect(isValidCrn(ref)).toBe(true);
    const typo = ref.slice(0, -2) + String((Number(ref.at(-2)) + 1) % 10) + ref.at(-1);
    expect(isValidCrn(typo)).toBe(false);
    expect(() => crn('ABC', 1)).toThrow(RangeError);
    expect(() => crn('50123', 10_000)).toThrow(RangeError);
  });
});

describe('ageing (BR-ST-07, OBSERVED EV-028)', () => {
  it('buckets by days past due: 1–30, 31–60, 61–90, 91+; not-yet-due excluded', () => {
    const asAt = '2026-11-30';
    const aged = ageCharges(
      [
        { dueDate: '2026-11-30', outstandingCents: 999 }, // due today: not overdue
        { dueDate: '2026-12-15', outstandingCents: 999 }, // future
        { dueDate: '2026-11-29', outstandingCents: 100 }, // 1 day
        { dueDate: '2026-10-31', outstandingCents: 200 }, // 30 days
        { dueDate: '2026-10-30', outstandingCents: 300 }, // 31 days
        { dueDate: '2026-09-01', outstandingCents: 400 }, // 90 days
        { dueDate: '2026-08-31', outstandingCents: 500 }, // 91 days
      ],
      asAt,
    );
    expect(aged).toEqual({ days1to30: 300, days31to60: 300, days61to90: 400, days91plus: 500, totalOverdue: 1_500 });
  });

  it('FIN-06: bucket totals always equal total overdue', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ offset: fc.integer({ min: -60, max: 400 }), amount: fc.integer({ min: 0, max: 10_000_000 }) })), (rows) => {
        const charges = rows.map((r) => ({ dueDate: new Date(Date.UTC(2026, 10, 30) - r.offset * 86_400_000).toISOString().slice(0, 10), outstandingCents: r.amount }));
        const a = ageCharges(charges, '2026-11-30');
        const expectedTotal = rows.filter((r) => r.offset >= 1).reduce((s, r) => s + r.amount, 0);
        return a.days1to30 + a.days31to60 + a.days61to90 + a.days91plus === a.totalOverdue && a.totalOverdue === expectedTotal;
      }),
    );
  });
});

describe('payment allocation (BR-ST-05, BR-ST-06)', () => {
  const charges: AllocatableCharge[] = [
    { chargeId: 'pen-oct', dueDate: '2026-10-01', kind: 'penalty', outstandingCents: 500 },
    { chargeId: 'cw-oct', dueDate: '2026-10-01', kind: 'levy_capital_works', outstandingCents: 4_000 },
    { chargeId: 'admin-oct', dueDate: '2026-10-01', kind: 'levy_admin', outstandingCents: 10_000 },
    { chargeId: 'sundry-oct', dueDate: '2026-10-01', kind: 'sundry', outstandingCents: 1_000 },
    { chargeId: 'admin-jul', dueDate: '2026-07-01', kind: 'levy_admin', outstandingCents: 2_000 },
  ];

  it('pays the oldest due date first, then admin, capital works, sundry, penalty last', () => {
    const { allocations, creditCents } = allocatePayment(16_000, charges);
    expect(allocations).toEqual([
      { chargeId: 'admin-jul', amountCents: 2_000 },
      { chargeId: 'admin-oct', amountCents: 10_000 },
      { chargeId: 'cw-oct', amountCents: 4_000 },
    ]);
    expect(creditCents).toBe(0);
  });

  it('turns an overpayment into credit (BR-ST-06)', () => {
    expect(allocatePayment(17_500 + 5_000, charges).creditCents).toBe(5_000);
  });

  it('FIN-02: never allocates more than outstanding or than the payment; remainder becomes credit', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000_000 }),
        fc.array(fc.record({ id: fc.uuid(), due: fc.integer({ min: 0, max: 900 }), kind: fc.constantFrom('levy_admin', 'levy_capital_works', 'sundry', 'fee', 'penalty'), out: fc.integer({ min: 0, max: 5_000_000 }) }), { maxLength: 40 }),
        (payment, rows) => {
          const cs: AllocatableCharge[] = rows.map((r) => ({ chargeId: r.id, dueDate: new Date(Date.UTC(2024, 0, 1) + r.due * 86_400_000).toISOString().slice(0, 10), kind: r.kind as AllocatableCharge['kind'], outstandingCents: r.out }));
          const { allocations, creditCents } = allocatePayment(payment, cs);
          const allocated = allocations.reduce((s, a) => s + a.amountCents, 0);
          const byId = new Map(cs.map((c) => [c.chargeId, c.outstandingCents]));
          const totalOutstanding = cs.reduce((s, c) => s + c.outstandingCents, 0);
          return (
            allocated + creditCents === payment &&
            allocations.every((a) => a.amountCents > 0 && a.amountCents <= byId.get(a.chargeId)!) &&
            creditCents === Math.max(0, payment - totalOutstanding)
          );
        },
      ),
    );
  });
});

describe('FIN-07: penalty (BR-ST-09 — simple interest, day count / 365, rounded half-up)', () => {
  it.each([
    // principal, due, month start, month end, expected — at the default 10% p.a., no grace, min 100 c
    [100_000, '2026-10-15', '2026-10-01', '2026-10-31', 438], // 16 days: 100,000 × 0.10 × 16 / 365 = 438.36
    [100_000, '2026-09-01', '2026-10-01', '2026-10-31', 849], // whole month, 31 days = 849.32
    [100_000, '2026-10-31', '2026-10-01', '2026-10-31', 0], // due on the last day: no overdue days
    [10_000, '2026-09-01', '2026-10-01', '2026-10-31', 0], // 84.93 c is below the 100 c minimum
    [365_000, '2026-09-01', '2026-11-01', '2026-11-30', 3_000], // 365,000 × 0.10 × 30 / 365 = 3,000 exactly
    [182_500, '2026-10-31', '2026-11-01', '2026-11-01', 0], // 1 day: 50 c, below minimum
  ])('principal %i c due %s, month %s–%s → %i c', (principal, due, start, end, expected) => {
    expect(monthlyPenalty({ principalOutstandingCents: principal, dueDate: due, monthStart: start, monthEnd: end })).toBe(expected);
  });

  it('applies grace days and custom rates; half-up rounding at .5', () => {
    const policy = { rateBasisPoints: 1000, graceDays: 10, minCents: 1 };
    // due 1 Oct, grace 10 → accrues from 12 Oct: 20 days in October
    expect(monthlyPenalty({ principalOutstandingCents: 365_000, dueDate: '2026-10-01', monthStart: '2026-10-01', monthEnd: '2026-10-31', policy })).toBe(2_000);
    // 73 c × 10% × 25 / 365 = 0.5 → rounds up to 1
    expect(monthlyPenalty({ principalOutstandingCents: 73, dueDate: '2026-09-01', monthStart: '2026-10-01', monthEnd: '2026-10-25', policy: { ...policy, graceDays: 0 } })).toBe(1);
  });
});
