/**
 * BACKEND_AUDIT M8: the Strata Reports screen on the real API shape (financial-reports.service.ts, OPENAPI
 * StrataReport): the report picker (Aged Debtors first), each report's own parameters in the request, sections,
 * totals and notes, money in the report currency, the API's CSV download, the owner-statement lot picker, the
 * API error, the empty state, and axe.
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { apiPath, fakeAuth, jsonFetch, meFixture, ok, renderProduct } from '@vertex/web-platform/testing';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strataProduct } from './product';

const session = () => fakeAuth({ accessToken: 'tok', expired: false });
const PERMS = ['strata.scheme.read', 'strata.report.run'];
const noSerious = async (el: Element) => {
  const res = await axe.run(el, { rules: { 'color-contrast': { enabled: false } } });
  expect(res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
};
const SCHEMES = { data: [{ id: 's1', name: 'Harbour View', registrationNo: 'SP 100' }], nextCursor: null };
const base = { schemeId: 's1', schemeName: 'Harbour View', registrationNo: 'SP 100', address: '', currency: 'NZD', printedAt: '2026-11-28' };
const TB = {
  ...base,
  key: 'trial-balance',
  title: 'Trial balance',
  parameters: { asAt: '2026-11-28' },
  columns: [
    { key: 'code', label: 'Account', kind: 'text' },
    { key: 'account', label: 'Name', kind: 'text' },
    { key: 'debit', label: 'Debit', kind: 'money' },
    { key: 'credit', label: 'Credit', kind: 'money' },
  ],
  sections: [{ title: null, rows: [{ code: '1000', account: 'Trust bank', debit: 1_250_000, credit: 0 }, { code: '4000', account: 'Levy income', debit: 0, credit: 1_250_000 }], total: null }],
  total: { code: null, account: null, debit: 1_250_000, credit: 1_250_000 },
  notes: ['Total debits equal total credits.'],
};
const STATEMENT = { ...TB, key: 'owner-statement', title: 'Owner statement', parameters: { lot: '2', owner: 'Olive Owner', paymentReference: '1000028' }, sections: [{ title: null, rows: [], total: null }], total: null, notes: ['Pay using the payment reference 1000028.'] };

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('BACKEND_AUDIT M8: Reports screen', () => {
  it('picks a report, sends its parameters, shows rows, totals and notes, and downloads the API’s CSV', async () => {
    const asked: string[] = [];
    const created: Blob[] = [];
    const origCreate = URL.createObjectURL;
    URL.createObjectURL = ((b: Blob) => (created.push(b), 'blob:test')) as typeof URL.createObjectURL;
    URL.revokeObjectURL = () => undefined;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const api = jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url.startsWith('/strata/reports/trial-balance')) {
        asked.push(url);
        if (url.includes('format=csv')) return new Response('row_type,section,code\nrow,,1000\n', { headers: { 'content-type': 'text/csv' } });
        return ok(TB);
      }
      if (url.startsWith('/strata/reports/aged-debtors')) return new Response(JSON.stringify({ title: 'not in this test', status: 503 }), { status: 503, headers: { 'content-type': 'application/problem+json' } });
      return new Response(null, { status: 404 });
    });
    try {
      const { container } = renderProduct(strataProduct, '/app/strata/reports', session(), api);
      expect(await screen.findByRole('heading', { name: 'Aged Debtors' })).toBeTruthy(); // the first report
      fireEvent.change(screen.getByRole('combobox', { name: 'Report' }), { target: { value: 'trial-balance' } });
      const region = await screen.findByRole('region', { name: 'Trial balance' });
      expect(asked[0]).toBe('/strata/reports/trial-balance?schemeId=s1&format=json');
      expect(within(region).getByText('Levy income')).toBeTruthy();
      expect(within(region).getAllByText(/^NZD\s12,500\.00$/).length).toBeGreaterThanOrEqual(3); // rows and the grand total, in the report currency
      expect(within(region).getByRole('list', { name: 'Report notes' }).textContent).toContain('Total debits equal total credits.');
      await noSerious(container);

      fireEvent.change(screen.getByLabelText('As at'), { target: { value: '2026-06-30' } });
      await waitFor(() => expect(asked).toContain('/strata/reports/trial-balance?schemeId=s1&asAt=2026-06-30&format=json'));
      fireEvent.click(await screen.findByRole('button', { name: 'CSV' }));
      await waitFor(() => expect(created).toHaveLength(1));
      expect(asked).toContain('/strata/reports/trial-balance?schemeId=s1&asAt=2026-06-30&format=csv');
    } finally {
      URL.createObjectURL = origCreate;
    }
  });

  it('owner statement: picks the lot; bank reconciliation: shows the API error; a scheme without lots is empty', async () => {
    const asked: string[] = [];
    let lots = [{ id: 'l1', lotNumber: '1', unitLabel: 'Unit 1' }, { id: 'l2', lotNumber: '2', unitLabel: null }];
    const api = jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/schemes/s1/lots') return ok({ data: lots, nextCursor: null });
      if (url === '/strata/schemes/s1/bank-accounts') return ok({ data: [{ id: 'b1', bank: 'NAB', bsb: '083-000', accountLast4: '1234' }] });
      if (url.startsWith('/strata/reports/owner-statement')) {
        asked.push(url);
        return ok(STATEMENT);
      }
      if (url.startsWith('/strata/reports/bank-reconciliation')) return new Response(JSON.stringify({ title: 'Not found', status: 404, detail: 'No reconciliation for that month yet: build it on the Banking screen first' }), { status: 404, headers: { 'content-type': 'application/problem+json' } });
      if (url.startsWith('/strata/reports/aged-debtors')) return new Response(null, { status: 503 });
      return new Response(null, { status: 404 });
    });
    renderProduct(strataProduct, '/app/strata/reports', session(), api);
    const picker = await screen.findByRole('combobox', { name: 'Report' });
    fireEvent.change(picker, { target: { value: 'owner-statement' } });
    await screen.findByRole('region', { name: 'Owner statement' });
    expect(asked[0]).toBe('/strata/reports/owner-statement?lotId=l1&format=json');
    fireEvent.change(screen.getByRole('combobox', { name: 'Lot' }), { target: { value: 'l2' } });
    await waitFor(() => expect(asked).toContain('/strata/reports/owner-statement?lotId=l2&format=json'));
    expect(screen.getByText(/Payment Reference: 1000028/)).toBeTruthy();
    expect(screen.getByText('Nothing to show')).toBeTruthy();

    fireEvent.change(picker, { target: { value: 'bank-reconciliation' } });
    expect(await screen.findByText('No reconciliation for that month yet: build it on the Banking screen first')).toBeTruthy();
    expect(screen.getByLabelText('Month')).toBeTruthy();
    cleanup();

    lots = [];
    renderProduct(strataProduct, '/app/strata/reports', session(), api);
    fireEvent.change(await screen.findByRole('combobox', { name: 'Report' }), { target: { value: 'owner-statement' } });
    expect(await screen.findByText('This scheme has no lots')).toBeTruthy();
  });

  it('is not shown without strata.report.run', async () => {
    renderProduct(strataProduct, '/app/strata/reports', session(), jsonFetch((req) => (apiPath(req) === '/me' ? ok(meFixture(['strata'], ['strata.scheme.read'])) : ok({ data: [] }))));
    expect(await screen.findByText('We couldn’t find that page')).toBeTruthy();
  });
});
