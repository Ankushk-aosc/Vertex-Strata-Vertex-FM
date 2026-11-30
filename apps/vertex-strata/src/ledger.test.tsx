/**
 * VX-063: component tests for the Ledger screen (trial balance and lot ledger). Each checks real API data rendering,
 * the exact requests sent, the empty and error states, the permission gate and accessibility (axe).
 */
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { fakeAuth, jsonFetch, meFixture, ok, renderProduct, apiPath } from '@vertex/web-platform/testing';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { strataProduct } from './product';

const session = () => fakeAuth({ accessToken: 'tok', expired: false });
const PERMS = ['strata.scheme.read', 'strata.ledger.read'];
const SCHEMES = { data: [{ id: 's1', name: 'Harbour View', registrationNo: 'SP-100' }], nextCursor: null };
const AUD = (amountCents: number) => ({ amountCents, currency: 'AUD' });
const TB = {
  schemeId: 's1',
  asAt: null,
  accounts: [
    { code: '1000', name: 'Cash at bank', type: 'asset', debitCents: 150_000, creditCents: 0 },
    { code: '4000', name: 'Levy income', type: 'income', debitCents: 0, creditCents: 150_000 },
  ],
  totalDebitCents: 150_000,
  totalCreditCents: 150_000,
  balanced: true,
};
const LEDGER = {
  lotId: 'l1',
  openingBalance: AUD(0),
  closingBalance: AUD(20_000),
  lines: [
    { date: '2026-07-01', type: 'levy', fund: 'admin', description: 'Q1 admin levy', debit: AUD(50_000), credit: AUD(0), runningBalance: AUD(50_000) },
    { date: '2026-07-10', type: 'receipt', fund: 'admin', description: 'Payment', debit: AUD(0), credit: AUD(30_000), runningBalance: AUD(20_000) },
  ],
};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const noSerious = async (el: Element) => {
  const res = await axe.run(el, { rules: { 'color-contrast': { enabled: false } } });
  expect(res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
};

afterEach(cleanup);

describe('VX-063: Ledger screen', () => {
  it('shows the scheme trial balance and the first lot ledger from the API, and refetches with the chosen filters', async () => {
    const requested: string[] = [];
    const api = jsonFetch((req) => {
      const url = apiPath(req);
      requested.push(url);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url.startsWith('/strata/schemes/s1/trial-balance')) return ok(TB);
      if (url === '/strata/schemes/s1/lots') return ok({ data: [{ id: 'l1', lotNumber: '1', unitLabel: 'Unit 1' }, { id: 'l2', lotNumber: '2' }] });
      if (url.startsWith('/strata/lots/l1/ledger') || url.startsWith('/strata/lots/l2/ledger')) return ok(LEDGER);
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(strataProduct, '/app/strata/ledger', session(), api);
    expect(await screen.findByRole('heading', { name: 'Ledger' })).toBeTruthy();
    expect(await screen.findByText('Cash at bank')).toBeTruthy();
    expect(screen.getByText('Levy income')).toBeTruthy();
    expect(screen.getByText('Balanced: debits equal credits.')).toBeTruthy();
    expect(await screen.findByText('Q1 admin levy')).toBeTruthy();
    expect(screen.getByText(/Closing balance:/).textContent).toContain('200.00');
    await noSerious(container);

    fireEvent.change(screen.getByLabelText('As at'), { target: { value: '2026-06-30' } });
    fireEvent.change(screen.getByLabelText('Lot'), { target: { value: 'l2' } });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-07-01' } });
    await waitFor(() => expect(requested).toContain('/strata/schemes/s1/trial-balance?asAt=2026-06-30'));
    await waitFor(() => expect(requested).toContain('/strata/lots/l2/ledger?from=2026-07-01'));
  });

  it('flags an out-of-balance trial balance and shows empty states', async () => {
    renderProduct(strataProduct, '/app/strata/ledger', session(), jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url.startsWith('/strata/schemes/s1/trial-balance')) return ok({ ...TB, totalCreditCents: 140_000, balanced: false });
      if (url === '/strata/schemes/s1/lots') return ok({ data: [{ id: 'l1', lotNumber: '1' }] });
      return ok({ ...LEDGER, lines: [] });
    }));
    expect(await screen.findByText('Out of balance: debits and credits differ.')).toBeTruthy();
    expect(await screen.findByText('No ledger lines in this period')).toBeTruthy();

    cleanup();
    renderProduct(strataProduct, '/app/strata/ledger', session(), jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url.startsWith('/strata/schemes/s1/trial-balance')) return ok({ ...TB, accounts: [], totalDebitCents: 0, totalCreditCents: 0 });
      return ok({ data: [] });
    }));
    expect(await screen.findByText('No accounts in this scheme')).toBeTruthy();
    expect(await screen.findByText('No lots in this scheme')).toBeTruthy();
  });

  it('shows the API error when the ledger fails to load', async () => {
    renderProduct(strataProduct, '/app/strata/ledger', session(), jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      return json(500, { title: 'DB down', status: 500 });
    }));
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
  });

  it('hides the screen from a user without strata.ledger.read', async () => {
    renderProduct(strataProduct, '/app/strata/ledger', session(), jsonFetch((req) => (req.url.endsWith('/me') ? ok(meFixture(['strata'], ['strata.journal.post'])) : ok({ data: [] }))));
    await waitFor(() => expect(screen.getByText('We couldn’t find that page')).toBeTruthy());
  });

  it('QA-D13: a committee member sees the trial balance but no lot ledger panel, and no lot ledger is requested', async () => {
    const requested: string[] = [];
    const api = jsonFetch((req) => {
      const url = apiPath(req);
      requested.push(url);
      if (url === '/me') return ok(meFixture(['strata'], PERMS, [{ role: 'committee_member', scopeType: 'tenant', scopeId: null }]));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url.startsWith('/strata/schemes/s1/trial-balance')) return ok(TB);
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(strataProduct, '/app/strata/ledger', session(), api);
    expect(await screen.findByText('Cash at bank')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Lot ledger' })).toBeNull();
    expect(screen.getByText(/Individual lot ledgers are kept by the strata manager/)).toBeTruthy();
    expect(requested.some((u) => u.includes('/ledger') && u.startsWith('/strata/lots/'))).toBe(false);
    await noSerious(container);
  });
});
