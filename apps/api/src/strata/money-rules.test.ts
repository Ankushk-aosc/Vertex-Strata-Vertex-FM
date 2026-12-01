/** FIX-09 money rules that need no database: how a bank answer is read, and when a payment plan ends. */
import { describe, expect, it } from 'vitest';
import { planOutcome } from './arrears/arrears.service';
import { bankAnswer, bankPaymentKey } from './invoices/invoices.service';

describe('bank answers (payment batches)', () => {
  it('only a definite answer is accepted or rejected; anything that may have paid is unknown', () => {
    expect(bankAnswer(201, { id: 'bp1', status: 'accepted' })).toEqual({ id: 'bp1', status: 'accepted', reason: null });
    expect(bankAnswer(200, { id: 'bp1', status: 'rejected' }).status).toBe('rejected');
    expect(bankAnswer(422, { error: 'bad account' })).toMatchObject({ status: 'rejected', reason: 'bank returned 422: bad account' });
    for (const code of [408, 429, 500, 502, 503, 504]) expect(bankAnswer(code, null).status).toBe('unknown');
    expect(bankAnswer(201, { id: 'bp2', status: 'pending' }).status).toBe('unknown');
    expect(bankAnswer(201, null).status).toBe('unknown'); // unreadable body
  });

  it('the payment key is the same for the same batch, supplier and scheme, and differs otherwise', () => {
    expect(bankPaymentKey('b', 's', 'x')).toBe(bankPaymentKey('b', 's', 'x'));
    expect(bankPaymentKey('b', 's', 'x')).not.toBe(bankPaymentKey('b', 's', 'y'));
    expect(bankPaymentKey('b', 's', 'x')).not.toBe(bankPaymentKey('c', 's', 'x'));
  });
});

describe('payment plan outcome (arrears)', () => {
  const plan = [
    { dueDate: '2026-12-10', amountCents: 30_000 },
    { dueDate: '2027-01-10', amountCents: 30_000 },
  ];
  it('stays active while every instalment that has fallen due is covered', () => {
    expect(planOutcome(plan, 0, 60_000, '2026-12-10').status).toBe('active'); // due today: not missed yet
    expect(planOutcome(plan, 30_000, 30_000, '2026-12-20').status).toBe('active');
  });
  it('breaks the day after an instalment is due and not covered, counting instalments cumulatively', () => {
    expect(planOutcome(plan, 0, 60_000, '2026-12-11')).toMatchObject({ status: 'broken' });
    expect(planOutcome(plan, 30_000, 30_000, '2027-01-11').status).toBe('broken');
    expect(planOutcome(plan, 29_999, 30_001, '2026-12-11').status).toBe('broken'); // one cent short
  });
  it('completes when every instalment is paid or the lot owes nothing; order of instalments does not matter', () => {
    expect(planOutcome(plan, 60_000, 5_000, '2026-12-11').status).toBe('completed');
    expect(planOutcome(plan, 0, 0, '2027-02-01').status).toBe('completed');
    expect(planOutcome([...plan].reverse(), 0, 60_000, '2026-12-11').status).toBe('broken');
  });
});
