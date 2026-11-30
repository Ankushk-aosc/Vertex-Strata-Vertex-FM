/**
 * VX-063: component tests for the Receipts, Banking and Supplier invoices screens (ported from PR #16).
 * Each checks real API data rendering, the exact request sent (matching the API contract), the error and empty
 * states, the permission gate and accessibility (axe: no serious or critical issues).
 */
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { fakeAuth, jsonFetch, meFixture, ok, renderProduct, apiPath } from '@vertex/web-platform/testing';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { strataProduct } from './product';
import { STATEMENT_CSV_HEADER } from './strata-screens';

const session = () => fakeAuth({ accessToken: 'tok', expired: false });
const PERMS = ['strata.scheme.read', 'strata.payment.create', 'strata.bank.reconcile', 'strata.invoice.code'];
const SCHEMES = { data: [{ id: 's1', name: 'Harbour View', registrationNo: 'SP-100' }], nextCursor: null };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
/** jsonFetch awaits its handler's result; this lets a handler read the request body (async). */
const asyncFetch = (handler: (req: Request) => Promise<Response>) => jsonFetch(handler as unknown as (req: Request) => Response);
const noSerious = async (el: Element) => {
  const res = await axe.run(el, { rules: { 'color-contrast': { enabled: false } } });
  expect(res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
};

afterEach(cleanup);

describe('VX-063: Receipts, Banking and Invoices screens', () => {
  it('Receipts: picks the lot from the scheme and posts a manual receipt in cents', async () => {
    const sent: Array<Record<string, unknown>> = [];
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/schemes/s1/lots') return ok({ data: [{ id: 'l1', lotNumber: '1', unitLabel: 'Unit 1' }, { id: 'l2', lotNumber: '2', unitLabel: null }] });
      if (url === '/strata/payments' && req.method === 'POST') {
        sent.push((await req.json()) as Record<string, unknown>);
        return json(201, { id: 'p1' });
      }
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(strataProduct, '/app/strata/receipts', session(), api);
    expect(await screen.findByRole('heading', { name: 'Manual receipts' })).toBeTruthy();
    expect(await screen.findByRole('option', { name: 'Lot 1 (Unit 1)' })).toBeTruthy();
    await noSerious(container);

    fireEvent.change(screen.getByLabelText('Lot'), { target: { value: 'l2' } });
    fireEvent.change(screen.getByLabelText('Amount (AUD)'), { target: { value: '123.45' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record receipt' }));
    expect(await screen.findByRole('status')).toBeTruthy();
    expect(sent).toEqual([{ schemeId: 's1', lotId: 'l2', amount: { amountCents: 12_345, currency: 'AUD' }, method: 'manual', receivedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) }]);
  });

  it('BACKEND_AUDIT C6: a receipt is entered and sent in the tenant’s currency, not an assumed AUD', async () => {
    const sent: Array<Record<string, unknown>> = [];
    const me = meFixture(['strata'], PERMS);
    const nzTenant = { ...me, tenant: { ...me.tenant, currency: 'NZD' } };
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(nzTenant);
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/schemes/s1/lots') return ok({ data: [{ id: 'l1', lotNumber: '1', unitLabel: 'Unit 1' }] });
      if (url === '/strata/payments' && req.method === 'POST') {
        sent.push((await req.json()) as Record<string, unknown>);
        return json(201, { id: 'p1' });
      }
      return new Response(null, { status: 404 });
    });
    renderProduct(strataProduct, '/app/strata/receipts', session(), api);
    await screen.findByRole('option', { name: 'Lot 1 (Unit 1)' });
    expect(screen.queryByLabelText('Amount (AUD)')).toBeNull();
    fireEvent.change(screen.getByLabelText('Amount (NZD)'), { target: { value: '10.00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record receipt' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ amount: { amountCents: 1_000, currency: 'NZD' } });
  });

  it('BACKEND_AUDIT M1: a failed receipt retried as-is reuses its Idempotency-Key; an edited receipt gets a new one', async () => {
    const keys: string[] = [];
    let failures = 2;
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/schemes/s1/lots') return ok({ data: [{ id: 'l1', lotNumber: '1', unitLabel: 'Unit 1' }] });
      if (url === '/strata/payments' && req.method === 'POST') {
        keys.push(req.headers.get('idempotency-key') ?? '');
        if (failures > 0) {
          failures--;
          return json(503, { title: 'Bank feed unavailable', status: 503 });
        }
        return json(201, { id: 'p1' });
      }
      return new Response(null, { status: 404 });
    });
    renderProduct(strataProduct, '/app/strata/receipts', session(), api);
    await screen.findByRole('option', { name: 'Lot 1 (Unit 1)' });

    // Submitted, failed, submitted again unchanged: the same key, so the API would replay rather than post twice.
    fireEvent.click(screen.getByRole('button', { name: 'Record receipt' }));
    await waitFor(() => expect(keys).toHaveLength(1));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Record receipt' }));
    await waitFor(() => expect(keys).toHaveLength(2));
    expect(keys[0]).toMatch(/.{8,}/);
    expect(keys[1]).toBe(keys[0]);

    // Edited after a failure: a different receipt, so a new key (never one key with two different bodies).
    await screen.findByRole('alert');
    fireEvent.change(screen.getByLabelText('Amount (AUD)'), { target: { value: '50.00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record receipt' }));
    await waitFor(() => expect(keys).toHaveLength(3));
    expect(keys[2]).not.toBe(keys[0]);
    expect(await screen.findByText('Receipt recorded.')).toBeTruthy();
  });
  it('Receipts: shows an empty state when the scheme has no lots, and the API error on failure', async () => {
    renderProduct(strataProduct, '/app/strata/receipts', session(), jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      return ok({ data: [] });
    }));
    expect(await screen.findByText('No lots in this scheme')).toBeTruthy();

    cleanup();
    renderProduct(strataProduct, '/app/strata/receipts', session(), jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/schemes/s1/lots') return ok({ data: [{ id: 'l1', lotNumber: '1' }] });
      return json(422, { title: 'Validation failed', status: 422, detail: 'amount must be positive' });
    }));
    fireEvent.click(await screen.findByRole('button', { name: 'Record receipt' }));
    expect((await screen.findByRole('alert')).textContent).toContain('amount must be positive');
  });

  it('Banking: picks the scheme bank account, sends format csv with the real header, and shows the match summary', async () => {
    const sent: Array<{ url: string; body: Record<string, unknown> }> = [];
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/schemes/s1/bank-accounts') return ok({ data: [{ id: 'b1', bank: 'Mock Bank', bsb: '062-000', accountLast4: '1234' }] });
      if (url === '/strata/bank-accounts/b1/statements' && req.method === 'POST') {
        sent.push({ url, body: (await req.json()) as Record<string, unknown> });
        return json(201, { statementId: 'st1', lines: 20, matched: 18, suggested: 1, unmatched: 1 });
      }
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(strataProduct, '/app/strata/banking', session(), api);
    expect(await screen.findByRole('option', { name: 'Mock Bank 062-000 ••••1234' })).toBeTruthy();
    await noSerious(container);

    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
    expect(textarea.value.startsWith(STATEMENT_CSV_HEADER)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Import CSV statement' }));
    expect(await screen.findByText('Imported 20 lines: 18 matched, 1 suggested, 1 unmatched.')).toBeTruthy();
    expect(sent[0]!.body).toEqual({ format: 'csv', content: `${STATEMENT_CSV_HEADER}\n` });
  });

  it('Banking: a scheme without a bank account shows an empty state', async () => {
    renderProduct(strataProduct, '/app/strata/banking', session(), jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      return ok({ data: [] });
    }));
    expect(await screen.findByText('No bank account for this scheme')).toBeTruthy();
  });

  it('Invoices: lists the scheme invoices from the API, with empty and error states and axe', async () => {
    const api = jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/schemes/s1/invoices') return ok({ items: [{ id: 'i1', invoiceNo: 'INV-77', invoiceDate: '2026-11-20', amountCents: 300_000, status: 'pending_approval' }] });
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(strataProduct, '/app/strata/invoices', session(), api);
    expect(await screen.findByText('INV-77')).toBeTruthy();
    expect(screen.getByText('pending_approval')).toBeTruthy();
    await noSerious(container);

    cleanup();
    renderProduct(strataProduct, '/app/strata/invoices', session(), jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      return ok({ items: [] });
    }));
    expect(await screen.findByText('No supplier invoices')).toBeTruthy();

    cleanup();
    renderProduct(strataProduct, '/app/strata/invoices', session(), jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      return json(500, { title: 'DB down', status: 500 });
    }));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('hides each screen from a user without its permission', async () => {
    for (const path of ['/app/strata/receipts', '/app/strata/banking', '/app/strata/invoices']) {
      cleanup();
      renderProduct(strataProduct, path, session(), jsonFetch((req) => (req.url.endsWith('/me') ? ok(meFixture(['strata'], ['strata.report.run'])) : ok({ data: [] }))));
      await waitFor(() => expect(screen.getByText('We couldn’t find that page')).toBeTruthy());
    }
  });
});
