// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  accountText,
  fetchJournals,
  fetchLevyRunNotices,
  fetchReceipts,
  fetchReconciliations,
  periodText,
  type Receipt,
  unallocatedCents,
} from './strataFinanceApi';

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
afterEach(() => vi.restoreAllMocks());

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

describe('Strata finance API', () => {
  it('reads a page of receipts for the scheme and passes the cursor for the next page', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ data: [{ id: 'r1' }], nextCursor: 'c2', hasMore: true }));
    await expect(fetchReceipts('s1')).resolves.toEqual({ data: [{ id: 'r1' }], nextCursor: 'c2' });
    expect(fetchMock.mock.calls[0]![0]).toBe('http://api.test/api/v1/strata/schemes/s1/payments?limit=50');
    fetchMock.mockResolvedValue(json({ data: [], nextCursor: null }));
    await fetchReceipts('s1', 'c2');
    expect(fetchMock.mock.calls[1]![0]).toBe('http://api.test/api/v1/strata/schemes/s1/payments?limit=50&cursor=c2');
  });

  it('reads journals, levy run notices and reconciliations from their own endpoints', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ data: [], notices: [{ id: 'n1' }] }));
    await fetchJournals('s1');
    await expect(fetchLevyRunNotices('run1')).resolves.toEqual([{ id: 'n1' }]);
    await fetchReconciliations('ba1');
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      'http://api.test/api/v1/strata/schemes/s1/journals?limit=50',
      'http://api.test/api/v1/strata/levy-runs/run1',
      'http://api.test/api/v1/strata/bank-accounts/ba1/reconciliations',
    ]);
  });

  it('fails instead of showing data when the API refuses', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ detail: 'nope' }), { status: 404 }));
    await expect(fetchReceipts('s1')).rejects.toThrow('nope');
  });
});

describe('finance display helpers', () => {
  it('owner credit is the unallocated part of a receipt, never negative', () => {
    const r = (amount: number, allocated: number) => ({ amount: { amountCents: amount, currency: 'AUD' }, allocated: { amountCents: allocated, currency: 'AUD' } }) as Receipt;
    expect(unallocatedCents(r(150000, 120000))).toBe(30000);
    expect(unallocatedCents(r(1000, 1000))).toBe(0);
    expect(unallocatedCents(r(1000, 1200))).toBe(0);
  });

  it('shows the bank account without the full number and the period as a month', () => {
    expect(accountText({ id: 'a', bank: 'Westpac', bsb: '032-000', accountLast4: '1234' })).toBe('Westpac · BSB 032-000 · ••••1234');
    expect(periodText('2026-11-01')).toBe('2026-11');
  });
});
