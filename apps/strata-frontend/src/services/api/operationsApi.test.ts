// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  acceptQuote,
  addMotion,
  createMeeting,
  createQuoteRequest,
  createSupplier,
  fetchMeetings,
  fetchSuppliers,
  fetchWorkOrders,
  isoFromLocal,
  moveMeeting,
  moveWorkOrder,
  recordAttendance,
  recordQuote,
  safeLink,
  setSupplierStatus,
  tradesFromText,
} from './operationsApi';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
afterEach(() => vi.restoreAllMocks());

const call = (f: { mock: { calls: unknown[][] } }, i = 0) => {
  const [url, init] = f.mock.calls[i] as [string, RequestInit | undefined];
  return { url, method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined };
};

describe('meetings API', () => {
  it('lists the meetings of a scheme', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ data: [{ id: 'm1', videoLink: 'https://meet.example/x' }] }));
    const list = await fetchMeetings('s1');
    expect(call(f).url).toBe('http://api.test/api/v1/strata/schemes/s1/meetings');
    expect(list[0]?.videoLink).toBe('https://meet.example/x');
  });

  it('creates a meeting with its video link', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ id: 'm1' }, 201));
    await createMeeting('s1', { type: 'agm', scheduledAt: '2027-02-01T08:00:00.000Z', mode: 'hybrid', location: 'Common room', videoLink: 'https://meet.example/agm', quorumPct: 25 });
    const c = call(f);
    expect(c.url).toBe('http://api.test/api/v1/strata/schemes/s1/meetings');
    expect(c.method).toBe('POST');
    expect(c.body).toEqual({ type: 'agm', scheduledAt: '2027-02-01T08:00:00.000Z', mode: 'hybrid', location: 'Common room', videoLink: 'https://meet.example/agm', quorumPct: 25 });
  });

  it('adds a motion, records attendance and moves the meeting', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ id: 'x' }));
    await addMotion('m1', { title: 'Adopt budget', resolutionType: 'ordinary' });
    await recordAttendance('m1', ['l1', 'l2']);
    await moveMeeting('m1', 'notice_issued');
    expect(call(f, 0)).toEqual({ url: 'http://api.test/api/v1/strata/meetings/m1/motions', method: 'POST', body: { title: 'Adopt budget', resolutionType: 'ordinary' } });
    expect(call(f, 1)).toEqual({ url: 'http://api.test/api/v1/strata/meetings/m1/attendance', method: 'POST', body: { lotIds: ['l1', 'l2'] } });
    expect(call(f, 2)).toEqual({ url: 'http://api.test/api/v1/strata/meetings/m1/transitions', method: 'POST', body: { to: 'notice_issued' } });
  });

  it('surfaces the API reason when a move is refused', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ detail: '3 of 10 lots represented; 25% is needed', code: 'QUORUM_NOT_MET' }, 422));
    await expect(moveMeeting('m1', 'open')).rejects.toMatchObject({ status: 422, message: '3 of 10 lots represented; 25% is needed' });
  });

  it('turns a local date and time into an ISO instant, and rejects anything else', () => {
    expect(isoFromLocal('2027-02-01T18:30')).toBe(new Date('2027-02-01T18:30').toISOString());
    expect(isoFromLocal('')).toBeNull();
    expect(isoFromLocal('2027-02-01')).toBeNull();
  });

  it('only shows http(s) meeting links as links', () => {
    expect(safeLink('https://meet.example/agm')).toBe('https://meet.example/agm');
    expect(safeLink('javascript:alert(1)')).toBeNull();
    expect(safeLink('not a url')).toBeNull();
    expect(safeLink(null)).toBeNull();
  });
});

describe('works API', () => {
  it('lists the works orders of a scheme', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ data: [] }));
    expect(await fetchWorkOrders('s1')).toEqual([]);
    expect(call(f).url).toBe('http://api.test/api/v1/strata/work-orders?schemeId=s1');
  });

  it('creates a quote request, records and accepts a quote, and moves a works order', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ id: 'x' }));
    await createQuoteRequest('s1', { title: 'Roof', scope: 'Fix leak', estimateCents: 120_000, supplierIds: ['sup1'] });
    await recordQuote('qr1', { supplierId: 'sup1', amountCents: 100_000, gstCents: 10_000 });
    await acceptQuote('q1');
    await moveWorkOrder('wo1', 'issued');
    expect(call(f, 0)).toEqual({ url: 'http://api.test/api/v1/strata/schemes/s1/quote-requests', method: 'POST', body: { title: 'Roof', scope: 'Fix leak', estimateCents: 120_000, supplierIds: ['sup1'] } });
    expect(call(f, 1)).toEqual({ url: 'http://api.test/api/v1/strata/quote-requests/qr1/quotes', method: 'POST', body: { supplierId: 'sup1', amountCents: 100_000, gstCents: 10_000 } });
    expect(call(f, 2)).toMatchObject({ url: 'http://api.test/api/v1/strata/quotes/q1/accept', method: 'POST' });
    expect(call(f, 3)).toEqual({ url: 'http://api.test/api/v1/strata/work-orders/wo1/transitions', method: 'POST', body: { to: 'issued' } });
  });
});

describe('suppliers API', () => {
  it('follows the cursor to read every supplier', async () => {
    const pages = [{ data: [{ id: 'a' }], nextCursor: 'c2' }, { data: [{ id: 'b' }], nextCursor: null }];
    let i = 0;
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(pages[i++]));
    expect((await fetchSuppliers()).map((s) => s.id)).toEqual(['a', 'b']);
    expect(call(f, 1).url).toContain('cursor=c2');
  });

  it('creates a supplier and changes its status', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ id: 'sup1' }));
    await createSupplier({ name: 'Acme Plumbing', taxId: '12345678901', trades: ['plumbing'] });
    await setSupplierStatus('sup1', 'inactive');
    expect(call(f, 0)).toEqual({ url: 'http://api.test/api/v1/suppliers', method: 'POST', body: { name: 'Acme Plumbing', taxId: '12345678901', trades: ['plumbing'] } });
    expect(call(f, 1)).toEqual({ url: 'http://api.test/api/v1/suppliers/sup1', method: 'PATCH', body: { status: 'inactive' } });
  });

  it('normalises typed trades to the API format', () => {
    expect(tradesFromText('Plumbing, Fire Safety, fire-safety, , x')).toEqual(['plumbing', 'fire_safety']);
  });
});
