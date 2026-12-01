// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProblemError, answerLost, apiWriteErrorMessage } from './vertexApi';
import { centsFromText, dueDateOptions, journalLines, matchTransaction, openReceiptsFor, recordReceipt, runLevy } from './strataFinanceWrites';
import type { Receipt } from './strataFinanceApi';

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
afterEach(() => vi.restoreAllMocks());

describe('money typed by a person', () => {
  it('becomes whole cents without floating point', () => {
    expect(centsFromText('1250')).toBe(125_000);
    expect(centsFromText('$1,250.5')).toBe(125_050);
    expect(centsFromText('0.07')).toBe(7);
    expect(centsFromText('0.1')).toBe(10);
    expect(centsFromText('19.99')).toBe(1_999);
  });
  it('refuses what is not a positive amount with at most two decimals', () => {
    for (const bad of ['', '0', '0.00', '-5', '1.234', 'abc', '1e3', '12.']) expect(centsFromText(bad)).toBeNull();
  });
});

describe('manual journal lines', () => {
  const line = (accountCode: string, debit = '', credit = '') => ({ accountCode, debit, credit });
  it('are sent in cents when they balance', () => {
    const r = journalLines([line('5900', '12.50'), line('1000', '', '12.50'), line('', '', '')]);
    expect(r.problems).toEqual([]);
    expect(r.lines).toEqual([{ accountCode: '5900', debitCents: 1250 }, { accountCode: '1000', creditCents: 1250 }]);
  });
  it('name every problem: unbalanced, both sides, receivable accounts, too few lines', () => {
    expect(journalLines([line('5900', '10'), line('1000', '', '9.99')]).problems).toContain('Debits and credits must be equal.');
    expect(journalLines([line('5900', '10', '10'), line('1000', '', '10')]).problems.join(' ')).toContain('not both');
    expect(journalLines([line('1200', '', '10'), line('5900', '10')]).problems.join(' ')).toContain('1200');
    expect(journalLines([line('5900', '10')]).problems).toContain('A journal needs at least two lines.');
  });
});

describe('levy due dates', () => {
  it('one option per due date of the active schedules, admin and capital works added together', () => {
    const money = (c: number) => ({ amountCents: c, currency: 'AUD' });
    const o = dueDateOptions([
      { id: 's1', status: 'active', type: 'regular', instalments: [{ instalment: 2, dueDate: '2027-04-01', fund: 'admin', total: money(300) }, { instalment: 1, dueDate: '2027-01-01', fund: 'admin', total: money(100) }, { instalment: 1, dueDate: '2027-01-01', fund: 'capital_works', total: money(50) }] },
      { id: 's0', status: 'superseded', type: 'regular', instalments: [{ instalment: 1, dueDate: '2026-10-01', fund: 'admin', total: money(999) }] },
    ]);
    expect(o).toEqual([{ dueDate: '2027-01-01', totalCents: 150, currency: 'AUD' }, { dueDate: '2027-04-01', totalCents: 300, currency: 'AUD' }]);
  });
});

describe('writes carry an Idempotency-Key and the right body', () => {
  it('a receipt and a levy run send the key the caller holds', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ id: 'x' }), { status: 201 }));
    await recordReceipt({ schemeId: 's1', lotId: 'l1', amountCents: 12_345, receivedAt: '2026-12-01', method: 'manual' }, 'key-1');
    await runLevy('s1', '2027-01-01', 'key-2');
    const [u1, i1] = fetchMock.mock.calls[0]!;
    expect(u1).toBe('http://api.test/api/v1/strata/payments');
    expect((i1!.headers as Record<string, string>)['Idempotency-Key']).toBe('key-1');
    expect(JSON.parse(String(i1!.body))).toEqual({ schemeId: 's1', lotId: 'l1', amount: { amountCents: 12_345 }, receivedAt: '2026-12-01', method: 'manual' });
    expect((fetchMock.mock.calls[1]![1]!.headers as Record<string, string>)['Idempotency-Key']).toBe('key-2');
  });
  it('a match names the receipt or the lot', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{}', { status: 200 }));
    await matchTransaction('t1', { paymentId: 'p1' });
    expect(fetchMock.mock.calls[0]![0]).toBe('http://api.test/api/v1/strata/bank-transactions/t1/match');
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toEqual({ paymentId: 'p1' });
  });
  it('a refusal is shown with its field errors; a lost answer is retried with the same key', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ title: 'Validation failed', errors: [{ path: '/lines/0/accountCode', message: 'account 1200 moves only with charges' }] }), { status: 422 }));
    const err = await recordReceipt({ schemeId: 's', lotId: 'l', amountCents: 1, receivedAt: '2026-12-01', method: 'manual' }, 'k').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiProblemError);
    expect(apiWriteErrorMessage(err, 'x')).toBe('Validation failed: account 1200 moves only with charges');
    expect(answerLost(err)).toBe(false);
    expect(answerLost(new TypeError('Failed to fetch'))).toBe(true);
    expect(answerLost(new ApiProblemError(503))).toBe(true);
  });
});

describe('booked receipts a bank credit may match', () => {
  it('are the ones not yet seen on the bank, with the same amount', () => {
    const r = (id: string, cents: number, status: Receipt['status']) => ({ id, status, amount: { amountCents: cents, currency: 'AUD' } }) as Receipt;
    expect(openReceiptsFor([r('a', 500, 'succeeded'), r('b', 500, 'reconciled'), r('c', 501, 'succeeded'), r('d', 500, 'reversed')], 500).map((x) => x.id)).toEqual(['a']);
  });
});
