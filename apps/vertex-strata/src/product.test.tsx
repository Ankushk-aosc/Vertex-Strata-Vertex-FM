/** Vertex Strata app: only Strata (and shared) navigation and routes, shared sign-in and tenant, link to FM. */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { fakeAuth, jsonFetch, meApi, meFixture, ok, renderProduct } from '@vertex/web-platform/testing';
const API = 'https://api.vertex.test/api/v1';
import { afterEach, describe, expect, it } from 'vitest';
import { strataProduct } from './product';

afterEach(cleanup);

const BOTH_PRODUCTS_USER = ['strata.scheme.read', 'strata.arrears.manage', 'supplier.manage', 'fm.workorder.read', 'fm.asset.read'];
const session = () => fakeAuth({ accessToken: 'tok', expired: false });

describe('Vertex Strata app', () => {
  it('shows Strata and the shared sections, never FM — even for a user and tenant with both products', async () => {
    renderProduct(strataProduct, '/app', session(), meApi(meFixture(['strata', 'fm'], BOTH_PRODUCTS_USER)));
    const nav = await screen.findByRole('complementary', { name: 'Main navigation' });
    expect(within(nav).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Strata', 'Common']);
    expect(within(nav).getByRole('link', { name: 'Schemes' })).toBeTruthy();
    expect(within(nav).queryByRole('link', { name: 'Work orders' })).toBeNull();
    // Same user, same tenant, other product: a link to the FM app on its own domain.
    expect(screen.getByRole('link', { name: 'Open Vertex FM' }).getAttribute('href')).toBe('https://fm.vertex.test/app');
  });

  it('has no FM areas: /field is not a route here', async () => {
    renderProduct(strataProduct, '/field', session(), meApi(meFixture(['strata', 'fm'], BOTH_PRODUCTS_USER)));
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
  });

  it('owns the owner portal (protected) and pay links (public)', async () => {
    const auth = fakeAuth(null);
    renderProduct(strataProduct, '/pay/tok123', auth, meApi(meFixture(['strata'], [])));
    expect(await screen.findByRole('heading', { name: 'Pay levy' })).toBeTruthy();
    cleanup();
    renderProduct(strataProduct, '/portal', auth, meApi(meFixture(['strata'], [])));
    await waitFor(() => expect(auth.login).toHaveBeenCalledWith('/portal'));
  });

  it('an FM-only tenant cannot use the Strata app', async () => {
    renderProduct(strataProduct, '/app', session(), meApi(meFixture(['fm'], BOTH_PRODUCTS_USER)));
    expect(await screen.findByRole('heading', { name: 'Vertex Strata is not enabled' })).toBeTruthy();
  });
});

describe('Strata dashboard & Aged Debtors (VX-070)', () => {
  const api = () =>
    jsonFetch((req) => {
      const url = req.url.replace(API, '');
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
});

describe('AI Evaluation Dashboard Integration (FX-18 Phase 4; SCR-304)', () => {
  const evalApi = () =>
    jsonFetch((req) => {
      const url = req.url.replace(API, '');
      if (url === '/me') return ok(meFixture(['strata'], ['ai.settings.manage']));
      if (url.startsWith('/ai/evaluations/summary')) {
        return ok({
          totalDatasets: 7,
          totalCases: 305,
          totalRuns: 1,
          latestRun: {
            id: 'run-1',
            gitSha: 'sha123',
            branch: 'main',
            triggerType: 'ci_pr',
            datasetVersion: 'v1.0.0',
            totalItems: 305,
            passedItems: 300,
            failedItems: 5,
            passed: true,
            durationMs: 1200,
            createdAt: '2026-11-27T08:00:00Z',
            metrics: {
              overallScore: 0.984,
              gatesPassed: true,
              provider: 'ai-gateway',
              model: 'configured-models',
              categories: {},
            },
          },
          datasets: [
            {
              name: 'EV-STRATA-QA',
              category: 'strata_qa',
              displayName: 'Strata By-Law Q&A',
              size: 60,
              description: 'Questions over seed data',
            },
          ],
        });
      }
      if (url.startsWith('/ai/evaluations/datasets')) {
        return ok({
          datasets: [
            {
              name: 'EV-STRATA-QA',
              category: 'strata_qa',
              displayName: 'Strata By-Law Q&A',
              size: 60,
              description: 'Questions over seed data',
            },
          ],
          totalDatasets: 7,
          totalCases: 305,
        });
      }
      if (url.startsWith('/ai/evaluations')) {
        return ok({
          items: [
            {
              id: 'run-1',
              gitSha: 'sha123',
              branch: 'main',
              triggerType: 'ci_pr',
              datasetVersion: 'v1.0.0',
              totalItems: 305,
              passedItems: 300,
              failedItems: 5,
              passed: true,
              durationMs: 1200,
              createdAt: '2026-11-27T08:00:00Z',
              metrics: { overallScore: 0.984, gatesPassed: true },
            },
          ],
          count: 1,
        });
      }
      return new Response(null, { status: 404 });
    });

  it('renders AI evaluation dashboard at /app/settings/ai-eval with real API data', async () => {
    renderProduct(strataProduct, '/app/settings/ai-eval', session(), evalApi());
    expect(await screen.findByRole('heading', { name: /AI Evaluation & Governance/i })).toBeTruthy();
    expect(await screen.findByTestId('stat-total-datasets')).toBeTruthy();
    expect(screen.getByTestId('stat-total-datasets').textContent).toBe('7');
    expect(screen.getByTestId('stat-total-cases').textContent).toBe('305');
  });
});
