// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkInJob, createAsset, createPortalRequest, fetchComplianceRecords, fetchMyWorkOrders, fetchPortalRequests, logTime, nextActions, supplierIdsOf, tickChecklist, transitionJob } from './fieldApi';
import { contactName, createContact, fetchContacts } from './contactsApi';
import { currencySymbol, fetchMe, resetMe } from './meApi';

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
  resetMe();
});
afterEach(() => vi.restoreAllMocks());
const ok = (body: unknown) => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(body), { status: 200 }));
const body = (f: ReturnType<typeof ok>, i: number) => JSON.parse(String(f.mock.calls[i][1]?.body));

describe('field jobs API (technician / contractor)', () => {
  it('lists my work orders', async () => {
    const f = ok({ data: [{ id: 'w' }], nextCursor: null });
    expect((await fetchMyWorkOrders({ status: 'assigned' })).data).toHaveLength(1);
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/fm/me/work-orders?limit=100&status=assigned');
  });

  it('sends transitions, check-in, checklist and time with the shapes the API validates', async () => {
    const f = ok({ id: 'w1' });
    await transitionJob('w1', 'on_hold', { reason: 'awaiting_parts' });
    expect(body(f, 0)).toMatchObject({ to: 'on_hold', reason: 'awaiting_parts' });
    expect(body(f, 0).clientEventId).toMatch(/^[0-9a-f-]{36}$/);
    await checkInJob('w1', { lat: -33.8, lng: 151.2 });
    expect(f.mock.calls[1][0]).toBe('http://api.test/api/v1/fm/work-orders/w1/check-in');
    expect(body(f, 1).geo).toEqual({ lat: -33.8, lng: 151.2 });
    await tickChecklist('w1', [{ id: 'c1', done: true }]);
    expect(body(f, 2)).toEqual({ items: [{ id: 'c1', done: true }] });
    await logTime('w1', 45);
    expect(body(f, 3)).toEqual({ minutes: 45 });
  });

  it('offers only the moves the state machine allows the assignee', () => {
    expect(nextActions('assigned')).toEqual(['accepted', 'declined']);
    expect(nextActions('in_progress')).toEqual(['on_hold', 'completed']);
    expect(nextActions('completed')).toEqual([]);
  });

  it('creates an asset without blank optional fields', async () => {
    const f = ok({ id: 'a1' });
    await createAsset({ propertyId: 'p', assetTypeId: 't', code: ' AHU-1 ', name: 'AHU', make: '', serial: 'S1', condition: 2 });
    expect(body(f, 0)).toEqual({ propertyId: 'p', assetTypeId: 't', code: 'AHU-1', name: 'AHU', serial: 'S1', condition: 2 });
  });

  it('reads and raises portal requests', async () => {
    const f = ok({ data: [] });
    await fetchPortalRequests();
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/fm/portal/requests');
    await createPortalRequest({ propertyId: 'p', category: 'Plumbing', description: 'Leak' });
    expect(body(f, 1)).toEqual({ propertyId: 'p', category: 'Plumbing', description: 'Leak' });
  });

  it('finds the contractor company and its compliance records', async () => {
    expect(supplierIdsOf([{ role: 'contractor', scopeType: 'supplier', scopeId: 's1' }, { role: 'technician', scopeType: 'tenant', scopeId: null }])).toEqual(['s1']);
    const f = ok({ data: [] });
    await fetchComplianceRecords('s1');
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/suppliers/s1/compliance-records');
  });
});

describe('contacts API', () => {
  it('searches and creates without blank fields', async () => {
    const f = ok({ data: [], nextCursor: null });
    await fetchContacts({ q: 'smith' });
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/contacts?limit=100&q=smith');
    await createContact({ kind: 'person', firstName: 'Ann', lastName: '', email: ' ', roles: ['owner'] });
    expect(body(f, 1)).toEqual({ kind: 'person', firstName: 'Ann', roles: ['owner'] });
    expect(contactName({ kind: 'company', firstName: null, lastName: null, companyName: 'Acme' })).toBe('Acme');
  });
});

describe('GET /me', () => {
  it('loads once and normalises missing fields', async () => {
    const f = ok({ user: { id: 'u', email: 'e', name: 'N' }, tenant: { id: 't', name: 'T', currency: 'AUD' } });
    const [a, b] = await Promise.all([fetchMe(), fetchMe()]);
    expect(f).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(a.permissions).toEqual([]);
    expect(a.tenants).toEqual([]);
    expect(currencySymbol('AUD')).toBe('$');
  });
});
