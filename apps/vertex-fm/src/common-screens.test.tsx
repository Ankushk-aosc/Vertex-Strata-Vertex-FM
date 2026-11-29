/**
 * Shared Common screens in the FM app (@vertex/web-platform common-screens.tsx; BACKEND_AUDIT B11, B12):
 *  - Approvals: an FM client decides a work-order variation; reject asks for confirmation; "Only mine" sends mine=true.
 *  - Suppliers & compliance: list, search and filter, create, compliance records, verify, and permission-gated controls.
 * Mocks use the API's real response shapes (approvalDto, supplierDto, recordDto).
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { apiPath, fakeAuth, jsonFetch, meFixture, ok, renderProduct } from '@vertex/web-platform/testing';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { fmProduct } from './product';

const session = () => fakeAuth({ accessToken: 'tok', expired: false });
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const asyncFetch = (handler: (req: Request) => Promise<Response>) => jsonFetch(handler as unknown as (req: Request) => Response);
const noSerious = async (el: Element) => {
  const res = await axe.run(el, { rules: { 'color-contrast': { enabled: false } } });
  expect(res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
};

afterEach(cleanup);

describe('Approvals in the FM app', () => {
  it('an fm_client sees its pending variation, approves it, and rejecting asks for confirmation first', async () => {
    const approvals: Array<{ id: string; subjectType: string; subjectId: string; title: string; status: string; amount: { amountCents: number; currency: string }; expiresAt: string | null }> = [
      { id: 'ap1', subjectType: 'variation', subjectId: 'wo-1', title: 'Variation for WO-000042: replace pump', status: 'pending', amount: { amountCents: 185_000, currency: 'AUD' }, expiresAt: '2026-12-10T00:00:00Z' },
      { id: 'ap2', subjectType: 'variation', subjectId: 'wo-2', title: 'Variation for WO-000043: extra labour', status: 'pending', amount: { amountCents: 40_000, currency: 'AUD' }, expiresAt: null },
    ];
    const queries: string[] = [];
    const decisions: Array<{ id: string; body: unknown }> = [];
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['fm'], ['fm.approval.decide', 'fm.workorder.read'], [{ role: 'fm_client', scopeType: 'client', scopeId: 'c1' }] as unknown as Parameters<typeof meFixture>[2]));
      if (url.startsWith('/approvals?') && req.method === 'GET') {
        queries.push(url);
        return ok({ data: approvals.filter((a) => a.status === 'pending') });
      }
      const m = url.match(/^\/approvals\/(ap\d)\/decision$/);
      if (m && req.method === 'POST') {
        const body = await req.json();
        decisions.push({ id: m[1]!, body });
        approvals.find((a) => a.id === m[1])!.status = (body as { decision: string }).decision === 'approve' ? 'approved' : 'rejected';
        return ok({ id: m[1], status: 'approved' });
      }
      return new Response(null, { status: 404 });
    });

    const { container } = renderProduct(fmProduct, '/app/common/approvals', session(), api);
    expect(await screen.findByRole('heading', { name: 'Approvals' })).toBeTruthy();
    const row = (await screen.findByText('Variation for WO-000042: replace pump')).closest('tr')!;
    expect(within(row).getByText('Work order variation')).toBeTruthy();
    expect(within(row).getByText('$1,850.00')).toBeTruthy();
    expect(within(row).getByText('2026-12-10')).toBeTruthy();
    expect(queries[0]).toContain('mine=true');
    await noSerious(container);

    fireEvent.click(within(row).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(decisions).toEqual([{ id: 'ap1', body: { decision: 'approve' } }]));

    const other = (await screen.findByText('Variation for WO-000043: extra labour')).closest('tr')!;
    fireEvent.click(within(other).getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Reject this request?' });
    expect(within(dialog).getByText(/The work order is cancelled/)).toBeTruthy();
    expect(decisions).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(decisions[1]).toEqual({ id: 'ap2', body: { decision: 'reject' } }));

    fireEvent.click(screen.getByLabelText('Only requests I can decide'));
    await waitFor(() => expect(queries.at(-1)).not.toContain('mine=true'));
  });

  it('a user without approval permissions gets the not-found page', async () => {
    renderProduct(fmProduct, '/app/common/approvals', session(), jsonFetch((req) => (apiPath(req) === '/me' ? ok(meFixture(['fm'], ['fm.workorder.read'])) : ok({ data: [] }))));
    expect(await screen.findByText('We couldn’t find that page')).toBeTruthy();
  });
});

describe('Suppliers & compliance in the FM app', () => {
  const supplier = (over: Record<string, unknown> = {}) => ({
    id: 's1',
    name: 'Sparks Electrical',
    taxId: '51824753556',
    trades: ['electrical'],
    email: 'jobs@sparks.test',
    phone: null,
    address: null,
    status: 'active',
    complianceStatus: 'non_compliant',
    bankAccount: { last4: '4321', changedAt: '2026-10-01T00:00:00Z' },
    ...over,
  });

  it('shows a bank details change waiting for a second approver and the payment hold after one (dual control)', async () => {
    const held = supplier({
      bankAccount: { last4: '4321', changedAt: '2026-11-28T00:00:00Z', paymentHoldUntil: new Date(Date.now() + 3_600_000).toISOString() },
      pendingBankChange: { id: 'c1', last4: '8888', requestedAt: '2026-11-28T01:00:00Z', approvalId: 'a1' },
    });
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      const path = url.split('?')[0];
      if (url === '/me') return ok(meFixture(['fm'], ['supplier.manage', 'supplier.compliance.upload']));
      if (path === '/suppliers' && req.method === 'GET') return ok({ data: [held], nextCursor: null, hasMore: false });
      if (path === '/suppliers/s1') return ok(held);
      if (path === '/suppliers/s1/compliance-records') return ok({ data: [] });
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(fmProduct, '/app/common/suppliers', session(), api);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Sparks Electrical' }));
    expect(await screen.findByText('•••• 4321')).toBeTruthy();
    expect(screen.getByText(/Change to •••• 8888 is waiting for a second approver/)).toBeTruthy();
    expect(screen.getByText(/Payments are on hold until/)).toBeTruthy();
    expect(screen.queryByText(/8888.*paid/)).toBeNull();
    await noSerious(container);
  });

  it('lists, filters and opens a supplier, adds a compliance record and verifies a pending one', async () => {
    const suppliers = [supplier(), supplier({ id: 's2', name: 'Aqua Plumbing', trades: ['plumbing'], complianceStatus: 'compliant', bankAccount: null })];
    type Rec = { id: string; supplierId: string; typeId: string; typeCode: string; number: string | null; issuer: string | null; coverCents: number | null; issueDate: string | null; expiryDate: string | null; documentId: string | null; status: string; verifiedBy: string | null; verifiedAt: string | null };
    const records: Rec[] = [{ id: 'r1', supplierId: 's1', typeId: 't1', typeCode: 'PUBLIC_LIABILITY', number: 'PL-998', issuer: 'QBE', coverCents: 2_000_000_000, issueDate: null, expiryDate: '2027-06-30', documentId: null, status: 'pending_review', verifiedBy: null, verifiedAt: null }];
    const listQueries: string[] = [];
    const posted: Array<{ url: string; body: unknown }> = [];
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      const path = url.split('?')[0];
      if (url === '/me') return ok(meFixture(['fm'], ['supplier.manage', 'supplier.compliance.upload', 'supplier.compliance.verify', 'fm.workorder.read']));
      if (path === '/suppliers' && req.method === 'GET') {
        listQueries.push(url);
        const q = new URLSearchParams(url.split('?')[1] ?? '');
        const rows = suppliers.filter((s) => (!q.get('complianceStatus') || s.complianceStatus === q.get('complianceStatus')) && (!q.get('q') || s.name.toLowerCase().includes(q.get('q')!.toLowerCase())));
        return ok({ data: rows, nextCursor: null, hasMore: false });
      }
      if (path === '/suppliers/s1' && req.method === 'GET') return ok(suppliers[0]);
      if (path === '/suppliers/s1/compliance-records' && req.method === 'GET') return ok({ data: records });
      if (path === '/suppliers/s1/compliance-records' && req.method === 'POST') {
        const body = await req.json();
        posted.push({ url: path, body });
        records.unshift({ ...records[0]!, id: 'r2', typeCode: 'WORKERS_COMP', number: 'WC-1', issuer: null, coverCents: null, expiryDate: '2027-01-31', status: 'pending_review' });
        return json(201, records[0]);
      }
      if (path === '/compliance-records/r1/verify' && req.method === 'POST') {
        posted.push({ url: path, body: null });
        records.find((r) => r.id === 'r1')!.status = 'verified';
        return ok(records.find((r) => r.id === 'r1'));
      }
      return new Response(null, { status: 404 });
    });

    const { container } = renderProduct(fmProduct, '/app/common/suppliers', session(), api);
    expect(await screen.findByRole('heading', { name: 'Suppliers & compliance' })).toBeTruthy();
    expect(await screen.findByText('Sparks Electrical')).toBeTruthy();
    expect(screen.getByText('Aqua Plumbing')).toBeTruthy();
    const list = screen.getByRole('table', { name: 'Suppliers' });
    expect(within(list).getByText('Not compliant')).toBeTruthy();
    expect(within(list).getByText('Compliant')).toBeTruthy();
    await noSerious(container);

    fireEvent.change(screen.getByRole('combobox', { name: 'Compliance status' }), { target: { value: 'non_compliant' } });
    await waitFor(() => expect(listQueries.at(-1)).toContain('complianceStatus=non_compliant'));
    await waitFor(() => expect(screen.queryByText('Aqua Plumbing')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Open Sparks Electrical' }));
    expect(await screen.findByText('•••• 4321')).toBeTruthy();
    expect(await screen.findByText('PL-998')).toBeTruthy();
    expect(screen.getByText('$20,000,000.00')).toBeTruthy();

    const form = screen.getByRole('form', { name: 'Add compliance record' });
    fireEvent.change(within(form).getByLabelText('Type'), { target: { value: 'WORKERS_COMP' } });
    fireEvent.change(within(form).getByLabelText('Policy or licence number'), { target: { value: 'WC-1' } });
    fireEvent.change(within(form).getByLabelText('Expiry date'), { target: { value: '2027-01-31' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add record' }));
    await waitFor(() => expect(posted[0]).toEqual({ url: '/suppliers/s1/compliance-records', body: { typeCode: 'WORKERS_COMP', number: 'WC-1', expiryDate: '2027-01-31' } }));
    expect(await screen.findByText('WC-1')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Verify Public liability insurance' }));
    await waitFor(() => expect(posted.some((p) => p.url === '/compliance-records/r1/verify')).toBe(true));
  });

  it('creates a supplier with only the fields that were filled in', async () => {
    const created: unknown[] = [];
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      const path = url.split('?')[0];
      if (url === '/me') return ok(meFixture(['fm'], ['supplier.manage']));
      if (path === '/suppliers' && req.method === 'GET') return ok({ data: [], nextCursor: null, hasMore: false });
      if (path === '/suppliers' && req.method === 'POST') {
        created.push(await req.json());
        return json(201, supplier({ id: 's9', name: 'Bright Painters', trades: ['painting', 'plaster_repair'] }));
      }
      if (path === '/suppliers/s9') return ok(supplier({ id: 's9', name: 'Bright Painters', trades: ['painting', 'plaster_repair'], bankAccount: null }));
      return new Response(null, { status: 404 });
    });
    renderProduct(fmProduct, '/app/common/suppliers', session(), api);
    expect(await screen.findByText('No suppliers found')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'New supplier' }));
    const form = screen.getByRole('form', { name: 'New supplier' });
    fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Bright Painters' } });
    fireEvent.change(within(form).getByLabelText('Trades (comma separated)'), { target: { value: 'Painting, plaster repair' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add supplier' }));
    await waitFor(() => expect(created).toEqual([{ name: 'Bright Painters', trades: ['painting', 'plaster_repair'] }]));
    expect(await screen.findByText('Not set')).toBeTruthy();
    // Without supplier.compliance.upload the records panel says so instead of calling the API.
    expect(screen.getByText(/You need compliance access/)).toBeTruthy();
  });

  it('hides Verify without supplier.compliance.verify, and the page without supplier.manage', async () => {
    const api = jsonFetch((req) => {
      const url = apiPath(req);
      const path = url.split('?')[0];
      if (url === '/me') return ok(meFixture(['fm'], ['supplier.manage', 'supplier.compliance.upload']));
      if (path === '/suppliers') return ok({ data: [supplier()], nextCursor: null, hasMore: false });
      if (path === '/suppliers/s1') return ok(supplier());
      if (path === '/suppliers/s1/compliance-records') return ok({ data: [{ id: 'r1', supplierId: 's1', typeId: 't1', typeCode: 'SWMS', number: null, issuer: null, coverCents: null, issueDate: null, expiryDate: null, documentId: null, status: 'pending_review', verifiedBy: null, verifiedAt: null }] });
      return new Response(null, { status: 404 });
    });
    renderProduct(fmProduct, '/app/common/suppliers', session(), api);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Sparks Electrical' }));
    expect(await screen.findByRole('cell', { name: 'Safe work method statement' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Verify / })).toBeNull();

    cleanup();
    renderProduct(fmProduct, '/app/common/suppliers', session(), jsonFetch((req) => (apiPath(req) === '/me' ? ok(meFixture(['fm'], ['fm.workorder.read'])) : ok({ data: [] }))));
    expect(await screen.findByText('We couldn’t find that page')).toBeTruthy();
  });
});
