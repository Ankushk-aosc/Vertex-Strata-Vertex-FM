/**
 * BACKEND_AUDIT M7: payment batches on the Invoices screen, on the real API shapes (invoices.service.ts batchDto,
 * OPENAPI PaymentBatch): drafting from approved invoices (exact body, Idempotency-Key), a draft the caller drafted
 * waits for another accountant, approving sends it (Idempotency-Key), cancelling, bank failures shown, hidden without
 * strata.payment_batch.submit, and axe.
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { apiPath, fakeAuth, jsonFetch, meFixture, ok, renderProduct } from '@vertex/web-platform/testing';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { strataProduct } from './product';

const session = () => fakeAuth({ accessToken: 'tok', expired: false });
const ACCOUNTANT = ['strata.scheme.read', 'strata.invoice.code', 'strata.payment_batch.submit'];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const asyncFetch = (handler: (req: Request) => Promise<Response>) => jsonFetch(handler as unknown as (req: Request) => Response);
const noSerious = async (el: Element) => {
  const res = await axe.run(el, { rules: { 'color-contrast': { enabled: false } } });
  expect(res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
};

const SCHEMES = { data: [{ id: 's1', name: 'Harbour View', registrationNo: 'SP-100' }], nextCursor: null };
const INVOICES = { items: [{ id: 'i1', invoiceNo: 'INV-1', invoiceDate: '2026-11-20', amountCents: 150_000, status: 'approved' }, { id: 'i2', invoiceNo: 'INV-2', invoiceDate: '2026-11-21', amountCents: 50_000, status: 'approved' }, { id: 'i3', invoiceNo: 'INV-3', invoiceDate: '2026-11-22', amountCents: 9_000, status: 'pending_approval' }] };
const item = (invoiceId: string, invoiceNo: string, amountCents: number, status: string, failureReason: string | null = null) => ({ invoiceId, invoiceNo, supplierId: 'su1', supplierName: 'Ace Plumbing', schemeId: 's1', schemeName: 'Harbour View', amountCents, status, bankPaymentId: status === 'pending' ? null : 'bp_1', failureReason });
const batch = (over: Record<string, unknown>) => ({ id: 'b1', status: 'draft', totalCents: 150_000, currency: 'AUD', count: 1, createdBy: 'u1', createdAt: '2026-11-28T01:00:00.000Z', createdByMe: true, submittedBy: null, submittedAt: null, cancelledAt: null, requiresSecondApprover: true, canApprove: false, items: [item('i1', 'INV-1', 150_000, 'pending')], ...over });

afterEach(cleanup);

describe('BACKEND_AUDIT M7: payment batches', () => {
  it('drafts a batch from approved invoices; a batch I drafted waits for another accountant', async () => {
    const drafted: Array<{ key: string | null; body: unknown }> = [];
    let batches: unknown[] = [];
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], ACCOUNTANT));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/schemes/s1/invoices') return ok(INVOICES);
      if (url === '/strata/payment-batches' && req.method === 'POST') {
        drafted.push({ key: req.headers.get('idempotency-key'), body: await req.json() });
        batches = [batch({})];
        return json(201, batches[0]);
      }
      if (url === '/strata/payment-batches') return ok({ data: batches });
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(strataProduct, '/app/strata/invoices', session(), api);
    const section = await screen.findByRole('region', { name: 'Payment batches' });
    const form = await within(section).findByRole('form', { name: 'New payment batch' });
    expect(within(form).queryByText(/INV-3/)).toBeNull(); // pending approval: not batchable
    expect(await within(section).findByText('No payment batches yet')).toBeTruthy();
    await noSerious(container);
    fireEvent.click(within(form).getByLabelText(/Invoice INV-1/));
    fireEvent.click(within(form).getByRole('button', { name: 'Create draft batch ($1,500.00)' }));
    await waitFor(() => expect(drafted).toHaveLength(1));
    expect(drafted[0]!.body).toEqual({ invoiceIds: ['i1'] });
    expect(drafted[0]!.key).toMatch(/^[0-9a-f-]{36}$/);
    const row = await within(section).findByRole('listitem', { name: 'Batch of 1 for $1,500.00' });
    expect(within(row).getByText('Waiting for another accountant to approve. You drafted this batch.')).toBeTruthy();
    expect(within(row).queryByRole('button', { name: 'Approve and send' })).toBeNull();
    expect(within(row).getByRole('button', { name: 'Cancel batch' })).toBeTruthy();
  });

  it('approves another accountant’s draft (Idempotency-Key) and shows the bank results; cancels a draft', async () => {
    const approvals: Array<string | null> = [];
    const cancels: string[] = [];
    let state: 'draft' | 'sent' | 'cancelled' = 'draft';
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], ACCOUNTANT));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/schemes/s1/invoices') return ok({ items: [] });
      if (url === '/strata/payment-batches/b1/approve') {
        approvals.push(req.headers.get('idempotency-key'));
        state = 'sent';
        return ok(batch({ status: 'partially_failed', totalCents: 200_000, count: 2, createdByMe: false, canApprove: false, submittedAt: '2026-11-28T02:00:00.000Z', items: [item('i1', 'INV-1', 150_000, 'processed'), item('i2', 'INV-2', 50_000, 'failed', 'bank status rejected')] }));
      }
      if (url === '/strata/payment-batches/b2/cancel') {
        cancels.push('b2');
        return ok(batch({ id: 'b2', status: 'cancelled' }));
      }
      if (url === '/strata/payment-batches') {
        const b1 = state === 'draft' ? batch({ totalCents: 200_000, count: 2, createdByMe: false, canApprove: true, items: [item('i1', 'INV-1', 150_000, 'pending'), item('i2', 'INV-2', 50_000, 'pending')] }) : batch({ status: 'partially_failed', totalCents: 200_000, count: 2, createdByMe: false, items: [item('i1', 'INV-1', 150_000, 'processed'), item('i2', 'INV-2', 50_000, 'failed', 'bank status rejected')] });
        const b2 = batch({ id: 'b2', totalCents: 90_000, status: cancels.length ? 'cancelled' : 'draft', items: [item('i9', 'INV-9', 90_000, cancels.length ? 'cancelled' : 'pending')] });
        return ok({ data: [b1, b2] });
      }
      return new Response(null, { status: 404 });
    });
    renderProduct(strataProduct, '/app/strata/invoices', session(), api);
    const section = await screen.findByRole('region', { name: 'Payment batches' });
    expect(await within(section).findByText('No approved invoices in this scheme.')).toBeTruthy();
    const b1 = await within(section).findByRole('listitem', { name: 'Batch of 2 for $2,000.00' });
    fireEvent.click(within(b1).getByRole('button', { name: 'Approve and send' }));
    await waitFor(() => expect(approvals).toHaveLength(1));
    expect(approvals[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(await within(section).findByText(/Partly failed/)).toBeTruthy();
    expect(await within(section).findByText('(bank status rejected)')).toBeTruthy();

    const b2 = within(section).getByRole('listitem', { name: 'Batch of 1 for $900.00' });
    fireEvent.click(within(b2).getByRole('button', { name: 'Cancel batch' }));
    await waitFor(() => expect(cancels).toEqual(['b2']));
    expect(await within(section).findByText(/Cancelled · 1 invoice/)).toBeTruthy();
  });

  it('shows the API error, and is hidden without strata.payment_batch.submit', async () => {
    renderProduct(strataProduct, '/app/strata/invoices', session(), jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], ACCOUNTANT));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/schemes/s1/invoices') return ok(INVOICES);
      if (url === '/strata/payment-batches') return new Response(JSON.stringify({ title: 'Batches unavailable', status: 503 }), { status: 503, headers: { 'content-type': 'application/problem+json' } });
      return new Response(null, { status: 404 });
    }));
    expect(await screen.findByText('Batches unavailable')).toBeTruthy();
    cleanup();
    renderProduct(strataProduct, '/app/strata/invoices', session(), jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], ['strata.scheme.read', 'strata.invoice.code']));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/schemes/s1/invoices') return ok(INVOICES);
      return new Response(null, { status: 404 });
    }));
    expect(await screen.findByText('INV-1')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Payment batches' })).toBeNull();
  });
});
