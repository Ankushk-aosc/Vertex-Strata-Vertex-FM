/**
 * BACKEND_AUDIT M2: the Strata Works screen on the real API shapes (works.service.ts DTOs, OPENAPI QuoteRequest /
 * Quote / StrataWorkOrder): quote requests, raising one (exact request), the quote comparison, acceptance and the
 * BR-ST-17 refusal, works-order moves, empty and error states, the permission gate and accessibility (axe).
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { apiPath, fakeAuth, jsonFetch, meFixture, ok, renderProduct } from '@vertex/web-platform/testing';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { strataProduct } from './product';

const session = () => fakeAuth({ accessToken: 'tok', expired: false });
const PERMS = ['strata.scheme.read', 'strata.workorder.manage', 'supplier.manage'];
const AUD = (amountCents: number) => ({ amountCents, currency: 'AUD' });
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const asyncFetch = (handler: (req: Request) => Promise<Response>) => jsonFetch(handler as unknown as (req: Request) => Response);
const noSerious = async (el: Element) => {
  const res = await axe.run(el, { rules: { 'color-contrast': { enabled: false } } });
  expect(res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
};

const SCHEMES = { data: [{ id: 's1', name: 'Harbour View', registrationNo: 'SP-100' }], nextCursor: null };
const SUPPLIERS = {
  data: [
    { id: 'sup1', name: 'Brush & Co', status: 'active', complianceStatus: 'compliant' },
    { id: 'sup2', name: 'Roller Bros', status: 'active', complianceStatus: 'expiring' },
    { id: 'sup3', name: 'Lapsed Painters', status: 'active', complianceStatus: 'non_compliant' },
  ],
  nextCursor: null,
};
const REQUEST = { id: 'qr1', schemeId: 's1', title: 'Repaint stairwell', scope: 'Stairwell A', estimate: AUD(800_000), dueDate: '2027-01-31', status: 'open', createdAt: '2026-11-27T00:00:00.000Z' };
const quote = (id: string, supplierId: string, supplierName: string, status: string, amount: number | null) => ({
  id,
  quoteRequestId: 'qr1',
  supplierId,
  supplierName,
  supplierComplianceStatus: 'compliant',
  amount: amount == null ? null : AUD(amount),
  gst: amount == null ? null : AUD(amount / 10),
  total: amount == null ? null : AUD(amount * 1.1),
  validUntil: amount == null ? null : '2027-03-31',
  documentId: null,
  status,
  receivedAt: amount == null ? null : '2026-11-27T00:00:00.000Z',
});
const DETAIL = {
  ...REQUEST,
  quotes: [quote('q1', 'sup1', 'Brush & Co', 'received', 600_000), quote('q2', 'sup2', 'Roller Bros', 'invited', null)],
  rules: { multipleQuotesAbove: AUD(500_000), committeeThreshold: AUD(500_000), quotesReceived: 1, quotesRequired: 2 },
};
const WO = { id: 'w1', number: 'SWO-000001', schemeId: 's1', supplierId: 'sup1', supplierName: 'Brush & Co', quoteId: 'q1', scope: 'Stairwell A', approvedAmount: AUD(660_000), status: 'draft', createdAt: '2026-11-27T00:00:00.000Z' };

afterEach(cleanup);

describe('BACKEND_AUDIT M2: Strata Works screen', () => {
  it('lists quote requests and works orders, raises a request with the exact body, and moves a works order', async () => {
    const created: unknown[] = [];
    const moves: unknown[] = [];
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url.startsWith('/suppliers')) return ok(SUPPLIERS);
      if (url === '/strata/schemes/s1/quote-requests' && req.method === 'POST') {
        created.push(await req.json());
        return json(201, { ...DETAIL, id: 'qr2', title: 'Clean gutters', quotes: [] });
      }
      if (url === '/strata/schemes/s1/quote-requests') return ok({ data: [{ ...REQUEST, quotesReceived: 1, suppliersInvited: 2 }] });
      if (url.startsWith('/strata/quote-requests/')) return ok(DETAIL);
      if (url === '/strata/work-orders?schemeId=s1') return ok({ data: [WO] });
      if (url === '/strata/work-orders/w1/transitions') {
        moves.push(await req.json());
        return ok({ ...WO, status: 'issued' });
      }
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(strataProduct, '/app/strata/works', session(), api);
    expect(await screen.findByRole('heading', { name: 'Works' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Repaint stairwell' })).toBeTruthy();
    expect(screen.getByText('1 of 2 received')).toBeTruthy();
    expect(await screen.findByText('SWO-000001')).toBeTruthy();
    expect(screen.getByText('$6,600.00')).toBeTruthy();
    await noSerious(container);

    fireEvent.click(screen.getByRole('button', { name: 'New quote request' }));
    const form = await screen.findByRole('form', { name: 'New quote request' });
    fireEvent.change(within(form).getByLabelText('Title'), { target: { value: 'Clean gutters' } });
    fireEvent.change(within(form).getByLabelText('Scope of works'), { target: { value: 'All gutters, both blocks' } });
    fireEvent.change(within(form).getByLabelText('Estimate (AUD, optional)'), { target: { value: '1,250.50' } });
    fireEvent.click(await within(form).findByLabelText(/Brush & Co/));
    // non-compliant suppliers are not offered (BR-SUP-01)
    expect(within(form).queryByLabelText(/Lapsed Painters/)).toBeNull();
    fireEvent.click(within(form).getByLabelText(/Roller Bros/));
    fireEvent.click(within(form).getByRole('button', { name: 'Raise quote request' }));
    await waitFor(() => expect(created).toHaveLength(1));
    expect(created[0]).toEqual({ title: 'Clean gutters', scope: 'All gutters, both blocks', estimateCents: 125_050, supplierIds: ['sup1', 'sup2'] });

    fireEvent.click(screen.getByRole('button', { name: 'Issue SWO-000001' }));
    await waitFor(() => expect(moves).toEqual([{ to: 'issued' }]));
  });

  it('compares quotes, shows the BR-ST-17 refusal, and reports committee routing on acceptance', async () => {
    let accepted = 0;
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/schemes/s1/quote-requests') return ok({ data: [{ ...REQUEST, quotesReceived: 1, suppliersInvited: 2 }] });
      if (url === '/strata/quote-requests/qr1') return ok(DETAIL);
      if (url === '/strata/work-orders?schemeId=s1') return ok({ data: [] });
      if (url === '/strata/quotes/q1/accept') {
        accepted++;
        if (accepted === 1) return json(422, { title: 'Validation failed', status: 422, code: 'VALIDATION_FAILED', errors: [{ path: '/quotes', code: 'QUOTES_REQUIRED', message: '2 received quotes are required above 5000.00 AUD (BR-ST-17); 1 received' }] });
        return ok({ quote: { ...DETAIL.quotes[0], status: 'pending_approval' }, status: 'pending_approval', approvalId: 'ap1', workOrder: null });
      }
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(strataProduct, '/app/strata/works', session(), api);
    fireEvent.click(await screen.findByRole('button', { name: 'Repaint stairwell' }));
    const table = await screen.findByRole('table', { name: 'Quotes compared' });
    const row = within(table).getByText('Brush & Co').closest('tr')!;
    expect(within(row).getByText('$6,000.00')).toBeTruthy();
    expect(within(row).getByText('$600.00')).toBeTruthy();
    expect(within(row).getByText('$6,600.00')).toBeTruthy();
    expect(screen.getByText(/two are needed above \$5,000.00/)).toBeTruthy();
    expect(await screen.findByText('No works orders yet')).toBeTruthy();
    await noSerious(container);

    fireEvent.click(within(row).getByRole('button', { name: 'Accept Brush & Co' }));
    expect((await screen.findByRole('alert')).textContent).toContain('BR-ST-17');
    fireEvent.click(within(row).getByRole('button', { name: 'Accept Brush & Co' }));
    expect(await screen.findByText('Sent to the committee for approval.')).toBeTruthy();
  });

  it('shows the API error, and is not shown without strata.workorder.manage', async () => {
    renderProduct(strataProduct, '/app/strata/works', session(), jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/schemes/s1/quote-requests') return new Response(JSON.stringify({ title: 'Works unavailable', status: 503 }), { status: 503, headers: { 'content-type': 'application/problem+json' } });
      if (url === '/strata/work-orders?schemeId=s1') return ok({ data: [] });
      return new Response(null, { status: 404 });
    }));
    expect(await screen.findByText('Works unavailable')).toBeTruthy();
    cleanup();

    renderProduct(strataProduct, '/app/strata/works', session(), jsonFetch((req) => (apiPath(req) === '/me' ? ok(meFixture(['strata'], ['strata.scheme.read'])) : ok({ data: [] }))));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Works' })).toBeNull());
    expect(await screen.findByText('We couldn’t find that page')).toBeTruthy();
  });
});
