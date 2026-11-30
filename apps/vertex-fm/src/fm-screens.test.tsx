/**
 * VX-064 / VX-044 / VX-047: component tests for the FM staff screens ported from PR #16 (requests & triage,
 * 52-week planner, PPM plans, assets, lifecycle plans, properties). Each checks real API data rendering,
 * the request sent, empty/error states, the permission gate and accessibility (axe).
 */
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { fakeAuth, jsonFetch, meFixture, ok, renderProduct } from '@vertex/web-platform/testing';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { fmProduct } from './product';

const API = 'https://api.vertex.test/api/v1';
const session = () => fakeAuth({ accessToken: 'tok', expired: false });
const FM_ROLE = [{ role: 'fm_manager', scopeType: 'tenant', scopeId: null }];
const PERMS = ['fm.request.triage', 'fm.maintenanceplan.manage', 'fm.asset.read', 'fm.assetplan.manage', 'fm.property.manage'];
const me = (perms = PERMS) => ok(meFixture(['fm'], perms, FM_ROLE));
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
/** jsonFetch awaits its handler's result; this lets a handler read the request body (async). */
const asyncFetch = (handler: (req: Request) => Promise<Response>) => jsonFetch(handler as unknown as (req: Request) => Response);
const noSerious = async (el: Element) => {
  const res = await axe.run(el, { rules: { 'color-contrast': { enabled: false } } });
  expect(res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
};

afterEach(cleanup);

describe('FM staff screens (ported from PR #16)', () => {
  it('Requests: lists requests and converts one into a work order with its own category and the chosen priority', async () => {
    const requests = [{ id: 'r1', number: 'SR-000001', category: 'plumbing', description: 'Leaking tap in unit 4', status: 'new', workOrderId: null as string | null }];
    const sent: Array<Record<string, unknown>> = [];
    const api = asyncFetch(async (req) => {
      const url = req.url.replace(API, '');
      if (url === '/me') return me();
      if (url === '/fm/service-requests' && req.method === 'GET') return ok({ data: requests, nextCursor: null });
      if (url === '/fm/service-requests/r1/triage' && req.method === 'POST') {
        sent.push((await req.json()) as Record<string, unknown>);
        requests[0] = { ...requests[0]!, status: 'converted', workOrderId: 'wo1' };
        return ok({ id: 'r1', status: 'converted', workOrderId: 'wo1' });
      }
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(fmProduct, '/app/fm/requests', session(), api);
    expect(await screen.findByText('SR-000001')).toBeTruthy();
    expect(screen.getByText('Leaking tap in unit 4')).toBeTruthy();
    await noSerious(container);

    fireEvent.change(screen.getByLabelText('Priority for SR-000001'), { target: { value: 'P2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Convert to work order' }));
    expect(await screen.findByText('Work order created')).toBeTruthy();
    expect(sent).toEqual([{ priority: 'P2', category: 'plumbing', convert: true }]);
  });

  it('Requests: shows the API error when triage fails, and an empty state', async () => {
    renderProduct(fmProduct, '/app/fm/requests', session(), jsonFetch((req) => {
      const url = req.url.replace(API, '');
      if (url === '/me') return me();
      if (req.method === 'GET') return ok({ data: [{ id: 'r1', number: 'SR-000002', category: 'hvac', description: 'No cooling', status: 'new', workOrderId: null }] });
      return json(409, { title: 'Conflict', status: 409, detail: 'request already triaged' });
    }));
    fireEvent.click(await screen.findByRole('button', { name: 'Convert to work order' }));
    expect((await screen.findByRole('alert')).textContent).toContain('request already triaged');

    cleanup();
    renderProduct(fmProduct, '/app/fm/requests', session(), jsonFetch((req) => (req.url.endsWith('/me') ? me() : ok({ data: [] }))));
    expect(await screen.findByText('No service requests')).toBeTruthy();
  });

  it('52-week planner, PPM plans, assets, lifecycle plans and properties render the API data and pass axe', async () => {
    const api = jsonFetch((req) => {
      const url = req.url.replace(API, '').split('?')[0];
      if (url === '/me') return me();
      if (url === '/fm/planner/52-week') return ok({ from: '2026-11-27', to: '2027-11-26', weeks: [], items: [{ scheduleId: 'sc1', planName: 'Fire panel test', dueDate: '2026-12-01', status: 'scheduled', priority: 'P2' }] });
      if (url === '/fm/maintenance-plans') return ok({ items: [{ id: 'mp1', name: 'Monthly pump check', rrule: 'FREQ=MONTHLY', priority: 'P3' }] });
      if (url === '/fm/assets') return ok({ data: [{ id: 'a1', code: 'PMP-01', name: 'Booster pump', condition: 3, status: 'active' }], nextCursor: null });
      if (url === '/fm/asset-plans') return ok({ items: [{ id: 'ap1', name: 'Tower 10-year plan', startYear: 2027, horizonYears: 10, status: 'draft' }] });
      if (url === '/fm/properties') return ok({ data: [{ id: 'p1', name: 'Oceanview Tower', code: 'OVT' }], nextCursor: null });
      return new Response(null, { status: 404 });
    });
    const cases: Array<[string, string]> = [
      ['/app/fm/planner', 'Fire panel test'],
      ['/app/fm/maintenance-plans', 'Monthly pump check'],
      ['/app/fm/assets', 'Booster pump'],
      ['/app/fm/asset-plans', 'Tower 10-year plan'],
      ['/app/fm/properties', 'Oceanview Tower'],
    ];
    for (const [path, text] of cases) {
      cleanup();
      const { container } = renderProduct(fmProduct, path, session(), api);
      expect(await screen.findByText(text)).toBeTruthy();
      await noSerious(container);
    }
  });

  it('each screen shows an error state when its API fails', async () => {
    for (const path of ['/app/fm/planner', '/app/fm/maintenance-plans', '/app/fm/assets', '/app/fm/asset-plans', '/app/fm/properties']) {
      cleanup();
      renderProduct(fmProduct, path, session(), jsonFetch((req) => (req.url.endsWith('/me') ? me() : json(500, { title: 'DB down', status: 500 }))));
      expect(await screen.findByRole('alert')).toBeTruthy();
    }
  });

  it('hides each screen from a user without its permission', async () => {
    for (const path of ['/app/fm/requests', '/app/fm/planner', '/app/fm/maintenance-plans', '/app/fm/assets', '/app/fm/asset-plans', '/app/fm/properties']) {
      cleanup();
      renderProduct(fmProduct, path, session(), jsonFetch((req) => (req.url.endsWith('/me') ? me(['fm.workorder.read']) : ok({ data: [] }))));
      await waitFor(() => expect(screen.getByText('We couldn’t find that page')).toBeTruthy());
    }
  });
});

describe('UX-03: planner workload heatmap', () => {
  it('draws one cell per API week bucket, labelled with its date and visit count, and filters by a property chosen from the list', async () => {
    const weeks = Array.from({ length: 52 }, (_, i) => ({
      weekIndex: i,
      weekStart: i === 0 ? '2026-11-27' : `w${i}`,
      weekEnd: `e${i}`,
      items: i === 0 ? [{ scheduleId: 'sc1', planName: 'Fire panel test', dueDate: '2026-11-28', status: 'scheduled', priority: 'P2' }] : [],
      totalHours: i === 0 ? 1.5 : 0,
    }));
    const queries: string[] = [];
    const api = jsonFetch((req) => {
      const url = new URL(req.url);
      const path = url.pathname.replace('/api/v1', '');
      if (path === '/me') return me();
      if (path === '/fm/work-orders/property-options') return ok({ data: [{ id: 'p1', name: 'Harbour View' }] });
      if (path === '/fm/planner/52-week') {
        queries.push(url.search);
        return ok({ from: '2026-11-27', to: '2027-11-25', weeks, items: weeks[0]!.items });
      }
      return ok({ data: [] });
    });
    const { container } = renderProduct(fmProduct, '/app/fm/planner', session(), api);
    const grid = await screen.findByRole('list', { name: 'Planned visits per week' });
    const cells = grid.querySelectorAll('li');
    expect(cells).toHaveLength(52);
    expect(cells[0]!.getAttribute('aria-label')).toBe('Week of 2026-11-27: 1 visit, 1.5 h');
    expect(cells[1]!.getAttribute('aria-label')).toBe('Week of w1: 0 visits');
    expect(screen.getByText('Fire panel test')).toBeTruthy();
    await noSerious(container);

    await screen.findByRole('option', { name: 'Harbour View' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Filter by property' }), { target: { value: 'p1' } });
    await waitFor(() => expect(queries.at(-1)).toBe('?propertyId=p1'));
  });
});