/**
 * VX-064 / VX-047: component tests for FM dispatch (contractor assignment) and the lifecycle plan detail with
 * publish and CAPEX export. Each checks real API data rendering, the exact requests sent, empty/error states,
 * the permission gates and accessibility (axe).
 */
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { fakeAuth, jsonFetch, meFixture, ok, renderProduct } from '@vertex/web-platform/testing';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fmProduct } from './product';

const API = 'https://api.vertex.test/api/v1';
const session = () => fakeAuth({ accessToken: 'tok', expired: false });
const FM_ROLE = [{ role: 'fm_manager', scopeType: 'tenant', scopeId: null }];
const me = (perms: string[]) => ok(meFixture(['fm'], perms, FM_ROLE));
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
/** jsonFetch awaits its handler's result; this lets a handler read the request body (async). */
const asyncFetch = (handler: (req: Request) => Promise<Response>) => jsonFetch(handler as unknown as (req: Request) => Response);
const noSerious = async (el: Element) => {
  const res = await axe.run(el, { rules: { 'color-contrast': { enabled: false } } });
  expect(res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
};

const WO = { id: 'w1', number: 'WO-000101', priority: 'P2', category: 'plumbing', description: 'Burst pipe level 3', status: 'new', propertyId: 'p1' };
const SUPPLIERS = { data: [{ id: 'sup1', name: 'Acme Plumbing', complianceStatus: 'compliant' }, { id: 'sup2', name: 'Bolt Electrical', complianceStatus: 'compliant' }], nextCursor: null };
const PLAN = {
  id: 'ap1',
  name: 'Tower 10-year plan',
  status: 'draft',
  startYear: 2027,
  horizonYears: 2,
  // Not AUD on purpose: the screen must show the plan's currency, never an assumed one (BACKEND_AUDIT C6).
  currency: 'NZD',
  yearlyCapex: [{ year: 2027, totalCents: 1_200_000 }, { year: 2028, totalCents: 0 }],
  lines: [{ id: 'ln1', assetId: 'a1', assetName: 'Booster pump', assetCode: 'PMP-01', year: 2027, action: 'replace', costCents: 1_200_000, priority: 3 }],
};

afterEach(cleanup);

const NO_TECHS = { date: '2026-12-01', data: [] };
const TECHS = {
  date: '2026-12-01',
  data: [
    { id: 't1', userId: 'u1', name: 'Eli Electric', email: null, trades: ['electrical'], hourlyRateCents: 9_000, regionId: null, regionName: null, calendarId: 'c1', calendarName: 'Weekdays', active: true, workload: { openAssignments: 1, inProgress: 0 }, availability: { date: '2026-12-01', workingMinutes: 480, bookedMinutes: 480, available: false }, createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z' },
    { id: 't2', userId: 'u2', name: 'Pat Plumber', email: null, trades: ['plumbing', 'gas'], hourlyRateCents: 9_500, regionId: null, regionName: null, calendarId: 'c1', calendarName: 'Weekdays', active: true, workload: { openAssignments: 0, inProgress: 0 }, availability: { date: '2026-12-01', workingMinutes: 480, bookedMinutes: 90, available: true }, createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z' },
    { id: 't3', userId: 'u3', name: 'Abe Anyjob', email: null, trades: ['carpentry'], hourlyRateCents: 8_000, regionId: null, regionName: null, calendarId: null, calendarName: null, active: true, workload: { openAssignments: 0, inProgress: 0 }, availability: { date: '2026-12-01', workingMinutes: null, bookedMinutes: 0, available: null }, createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z' },
  ],
};

describe('BACKEND_AUDIT M9: dispatch to an in-house technician', () => {
  it('lists technicians with trade match first and availability, re-reads it for the start date, and assigns', async () => {
    const asked: string[] = [];
    const sent: Array<Record<string, unknown>> = [];
    const api = asyncFetch(async (req) => {
      const url = req.url.replace(API, '');
      if (url === '/me') return me(['fm.workorder.assign', 'supplier.manage']);
      if (url.startsWith('/fm/work-orders?')) return ok({ data: [WO], nextCursor: null });
      if (url.startsWith('/fm/technicians')) {
        asked.push(url);
        return ok(TECHS);
      }
      if (url.startsWith('/suppliers?')) return ok(SUPPLIERS);
      if (url === '/fm/work-orders/w1/assign') {
        sent.push((await req.json()) as Record<string, unknown>);
        return ok({ ...WO, status: 'assigned' });
      }
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(fmProduct, '/app/fm/dispatch', session(), api);
    const tech = (await screen.findByLabelText('Technician')) as HTMLSelectElement;
    expect((screen.getByLabelText('Assign to') as HTMLSelectElement).value).toBe('technician');
    expect([...tech.options].map((o) => o.textContent)).toEqual([
      'Pat Plumber · plumbing, gas (trade match) · 6.5 h free on 2026-12-01',
      'Abe Anyjob · carpentry · no calendar',
      'Eli Electric · electrical · fully booked on 2026-12-01',
    ]);
    expect(asked).toContain('/fm/technicians?active=true');
    await noSerious(container);
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '2026-12-03T09:00' } });
    await waitFor(() => expect(asked).toContain('/fm/technicians?active=true&date=2026-12-03'));
    fireEvent.click(screen.getByRole('button', { name: 'Assign WO-000101' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({ technicianId: 't2', scheduledStart: new Date('2026-12-03T09:00').toISOString() });
    // switching to a contractor still works
    fireEvent.change(screen.getByLabelText('Assign to'), { target: { value: 'contractor' } });
    expect(await screen.findByLabelText('Contractor')).toBeTruthy();
  });

  it('without supplier.manage, technicians can still be assigned; a technicians error is shown', async () => {
    const sent: Array<Record<string, unknown>> = [];
    renderProduct(fmProduct, '/app/fm/dispatch', session(), asyncFetch(async (req) => {
      const url = req.url.replace(API, '');
      if (url === '/me') return me(['fm.workorder.assign']);
      if (url.startsWith('/fm/work-orders?')) return ok({ data: [WO], nextCursor: null });
      if (url.startsWith('/fm/technicians')) return ok(TECHS);
      if (url === '/fm/work-orders/w1/assign') {
        sent.push((await req.json()) as Record<string, unknown>);
        return ok({ ...WO, status: 'assigned' });
      }
      return new Response(null, { status: 404 });
    }));
    expect(await screen.findByText(/Contractors are not listed/)).toBeTruthy();
    const mode = (await screen.findByLabelText('Assign to')) as HTMLSelectElement;
    expect([...mode.options].find((o) => o.value === 'contractor')!.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Technician'), { target: { value: 't3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Assign WO-000101' }));
    await waitFor(() => expect(sent).toEqual([{ technicianId: 't3' }]));
    cleanup();

    renderProduct(fmProduct, '/app/fm/dispatch', session(), jsonFetch((req) => {
      const url = req.url.replace(API, '');
      if (url === '/me') return me(['fm.workorder.assign', 'supplier.manage']);
      if (url.startsWith('/fm/work-orders?')) return ok({ data: [WO], nextCursor: null });
      if (url.startsWith('/suppliers?')) return ok(SUPPLIERS);
      if (url.startsWith('/fm/technicians')) return json(503, { title: 'Unavailable', status: 503, detail: 'Technicians are unavailable' });
      return new Response(null, { status: 404 });
    }));
    expect((await screen.findByRole('alert')).textContent).toContain('Technicians are unavailable');
    expect((screen.getByLabelText('Assign to') as HTMLSelectElement).value).toBe('contractor');
  });
});

describe('FM dispatch (contractor assignment)', () => {
  it('lists unassigned work orders and assigns one to the chosen contractor with a schedule', async () => {
    const requested: string[] = [];
    const sent: Array<{ url: string; body: Record<string, unknown> }> = [];
    const api = asyncFetch(async (req) => {
      const url = req.url.replace(API, '');
      requested.push(url);
      if (url === '/me') return me(['fm.workorder.read', 'fm.workorder.assign', 'supplier.manage']);
      if (url.startsWith('/fm/work-orders?')) return ok({ data: [WO], nextCursor: null });
      if (url.startsWith('/fm/technicians')) return ok(NO_TECHS);
      if (url.startsWith('/suppliers?')) return ok(SUPPLIERS);
      if (url === '/fm/work-orders/w1/assign' && req.method === 'POST') {
        sent.push({ url, body: (await req.json()) as Record<string, unknown> });
        return ok({ ...WO, status: 'assigned' });
      }
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(fmProduct, '/app/fm/dispatch', session(), api);
    expect(await screen.findByRole('heading', { name: 'Dispatch' })).toBeTruthy();
    expect(await screen.findByRole('option', { name: 'Bolt Electrical (compliant)' })).toBeTruthy();
    expect(screen.getByText(/Burst pipe level 3/)).toBeTruthy();
    expect(requested).toContain('/fm/work-orders?status=new&limit=50');
    expect(requested).toContain('/suppliers?status=active&limit=100');
    await noSerious(container);

    fireEvent.change(screen.getByLabelText('Contractor'), { target: { value: 'sup2' } });
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '2026-12-01T09:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Assign WO-000101' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.body).toEqual({ supplierId: 'sup2', scheduledStart: new Date('2026-12-01T09:00').toISOString() });
  });

  it('shows the API reason when the contractor cannot be assigned (BR-FM-07)', async () => {
    renderProduct(fmProduct, '/app/fm/dispatch', session(), jsonFetch((req) => {
      const url = req.url.replace(API, '');
      if (url === '/me') return me(['fm.workorder.assign', 'supplier.manage']);
      if (url.startsWith('/fm/work-orders?')) return ok({ data: [WO], nextCursor: null });
      if (url.startsWith('/fm/technicians')) return ok(NO_TECHS);
      if (url.startsWith('/suppliers?')) return ok(SUPPLIERS);
      return json(422, { title: 'Unprocessable', status: 422, code: 'SUPPLIER_NON_COMPLIANT', detail: 'Supplier insurance has expired' });
    }));
    fireEvent.click(await screen.findByRole('button', { name: 'Assign WO-000101' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Supplier insurance has expired');
  });

  it('shows empty and error states, and explains when the contractor list is not permitted', async () => {
    renderProduct(fmProduct, '/app/fm/dispatch', session(), jsonFetch((req) => (req.url.endsWith('/me') ? me(['fm.workorder.assign', 'supplier.manage']) : ok({ data: [], nextCursor: null }))));
    expect(await screen.findByText('No unassigned work orders')).toBeTruthy();

    cleanup();
    renderProduct(fmProduct, '/app/fm/dispatch', session(), jsonFetch((req) => (req.url.endsWith('/me') ? me(['fm.workorder.assign']) : req.url.includes('/fm/technicians') ? ok(NO_TECHS) : ok({ data: [WO], nextCursor: null }))));
    expect((await screen.findByText(/needs the supplier.manage permission/)).textContent).toContain('no active technicians');

    cleanup();
    renderProduct(fmProduct, '/app/fm/dispatch', session(), jsonFetch((req) => (req.url.endsWith('/me') ? me(['fm.workorder.assign']) : json(500, { title: 'DB down', status: 500 }))));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('hides dispatch from a user without fm.workorder.assign', async () => {
    renderProduct(fmProduct, '/app/fm/dispatch', session(), jsonFetch((req) => (req.url.endsWith('/me') ? me(['fm.workorder.read']) : ok({ data: [] }))));
    await waitFor(() => expect(screen.getByText('We couldn’t find that page')).toBeTruthy());
  });
});

describe('FM lifecycle plan detail and CAPEX export (VX-047)', () => {
  const saved: Array<{ name: string; text: string }> = [];
  beforeEach(() => {
    saved.length = 0;
    // jsdom has no object URLs: capture what would be saved instead.
    URL.createObjectURL = (b: Blob) => {
      const reader = new FileReader(); // jsdom's Blob has no .text()
      reader.onload = () => saved.push({ name: '', text: String(reader.result) });
      reader.readAsText(b);
      return 'blob:test';
    };
    URL.revokeObjectURL = () => undefined;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push({ name: this.download, text: '' });
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens a plan, shows yearly CAPEX and lines, exports CSV from the API and publishes the draft', async () => {
    const requested: Array<{ method: string; url: string }> = [];
    const api = jsonFetch((req) => {
      const url = req.url.replace(API, '');
      requested.push({ method: req.method, url });
      if (url === '/me') return me(['fm.assetplan.manage']);
      if (url === '/fm/asset-plans') return ok({ items: [PLAN] });
      if (url === '/fm/asset-plans/ap1') return ok(PLAN);
      if (url === '/fm/asset-plans/ap1/export?format=csv') return new Response('year,asset_id\n2027,a1', { status: 200, headers: { 'content-type': 'text/csv' } });
      if (url === '/fm/asset-plans/ap1/publish') return json(201, { ...PLAN, status: 'published' });
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(fmProduct, '/app/fm/asset-plans', session(), api);
    fireEvent.click(await screen.findByRole('button', { name: 'Tower 10-year plan' }));
    expect(await screen.findByRole('heading', { name: 'Tower 10-year plan (draft)' })).toBeTruthy();
    expect(screen.getByText('Booster pump')).toBeTruthy();
    expect(screen.getAllByText('NZD 12,000.00').length).toBeGreaterThan(0);
    expect(screen.queryByText('$12,000.00')).toBeNull();
    await noSerious(container);

    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(await screen.findByText('Exported CSV.')).toBeTruthy();
    await waitFor(() => expect(saved.map((s) => s.name)).toContain('asset-plan-ap1.csv'));
    await waitFor(() => expect(saved.map((s) => s.text)).toContain('year,asset_id\n2027,a1'));

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(requested).toContainEqual({ method: 'POST', url: '/fm/asset-plans/ap1/publish' }));
  });

  it('shows the API error when the export fails', async () => {
    renderProduct(fmProduct, '/app/fm/asset-plans', session(), jsonFetch((req) => {
      const url = req.url.replace(API, '');
      if (url === '/me') return me(['fm.assetplan.manage']);
      if (url === '/fm/asset-plans') return ok({ items: [PLAN] });
      if (url === '/fm/asset-plans/ap1') return ok({ ...PLAN, status: 'published', lines: [] });
      return json(404, { title: 'Not found', status: 404, detail: 'Asset plan not found' });
    }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tower 10-year plan' }));
    expect(await screen.findByText('No plan lines')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Asset plan not found');
  });
});
