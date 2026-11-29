/**
 * BACKEND_AUDIT M10: the field app (/field) and the FM customer portal (/fm-portal) on the real API shapes
 * (FieldSyncResult, PortalRequest(Detail), WorkOrder):
 *  - field: a step is sent to POST /fm/me/sync at once when online; offline it is queued on the device and sent when the
 *    device is back online; a network failure keeps it queued; a refused step is shown with its reason; jobs are read
 *    from the device cache when the list cannot load; checklist and time steps;
 *  - portal: my requests with the progress timeline, raising a request (exact body), the approvals tab, empty and
 *    permission states; axe on both.
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { fakeAuth, jsonFetch, meFixture, ok } from '@vertex/web-platform/testing';
import { renderProduct } from '@vertex/web-platform/testing';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fmProduct } from './product';

const API = 'https://api.vertex.test/api/v1';
const session = () => fakeAuth({ accessToken: 'tok', expired: false });
const TECH = [{ role: 'technician', scopeType: 'tenant', scopeId: null }];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const noSerious = async (el: Element) => {
  const res = await axe.run(el, { rules: { 'color-contrast': { enabled: false } } });
  expect(res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
};
type Handler = (req: Request) => Promise<Response> | Response;
/** A fetch whose handler can also throw (a network failure), unlike a plain jsonFetch response. */
const fetchWith = (handler: Handler) => (async (input: RequestInfo | URL, init?: RequestInit) => handler(new Request(input, init))) as typeof fetch;
const setOnline = (on: boolean) => Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => on });

const JOB = { id: 'w1', number: 'WO-000201', status: 'assigned', priority: 'P3', category: 'cleaning', description: 'Lobby clean', holdReason: null, checklist: [{ id: 'c1', label: 'Mop floor', required: true, done: false }], assignment: { scheduledStart: '2026-12-01T22:00:00.000Z' } };
const result = (clientEventId: string, status: 'applied' | 'rejected', extra: Record<string, unknown> = {}) => ({ clientEventId, workOrderId: 'w1', status, duplicate: false, code: null, detail: null, workOrderStatus: status === 'applied' ? 'accepted' : null, ...extra });

beforeEach(() => {
  window.localStorage.clear();
  setOnline(true);
});
afterEach(() => {
  cleanup();
  setOnline(true);
});

describe('BACKEND_AUDIT M10: field app', () => {
  it('online: a step is sent at once to /fm/me/sync with its own event id', async () => {
    const synced: Array<{ events: Array<Record<string, unknown>> }> = [];
    let status = 'assigned';
    const api = fetchWith(async (req) => {
      const url = req.url.replace(API, '');
      if (url === '/me') return ok(meFixture(['fm'], ['fm.workorder.read', 'fm.workorder.execute'], TECH));
      if (url.startsWith('/fm/me/work-orders')) return ok({ data: [{ ...JOB, status }], nextCursor: null });
      if (url === '/fm/me/sync') {
        const body = (await req.json()) as { events: Array<{ clientEventId: string }> };
        synced.push(body as never);
        status = 'accepted';
        return ok({ results: body.events.map((e) => result(e.clientEventId, 'applied')), applied: 1, rejected: 0, duplicates: 0 });
      }
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(fmProduct, '/field', session(), api);
    const job = await screen.findByRole('listitem', { name: 'Job WO-000201' });
    expect(within(job).getByText('Offered to you')).toBeTruthy();
    await noSerious(container);
    fireEvent.click(within(job).getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(synced).toHaveLength(1));
    expect(synced[0]!.events).toHaveLength(1);
    expect(synced[0]!.events[0]).toMatchObject({ type: 'transition', to: 'accepted', workOrderId: 'w1' });
    expect(String(synced[0]!.events[0]!.clientEventId)).toMatch(/^[0-9a-f-]{36}$/);
    expect(await within(await screen.findByRole('listitem', { name: 'Job WO-000201' })).findByText('Accepted')).toBeTruthy();
    expect(screen.queryByText(/waiting to sync/)).toBeNull();
  });

  it('offline: the step is queued on the device and sent when back online', async () => {
    setOnline(false);
    const synced: Array<{ events: Array<Record<string, unknown>> }> = [];
    const api = fetchWith(async (req) => {
      const url = req.url.replace(API, '');
      if (url === '/me') return ok(meFixture(['fm'], ['fm.workorder.read', 'fm.workorder.execute'], TECH));
      if (url.startsWith('/fm/me/work-orders')) return ok({ data: [JOB], nextCursor: null });
      if (url === '/fm/me/sync') {
        const body = (await req.json()) as { events: Array<{ clientEventId: string }> };
        synced.push(body as never);
        return ok({ results: body.events.map((e) => result(e.clientEventId, 'applied')), applied: body.events.length, rejected: 0, duplicates: 0 });
      }
      return new Response(null, { status: 404 });
    });
    renderProduct(fmProduct, '/field', session(), api);
    const job = await screen.findByRole('listitem', { name: 'Job WO-000201' });
    expect(screen.getByRole('status').textContent).toBe('Offline');
    fireEvent.click(within(job).getByRole('button', { name: 'Decline' }));
    expect(await screen.findByText('1 change waiting to sync')).toBeTruthy();
    expect(synced).toHaveLength(0);
    expect(JSON.parse(window.localStorage.getItem('vertex.field.queue.v1.u1')!)).toHaveLength(1);
    // back online: the queue is sent and cleared
    setOnline(true);
    window.dispatchEvent(new Event('online'));
    await waitFor(() => expect(synced).toHaveLength(1));
    expect(synced[0]!.events[0]).toMatchObject({ type: 'transition', to: 'declined' });
    await waitFor(() => expect(screen.queryByText(/waiting to sync/)).toBeNull());
    expect(JSON.parse(window.localStorage.getItem('vertex.field.queue.v1.u1')!)).toEqual([]);
  });

  it('a network failure keeps the step queued; a refused step is shown with its reason', async () => {
    let network = false;
    const api = fetchWith(async (req) => {
      const url = req.url.replace(API, '');
      if (url === '/me') return ok(meFixture(['fm'], ['fm.workorder.read', 'fm.workorder.execute'], TECH));
      if (url.startsWith('/fm/me/work-orders')) return ok({ data: [JOB], nextCursor: null });
      if (url === '/fm/me/sync') {
        if (!network) throw new TypeError('Failed to fetch');
        const body = (await req.json()) as { events: Array<{ clientEventId: string }> };
        return ok({ results: body.events.map((e) => result(e.clientEventId, 'rejected', { code: 'INVALID_STATE_TRANSITION', detail: 'Cannot accept a cancelled work order' })), applied: 0, rejected: 1, duplicates: 0 });
      }
      return new Response(null, { status: 404 });
    });
    renderProduct(fmProduct, '/field', session(), api);
    fireEvent.click(within(await screen.findByRole('listitem', { name: 'Job WO-000201' })).getByRole('button', { name: 'Accept' }));
    expect(await screen.findByText(/your changes are saved on this device/)).toBeTruthy();
    expect(screen.getByText('1 change waiting to sync')).toBeTruthy();
    network = true;
    fireEvent.click(screen.getByRole('button', { name: 'Sync now' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Accept: Cannot accept a cancelled work order');
    await waitFor(() => expect(screen.queryByText(/waiting to sync/)).toBeNull());
  });

  it('in progress: ticks the checklist and logs time; reads cached jobs when the list cannot load', async () => {
    const events: Array<Record<string, unknown>> = [];
    let listFails = false;
    const api = fetchWith(async (req) => {
      const url = req.url.replace(API, '');
      if (url === '/me') return ok(meFixture(['fm'], ['fm.workorder.read', 'fm.workorder.execute'], TECH));
      if (url.startsWith('/fm/me/work-orders')) return listFails ? json(503, { title: 'Unavailable', status: 503 }) : ok({ data: [{ ...JOB, status: 'in_progress' }], nextCursor: null });
      if (url === '/fm/me/sync') {
        const body = (await req.json()) as { events: Array<Record<string, unknown> & { clientEventId: string }> };
        events.push(...body.events);
        return ok({ results: body.events.map((e) => result(e.clientEventId, 'applied')), applied: body.events.length, rejected: 0, duplicates: 0 });
      }
      return new Response(null, { status: 404 });
    });
    const first = renderProduct(fmProduct, '/field', session(), api);
    const job = await screen.findByRole('listitem', { name: 'Job WO-000201' });
    fireEvent.click(within(job).getByLabelText(/Mop floor/));
    await waitFor(() => expect(events[0]).toMatchObject({ type: 'checklist', items: [{ id: 'c1', done: true }] }));
    fireEvent.change(within(job).getByLabelText('Minutes worked'), { target: { value: '45' } });
    fireEvent.click(within(job).getByRole('button', { name: 'Log time' }));
    await waitFor(() => expect(events[1]).toMatchObject({ type: 'time_entry', minutes: 45 }));
    expect(within(job).getByRole('button', { name: 'Put on hold' }).hasAttribute('disabled')).toBe(true); // needs a reason
    await noSerious(first.container);
    cleanup();

    listFails = true;
    renderProduct(fmProduct, '/field', session(), api);
    expect(await screen.findByText(/Showing your jobs as of/)).toBeTruthy();
    expect(screen.getByRole('listitem', { name: 'Job WO-000201' })).toBeTruthy();
  });

  it('is for technicians and contractors only', async () => {
    renderProduct(fmProduct, '/field', session(), jsonFetch((req) => (req.url.endsWith('/me') ? ok(meFixture(['fm'], ['fm.workorder.read'])) : ok({ data: [] }))));
    expect(await screen.findByText('The field app is for technicians and contractors')).toBeTruthy();
  });
});

describe('QA-D19: signing out removes the field data from the device', () => {
  const offlineApi = () =>
    fetchWith(async (req) => {
      const url = req.url.replace(API, '');
      if (url === '/me') return ok(meFixture(['fm'], ['fm.workorder.read', 'fm.workorder.execute'], TECH));
      if (url.startsWith('/fm/me/work-orders')) return ok({ data: [JOB], nextCursor: null });
      return new Response(null, { status: 404 });
    });
  const fieldKeys = () => Object.keys(window.localStorage).filter((k) => k.startsWith('vertex.field.')).sort();

  it('unsent changes: asks first; "Stay signed in" keeps them; "Sign out and delete" removes every field key', async () => {
    window.localStorage.setItem('vertex.field.queue.v1.someone-else', '[]'); // an earlier user of a shared device
    window.localStorage.setItem('vertex.other.setting', 'kept');
    setOnline(false);
    const auth = session();
    const { container } = renderProduct(fmProduct, '/field', auth, offlineApi());
    const job = await screen.findByRole('listitem', { name: 'Job WO-000201' });
    fireEvent.click(within(job).getByRole('button', { name: 'Decline' }));
    expect(await screen.findByText('1 change waiting to sync')).toBeTruthy();
    expect(fieldKeys()).toEqual(['vertex.field.jobs.v1.u1', 'vertex.field.queue.v1.someone-else', 'vertex.field.queue.v1.u1']);

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    const dialog = await screen.findByRole('alertdialog', { name: '1 change has not been sent' });
    expect(dialog.textContent).toContain('Signing out deletes it from this device');
    await noSerious(container);
    expect(auth.logout).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Stay signed in' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(JSON.parse(window.localStorage.getItem('vertex.field.queue.v1.u1')!)).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Sign out and delete' }));
    await waitFor(() => expect(auth.logout).toHaveBeenCalledTimes(1));
    expect(fieldKeys()).toEqual([]);
    expect(window.localStorage.getItem('vertex.other.setting')).toBe('kept');
  });

  it('nothing unsent: signs out at once and removes the job cache', async () => {
    const auth = session();
    renderProduct(fmProduct, '/field', auth, offlineApi());
    await screen.findByRole('listitem', { name: 'Job WO-000201' });
    await waitFor(() => expect(fieldKeys()).toEqual(['vertex.field.jobs.v1.u1']));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(auth.logout).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(fieldKeys()).toEqual([]);
  });
});

// The screen reads permissions, not role scope; the API applies the client scope.
const CLIENT = [{ role: 'fm_client', scopeType: 'tenant', scopeId: null }];
const REQ = { id: 'r1', number: 'SR-000012', propertyId: 'p1', propertyName: 'A Tower', category: 'cleaning', description: 'Spill in lobby', status: 'converted', createdAt: '2026-11-28T00:00:00.000Z', requestedByMe: true, workOrder: { id: 'w1', number: 'WO-000201', status: 'completed', scheduledStart: '2026-12-01T22:00:00.000Z', completedAt: '2026-12-02T01:00:00.000Z' } };
const DETAIL = { ...REQ, timeline: [{ at: '2026-11-28T00:00:00.000Z', step: 'Submitted', detail: null }, { at: '2026-11-28T01:00:00.000Z', step: 'Scheduled', detail: 'for 2026-12-01T22:00:00.000Z' }, { at: '2026-12-01T22:10:00.000Z', step: 'Technician on site', detail: null }, { at: '2026-12-02T01:00:00.000Z', step: 'Work completed', detail: null }], completion: { photos: 2, minutesOnSite: 170 } };

describe('BACKEND_AUDIT M10: FM customer portal', () => {
  it('lists my requests with their progress, raises one with the exact body, and has an approvals tab', async () => {
    const raised: unknown[] = [];
    const api = fetchWith(async (req) => {
      const url = req.url.replace(API, '');
      if (url === '/me') return ok(meFixture(['fm'], ['fm.request.create', 'fm.workorder.read', 'fm.approval.decide'], CLIENT));
      if (url === '/fm/portal/requests' && req.method === 'POST') {
        raised.push(await req.json());
        return json(201, { ...DETAIL, id: 'r2', status: 'submitted', workOrder: null, timeline: [DETAIL.timeline[0]], completion: null });
      }
      if (url === '/fm/portal/requests') return ok({ data: [REQ] });
      if (url === '/fm/portal/requests/r1') return ok(DETAIL);
      if (url.startsWith('/fm/work-orders/property-options')) return ok({ data: [{ id: 'p1', name: 'A Tower', code: null }] });
      if (url.startsWith('/approvals')) return ok({ data: [] });
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(fmProduct, '/fm-portal', session(), api);
    const list = await screen.findByRole('list', { name: 'My requests' });
    expect(within(list).getByText('Completed')).toBeTruthy();
    expect(within(list).getByText(/by you/)).toBeTruthy();
    fireEvent.click(within(list).getByRole('button', { name: 'Show progress' }));
    const timeline = await screen.findByRole('list', { name: 'Timeline of SR-000012' });
    expect(within(timeline).getAllByRole('listitem').map((li) => li.textContent?.replace(/^.*?(Submitted|Scheduled|Technician on site|Work completed)/, '$1'))).toEqual(['Submitted', 'Scheduled · for 2026-12-01T22:00:00.000Z', 'Technician on site', 'Work completed']);
    expect(screen.getByText('170 minutes on site · 2 photos')).toBeTruthy();
    await noSerious(container);

    const nav = screen.getByRole('navigation', { name: 'Portal' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Raise a request' }));
    const form = await screen.findByRole('form', { name: 'Raise a request' });
    fireEvent.change(within(form).getByLabelText('What kind of problem'), { target: { value: 'plumbing' } });
    fireEvent.change(within(form).getByLabelText('Describe it'), { target: { value: 'Tap leaking in unit 4' } });
    fireEvent.click(within(form).getByLabelText(/Staff may enter/));
    fireEvent.change(within(form).getByLabelText('Access window (optional)'), { target: { value: 'after 9am' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Raise request' }));
    await waitFor(() => expect(raised).toEqual([{ propertyId: 'p1', category: 'plumbing', description: 'Tap leaking in unit 4', accessConsent: { granted: true, window: 'after 9am' } }]));
    expect(await screen.findByRole('list', { name: 'My requests' })).toBeTruthy(); // back to the list

    fireEvent.click(within(nav).getByRole('button', { name: 'Approvals' }));
    expect(await screen.findByRole('heading', { name: 'Approvals' })).toBeTruthy();
  });

  it('shows the empty state, the API error, and who the portal is for', async () => {
    renderProduct(fmProduct, '/fm-portal', session(), jsonFetch((req) => (req.url.endsWith('/me') ? ok(meFixture(['fm'], ['fm.request.create'], CLIENT)) : ok({ data: [] }))));
    expect(await screen.findByText('No requests yet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approvals' })).toBeNull();
    cleanup();
    renderProduct(fmProduct, '/fm-portal', session(), jsonFetch((req) => (req.url.endsWith('/me') ? ok(meFixture(['fm'], ['fm.request.create'], CLIENT)) : json(503, { title: 'Portal unavailable', status: 503 }))));
    expect(await screen.findByText('Portal unavailable')).toBeTruthy();
    cleanup();
    renderProduct(fmProduct, '/fm-portal', session(), jsonFetch((req) => (req.url.endsWith('/me') ? ok(meFixture(['fm'], ['fm.workorder.read'])) : ok({ data: [] }))));
    expect(await screen.findByText('The customer portal is for FM clients')).toBeTruthy();
  });
});
