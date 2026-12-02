import { describe, expect, it } from 'vitest';
import { fundTotals, splitInstalments } from './strataFinanceMore';
import { unkeyedWriteError } from '../../features/finance/StrataFinanceMore';
import { ApiProblemError } from './vertexApi';

describe('payment plan instalments', () => {
  it('splits the balance into equal monthly parts that add up exactly, remainder on the last', () => {
    const plan = splitInstalments(100_00 + 1, 3, '2027-01-15');
    expect(plan.map((p) => p.dueDate)).toEqual(['2027-01-15', '2027-02-15', '2027-03-15']);
    expect(plan.map((p) => p.amountCents)).toEqual([3333, 3333, 3335]);
    expect(plan.reduce((n, p) => n + p.amountCents, 0)).toBe(10001);
  });

  it('keeps the day inside short months and caps the count at 1..24', () => {
    expect(splitInstalments(300, 3, '2027-01-31').map((p) => p.dueDate)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
    expect(splitInstalments(500, 40, '2027-01-01')).toHaveLength(24);
    expect(splitInstalments(500, 0, '2027-01-01')).toHaveLength(1);
  });
});

describe('budget totals', () => {
  it('sums the lines per fund in cents', () => {
    const m = (amountCents: number) => ({ amountCents, currency: 'AUD' });
    expect(fundTotals([{ fund: 'admin', amount: m(1000) }, { fund: 'admin', amount: m(250) }, { fund: 'capital_works', amount: m(5000) }])).toEqual({ admin: 1250, capital_works: 5000 });
  });
});

describe('errors for writes without an Idempotency-Key', () => {
  it('shows the API reason for a definite refusal, but never promises that a blind retry is safe', () => {
    expect(unkeyedWriteError(new ApiProblemError(409, { detail: 'invoice must be coded before submission' }), 'x')).toBe('invoice must be coded before submission');
    expect(unkeyedWriteError(new ApiProblemError(502, {}), 'x')).toMatch(/Reload this page and check/);
    expect(unkeyedWriteError(new TypeError('fetch failed'), 'x')).toMatch(/Reload this page and check/);
  });
});
