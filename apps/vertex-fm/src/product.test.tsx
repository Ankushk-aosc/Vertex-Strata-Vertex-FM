/** Vertex FM app: only FM (and shared) navigation and routes, shared sign-in and tenant, link to Strata. */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { TEST_CONFIG, fakeAuth, jsonFetch, meApi, meFixture, ok, renderProduct } from '@vertex/web-platform/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { fmProduct } from './product';

afterEach(cleanup);

const BOTH_PRODUCTS_USER = ['strata.scheme.read', 'strata.arrears.manage', 'supplier.manage', 'fm.workorder.read', 'fm.asset.read'];
const session = () => fakeAuth({ accessToken: 'tok', expired: false });

describe('Vertex FM app', () => {
  it('shows FM and the shared sections, never Strata — even for a user and tenant with both products', async () => {
    renderProduct(fmProduct, '/app', session(), meApi(meFixture(['strata', 'fm'], BOTH_PRODUCTS_USER)));
    const nav = await screen.findByRole('complementary', { name: 'Main navigation' });
    expect(within(nav).getAllByRole('heading').map((h) => h.textContent)).toEqual(['FM', 'Common']);
    expect(within(nav).getByRole('link', { name: 'Work orders' })).toBeTruthy();
    expect(within(nav).queryByRole('link', { name: 'Schemes' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Open Vertex Strata' }).getAttribute('href')).toBe('https://strata.vertex.test/app');
  });

  it('has no Strata areas: /pay and /portal are not routes here', async () => {
    renderProduct(fmProduct, '/pay/tok123', session(), meApi(meFixture(['strata', 'fm'], BOTH_PRODUCTS_USER)));
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
  });

  it('owns the technician app and the FM customer portal (both protected)', async () => {
    const auth = fakeAuth(null);
    renderProduct(fmProduct, '/field', auth, meApi(meFixture(['fm'], [])));
    await waitFor(() => expect(auth.login).toHaveBeenCalledWith('/field'));
    cleanup();
    renderProduct(fmProduct, '/fm-portal', auth, meApi(meFixture(['fm'], [])));
    await waitFor(() => expect(auth.login).toHaveBeenCalledWith('/fm-portal'));
  });

  it('a Strata-only tenant cannot use the FM app', async () => {
    renderProduct(fmProduct, '/app', session(), meApi(meFixture(['strata'], BOTH_PRODUCTS_USER)));
    expect(await screen.findByRole('heading', { name: 'Vertex FM is not enabled' })).toBeTruthy();
  });
});

describe('work orders screen (VX-043 API)', () => {
  const API = TEST_CONFIG.apiBaseUrl;
  const wo = { id: '11111111-1111-4111-8111-111111111111', number: 'WO-000042', status: 'completed', priority: 'P2', description: 'Leaking tap', propertyId: 'p1', slaState: 'met', completeDueAt: '2026-11-26T07:00:00.000Z', underWarranty: true, assignment: { assigneeName: 'Tara Technician', status: 'done' } };
  const posted: Array<{ url: string; body: unknown }> = [];
  const api = () =>
    jsonFetch((req) => {
      const url = req.url.replace(API, '');
      if (url === '/me') return ok(meFixture(['fm'], ['fm.workorder.read', 'fm.workorder.manage', 'fm.workorder.verify']));
      if (url === '/notifications/unread-count') return ok({ unread: 3 });
      if (url.startsWith('/fm/work-orders?')) return ok({ data: [wo], nextCursor: null });
      if (url === `/fm/work-orders/${wo.id}`) return ok(wo);
      if (url === `/fm/work-orders/${wo.id}/events`) return ok({ data: [{ type: 'created', to: 'new', occurredAt: '2026-11-25T01:00:00.000Z' }] });
      if (url.split('?')[0] === '/fm/work-orders/property-options') return ok({ data: [{ id: 'p1', name: 'Harbour View' }] });
      if (req.method === 'POST') {
        void req.clone().json().then((body) => posted.push({ url, body }));
        return url.endsWith('/transitions') ? ok({ ...wo, status: 'verified' }) : new Response(JSON.stringify({ ...wo, id: '22222222-2222-4222-8222-222222222222', status: 'new' }), { status: 201, headers: { 'content-type': 'application/json' } });
      }
      return new Response(null, { status: 404 });
    });

  it('lists work orders from the API, shows the detail and verifies a completed one', async () => {
    posted.length = 0;
    renderProduct(fmProduct, '/app/fm/work-orders', session(), api());
    const row = await screen.findByText('WO-000042');
    expect(screen.getByText('Leaking tap')).toBeTruthy();
    expect(await screen.findByRole('status', { name: 'Notifications: 3 unread' })).toBeTruthy();
    fireEvent.click(row);
    const detail = await screen.findByRole('region', { name: 'Work order WO-000042' });
    expect(within(detail).getByText('Tara Technician')).toBeTruthy();
    expect(within(detail).getByTestId('sla').textContent).toContain('met');
    fireEvent.click(within(detail).getByRole('button', { name: 'Verify' }));
    await waitFor(() => expect(posted.find((p) => p.url.endsWith('/transitions'))?.body).toMatchObject({ to: 'verified' }));
  });

  it('hides create and verify for a read-only user (the API enforces it too)', async () => {
    const readOnly = jsonFetch((req) => {
      const url = req.url.replace(API, '');
      if (url === '/me') return ok(meFixture(['fm'], ['fm.workorder.read']));
      if (url.startsWith('/fm/work-orders?')) return ok({ data: [wo], nextCursor: null });
      if (url === `/fm/work-orders/${wo.id}`) return ok(wo);
      if (url === `/fm/work-orders/${wo.id}/events`) return ok({ data: [] });
      return new Response(null, { status: 404 });
    });
    renderProduct(fmProduct, '/app/fm/work-orders', session(), readOnly);
    fireEvent.click(await screen.findByText('WO-000042'));
    const detail = await screen.findByRole('region', { name: 'Work order WO-000042' });
    expect(within(detail).queryByRole('button', { name: 'Verify' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'New work order' })).toBeNull();
  });

  it('creates a work order through the form', async () => {
    posted.length = 0;
    renderProduct(fmProduct, '/app/fm/work-orders', session(), api());
    fireEvent.click(await screen.findByRole('button', { name: 'New work order' }));
    const form = await screen.findByRole('form', { name: 'New work order' });
    await within(form).findByRole('option', { name: 'Harbour View' });
    fireEvent.change(within(form).getByLabelText('Category'), { target: { value: 'plumbing' } });
    fireEvent.change(within(form).getByLabelText('Description'), { target: { value: 'Burst pipe' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Create work order' }));
    await waitFor(() => expect(posted.find((p) => p.url === '/fm/work-orders')?.body).toMatchObject({ propertyId: 'p1', priority: 'P3', category: 'plumbing', description: 'Burst pipe' }));
  });
});

describe('FM Ops Centre & Analytics (VX-046)', () => {
  const API = 'https://api.vertex.test/api/v1';
  const api = () =>
    jsonFetch((req) => {
      const url = req.url.replace(API, '');
      if (url === '/me') return ok(meFixture(['fm'], ['fm.workorder.read', 'fm.analytics.read']));
      if (url.split('?')[0] === '/fm/work-orders/property-options') return ok({ data: [{ id: 'p1', name: 'Harbour View' }] });
      if (url.startsWith('/fm/ops-centre')) {
        return ok({
          asAt: '2026-11-25',
          openTotal: 4,
          openByStatus: { new: 2, in_progress: 2 },
          unassignedCount: 2,
          awaitingApprovalCount: 1,
          sla: { atRiskCount: 1, breachedCount: 0, alerts: [{ id: 'w1', number: 'WO-000042', priority: 'P2', status: 'new', slaState: 'at_risk', description: 'Lobby leak' }] },
          todayPlanned: { total: 3, done: 1 },
          complianceAlerts: { activeSuppliers: 2, nonCompliantCount: 1, suppliers: [{ id: 's1', name: 'Bob Sparky', status: 'non_compliant' }] },
        });
      }
      if (url.startsWith('/fm/analytics')) {
        return ok({
          currency: 'AUD',
          kpis: { totalWorkOrders: 10, completedCount: 8, slaCompletionPct: 87.5, responseSlaPct: 90, ppmCompliancePct: 100, meanTimeToCompleteHours: 4.2, totalCostCents: 150000, assetFailuresCount: 1 },
          costByProperty: [{ propertyId: 'p1', propertyName: 'Harbour View', costCents: 150000, woCount: 10 }],
        });
      }
      return new Response(null, { status: 404 });
    });

  it('renders Ops Centre KPIs and alerts from the API', async () => {
    renderProduct(fmProduct, '/app/fm/ops', session(), api());
    expect(await screen.findByRole('heading', { name: 'Ops centre' })).toBeTruthy();
    expect(await screen.findByText('WO-000042')).toBeTruthy();
    expect(screen.getByText('Bob Sparky')).toBeTruthy();
  });

  it('renders FM Analytics KPIs and Cost by Property from the API', async () => {
    renderProduct(fmProduct, '/app/fm/analytics', session(), api());
    expect(await screen.findByRole('heading', { name: 'FM analytics' })).toBeTruthy();
    expect(await screen.findByText('87.5%')).toBeTruthy();
    expect(screen.getByRole('cell', { name: 'Harbour View' })).toBeTruthy();
  });
});
