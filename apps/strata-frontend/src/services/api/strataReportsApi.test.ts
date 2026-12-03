// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchBankAccounts, missingInput, REPORTS, reportQuery, runReport } from './strataReportsApi';

const def = (key: string) => REPORTS.find((r) => r.key === key)!;

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
afterEach(() => vi.restoreAllMocks());

describe('strata reports API', () => {
  it('sends only the query keys each report schema accepts (the API rejects unknown keys)', () => {
    const all = { schemeId: 's1', lotId: 'l1', bankAccountId: 'b1', from: '2026-01-01', to: '', asAt: '2026-06-30', fiscalYear: '2026', period: '2026-05' };
    expect(reportQuery(def('levy-register'), all)).toEqual({ schemeId: 's1', from: '2026-01-01' });
    expect(reportQuery(def('owner-statement'), all)).toEqual({ lotId: 'l1', from: '2026-01-01' });
    expect(reportQuery(def('trial-balance'), all)).toEqual({ schemeId: 's1', asAt: '2026-06-30' });
    expect(reportQuery(def('budget-vs-actual'), all)).toEqual({ schemeId: 's1', fiscalYear: '2026' });
    expect(reportQuery(def('bank-reconciliation'), all)).toEqual({ bankAccountId: 'b1', period: '2026-05' });
  });

  it('says what is missing before a report can run', () => {
    expect(missingInput(def('owner-statement'), { schemeId: 's1' })).toBe('Choose a lot.');
    expect(missingInput(def('bank-reconciliation'), { schemeId: 's1', bankAccountId: 'b1', period: '' })).toBe('Choose a month.');
    expect(missingInput(def('levy-register'), { schemeId: 's1', from: '2026-02-01', to: '2026-01-01' })).toMatch(/From must not be after To/);
    expect(missingInput(def('trial-balance'), { schemeId: '' })).toBe('Choose a scheme.');
    expect(missingInput(def('trial-balance'), { schemeId: 's1' })).toBeNull();
  });

  it('runs a report as JSON on its own route', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ key: 'trial-balance', sections: [] }))));
    const r = await runReport(def('trial-balance'), { schemeId: 's1' });
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/strata/reports/trial-balance?schemeId=s1&format=json');
    expect(r.key).toBe('trial-balance');
  });

  it('turns a 403 into a permission error rather than an empty report', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ code: 'FORBIDDEN', detail: 'no' }), { status: 403 })));
    await expect(runReport(def('strata-roll'), { schemeId: 's1' })).rejects.toMatchObject({ status: 403 });
  });

  it('reads a scheme bank accounts', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ data: [{ id: 'b1', bank: 'NAB', bsb: '082-000', accountLast4: '1234' }] }))));
    expect(await fetchBankAccounts('s1')).toHaveLength(1);
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/strata/schemes/s1/bank-accounts');
  });
});
