/** Vertex Strata app: only Strata (and shared) navigation and routes, shared sign-in and tenant, link to FM. */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { fakeAuth, jsonFetch, meApi, meFixture, ok, renderProduct, apiPath } from '@vertex/web-platform/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strataProduct } from './product';

afterEach(cleanup);

const BOTH_PRODUCTS_USER = ['strata.scheme.read', 'strata.arrears.manage', 'supplier.manage', 'fm.workorder.read', 'fm.asset.read'];
const session = () => fakeAuth({ accessToken: 'tok', expired: false });

describe('Vertex Strata app', () => {
  it('shows Strata and the shared sections, never FM — even for a user and tenant with both products', async () => {
    renderProduct(strataProduct, '/app', session(), meApi(meFixture(['strata', 'fm'], BOTH_PRODUCTS_USER)));
    const nav = await screen.findByRole('complementary', { name: 'Main navigation' });
    // Approved IA (FE-01): primary modules the user may use; shared suppliers sit inside Operations.
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['VERTEXStrata', 'Properties', 'Financials', 'Operations']);
    expect(within(nav).getByRole('link', { name: 'Properties' }).getAttribute('href')).toBe('/app/strata/schemes');
    expect(within(nav).getByRole('link', { name: 'Operations' }).getAttribute('href')).toBe('/app/common/suppliers');
    expect(within(nav).queryByRole('link', { name: /work orders/i })).toBeNull();
    // Same user, same tenant, other product: a link to the FM app on its own domain.
    expect(screen.getByRole('link', { name: 'Open Vertex FM' }).getAttribute('href')).toBe('https://fm.vertex.test/app');
  });

  it('has no FM areas: /field is not a route here', async () => {
    renderProduct(strataProduct, '/field', session(), meApi(meFixture(['strata', 'fm'], BOTH_PRODUCTS_USER)));
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
  });

  it('owns the owner portal (protected) and pay links (public)', async () => {
    const auth = fakeAuth(null);
    // No session: the pay page still loads (the token authorises) and asks the API, which refuses an unknown token.
    renderProduct(strataProduct, '/pay/tok123', auth, jsonFetch((req) => (apiPath(req) === '/pay/tok123' ? new Response(JSON.stringify({ title: 'Not found', status: 404 }), { status: 404, headers: { 'content-type': 'application/problem+json' } }) : ok({}))));
    expect(await screen.findByRole('heading', { name: 'Pay your levy' })).toBeTruthy();
    expect(await screen.findByText('This payment link is invalid or has expired')).toBeTruthy();
    expect(auth.login).not.toHaveBeenCalled();
    cleanup();
    renderProduct(strataProduct, '/portal', auth, meApi(meFixture(['strata'], [])));
    // The approved sign-in page is shown first; its button starts single sign-on and returns to the portal.
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in to Vertex Strata' }));
    await waitFor(() => expect(auth.login).toHaveBeenCalledWith('/portal'));
  });

  it('FE-01 / audit: owners and occupiers land in the owner portal; staff land on their first module', async () => {
    const owner = meFixture(['strata'], ['strata.scheme.read'], [{ role: 'owner', scopeType: 'lot', scopeId: 'l1' }] as never);
    const { history } = renderProduct(strataProduct, '/app', session(), meApi(owner));
    await waitFor(() => expect(history.location.pathname).toBe('/portal'));
    cleanup();
    const staff = renderProduct(strataProduct, '/app', session(), meApi(meFixture(['strata'], ['strata.report.run', 'strata.scheme.read'])));
    await waitFor(() => expect(staff.history.location.pathname).toBe('/app/strata/dashboard'));
  });

  it('an FM-only tenant cannot use the Strata app', async () => {
    renderProduct(strataProduct, '/app', session(), meApi(meFixture(['fm'], BOTH_PRODUCTS_USER)));
    expect(await screen.findByRole('heading', { name: 'Vertex Strata is not enabled' })).toBeTruthy();
  });
});

describe('Strata dashboard & Aged Debtors (VX-070)', () => {
  const api = (override?: (req: Request) => Response | undefined) =>
    jsonFetch((req) => {
      const special = override?.(req);
      if (special) return special;
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], ['strata.scheme.read', 'strata.report.run']));
      if (url === '/strata/schemes') return ok({ data: [{ id: 's1', name: 'Oceanview', registrationNo: 'SP-7788' }] });
      if (url.startsWith('/strata/dashboard')) {
        return ok({
          asAt: '2026-11-25',
          currency: 'AUD',
          kpis: { arrearsTotalCents: 75000, arrearsBuckets: { days1to30: 75000, days31to60: 0, days61to90: 0, days91plus: 0 }, paidInFullPct: 50, paidLots: 1, totalLots: 2, trustCashCents: 200000, pendingInvoicesCount: 1, pendingInvoicesCents: 10000, unreconciledBankCount: 2 },
          topSchemesByArrears: [{ schemeId: 's1', name: 'Oceanview', registrationNo: 'SP-7788', arrearsCents: 75000 }],
        });
      }
      if (url.startsWith('/strata/reports/aged-debtors')) {
        return ok({
          schemeId: 's1',
          schemeName: 'Oceanview',
          registrationNo: 'SP-7788',
          asAt: '2026-11-25',
          currency: 'AUD',
          excludeUnpresented: true,
          note: 'This report is gross of GST',
          levyRows: [{ lotId: 'l1', lotNumber: '1', unitLabel: 'Unit 1', ownerName: 'Alex Owner', chargeGroup: 'Levy', debtorLevel: 2, days1to30: 75000, days31to60: 0, days61to90: 0, days91plus: 0, totalCents: 75000 }],
          levyTotal: { totalCents: 75000 },
          sundryRows: [],
          sundryTotal: { totalCents: 0 },
          grandTotal: { days1to30: 75000, days31to60: 0, days61to90: 0, days91plus: 0, totalCents: 75000 },
        });
      }
      return new Response(null, { status: 404 });
    });

  it('renders Strata dashboard KPIs and top schemes from the API', async () => {
    renderProduct(strataProduct, '/app/strata/dashboard', session(), api());
    expect(await screen.findByRole('heading', { name: 'Strata dashboard' })).toBeTruthy();
    expect(await screen.findByText('Oceanview')).toBeTruthy();
    expect(screen.getByText('50%')).toBeTruthy();
  });

  it('renders Aged Debtors report rows and Grand Total from the API', async () => {
    renderProduct(strataProduct, '/app/strata/reports', session(), api());
    expect(await screen.findByRole('heading', { name: 'Aged Debtors' })).toBeTruthy();
    expect(await screen.findByText('Alex Owner')).toBeTruthy();
    expect(screen.getByText(/This report is gross of GST/)).toBeTruthy();
  });

  it('UX-02: shows each arrears age bucket with its amount, from the API', async () => {
    renderProduct(strataProduct, '/app/strata/dashboard', session(), api());
    const bars = await screen.findByRole('list', { name: 'Arrears by age' });
    const items = within(bars).getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual(['1–30 days$750.00', '31–60 days$0.00', '61–90 days$0.00', '91+ days$0.00']);
    expect(screen.getByText('1 of 2 lots')).toBeTruthy();
  });

  it('UX-02: the CSV download asks the API for format=csv and saves what it returns', async () => {
    const created: Blob[] = [];
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = ((b: Blob) => (created.push(b), 'blob:test')) as typeof URL.createObjectURL;
    URL.revokeObjectURL = () => undefined;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const fetchImpl = api((req) =>
      req.url.includes('/strata/reports/aged-debtors') && req.url.includes('format=csv') ? new Response('Lot,Total\n1,750.00\n', { headers: { 'content-type': 'text/csv' } }) : undefined,
    );
    try {
      renderProduct(strataProduct, '/app/strata/reports', session(), fetchImpl);
      await screen.findByText('Alex Owner');
      fireEvent.click(screen.getByRole('button', { name: 'CSV' }));
      await waitFor(() => expect(created).toHaveLength(1));
      // The saved Blob may be jsdom's (no text()) or the runtime's own, depending on the Node version.
      const saved = created[0]!;
      const text =
        typeof saved.text === 'function'
          ? await saved.text()
          : await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result));
              reader.readAsText(saved);
            });
      expect(text).toBe('Lot,Total\n1,750.00\n');
      expect(click).toHaveBeenCalled();
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      click.mockRestore();
    }
  });
});
