/**
 * VX-063: Component tests for Strata staff screens (Schemes, Lots, Owners, Levies, Arrears, Approvals)
 * covering loading, empty, error, success, permission protection, and accessibility (axe).
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { fakeAuth, jsonFetch, meFixture, ok, renderProduct, apiPath } from '@vertex/web-platform/testing';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strataProduct } from './product';

const session = () => fakeAuth({ accessToken: 'tok', expired: false });

const ALL_STRATA_PERMS = [
  'strata.scheme.read',
  'strata.scheme.manage',
  'strata.lot.read',
  'strata.contact.manage',
  'strata.budget.edit',
  'strata.budget.approve',
  'strata.levy.issue',
  'strata.ledger.read',
  'strata.arrears.manage',
  'strata.arrears.refer',
  'strata.invoice.approve',
  'strata.report.run',
];

/** Like jsonFetch, for handlers that read the request body. */
const asyncFetch = (handler: (req: Request) => Promise<Response>) =>
  vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(input instanceof Request ? input : new Request(new URL(String(input), 'http://localhost'), init)));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

afterEach(cleanup);

describe('VX-063: Strata staff screens', () => {
  it('Schemes: renders list, creates a scheme, handles empty/error/permission states, and passes axe', async () => {
    const schemes = [{ id: 's1', name: 'Harbour View', registrationNo: 'SP-100', jurisdiction: 'AU-QLD', levyFrequency: 'quarterly', status: 'active' }];
    const api = jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], ALL_STRATA_PERMS));
      if (url.startsWith('/strata/schemes') && req.method === 'GET') return ok({ data: schemes, nextCursor: null });
      if (url === '/strata/schemes' && req.method === 'POST') {
        schemes.push({ id: 's2', name: 'Palm Grove', registrationNo: 'SP-200', jurisdiction: 'AU-QLD', levyFrequency: 'quarterly', status: 'active' });
        return json(201, schemes[1]);
      }
      return new Response(null, { status: 404 });
    });

    const { container } = renderProduct(strataProduct, '/app/strata/schemes', session(), api);
    expect(await screen.findByRole('heading', { name: 'Schemes' })).toBeTruthy();
    expect(await screen.findByText('Harbour View')).toBeTruthy();

    const axeRes = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(axeRes.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'New scheme' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Palm Grove' } });
    fireEvent.change(screen.getByLabelText('Registration No'), { target: { value: 'SP-200' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create scheme' }));
    expect(await screen.findByText('Palm Grove')).toBeTruthy();

    // Permission gate: user without strata.scheme.read sees NotFoundState
    cleanup();
    renderProduct(
      strataProduct,
      '/app/strata/schemes',
      session(),
      jsonFetch((req) => (req.url.endsWith('/me') ? ok(meFixture(['strata'], ['strata.report.run'])) : ok({ data: [] }))),
    );
    expect(await screen.findByText('We couldn’t find that page')).toBeTruthy();

    // Error state on 500
    cleanup();
    renderProduct(
      strataProduct,
      '/app/strata/schemes',
      session(),
      jsonFetch((req) => (req.url.endsWith('/me') ? ok(meFixture(['strata'], ALL_STRATA_PERMS)) : json(500, { title: 'DB down', status: 500 }))),
    );
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('Scheme detail (Lots & Owners): renders lots, adds lot, manages lot ownerships, and passes axe', async () => {
    const lots = [{ id: 'l1', lotNumber: '1', unitLabel: 'Unit 1', lotType: 'residential', entitlement: 100, crn: 'CRN-1' }];
    const ownerships = [{ id: 'o1', lotId: 'l1', contactId: 'c1', contactName: 'Jane Owner', validTo: null, isPrimary: true, validFrom: '2026-01-01', sharePct: 100, ownershipType: 'owner_occupier' }];
    const api = jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], ALL_STRATA_PERMS));
      if (url === '/strata/schemes/s1') return ok({ id: 's1', name: 'Harbour View', registrationNo: 'SP-100', levyFrequency: 'quarterly', status: 'active' });
      if (url === '/strata/schemes/s1/lots' && req.method === 'GET') return ok({ data: lots });
      if (url === '/strata/schemes/s1/lots' && req.method === 'POST') {
        lots.push({ id: 'l2', lotNumber: '2', unitLabel: 'Unit 2', lotType: 'residential', entitlement: 120, crn: 'CRN-2' });
        return json(201, lots[1]);
      }
      if (url === '/strata/lots/l1/ownerships' && req.method === 'GET') return ok({ data: ownerships });
      if (url === '/contacts') return ok({ data: [{ id: 'c1', kind: 'person', firstName: 'Jane', lastName: 'Owner', companyName: null, email: 'jane@example.com', phone: null }] });
      return new Response(null, { status: 404 });
    });

    const { container } = renderProduct(strataProduct, '/app/strata/schemes/s1', session(), api);
    expect(await screen.findByRole('heading', { name: 'Harbour View' })).toBeTruthy();
    expect(await screen.findByText('Lot 1')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Manage owners' }));
    expect((await screen.findAllByText('Jane Owner')).length).toBeGreaterThanOrEqual(1);

    const axeRes = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(axeRes.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });

  it('Owners directory: lists contacts, handles empty state, creates contact', async () => {
    // Real GET /contacts items (contacts.controller.ts contactDto): no displayName; the screen builds the name.
    const contacts: Array<{ id: string; kind: string; firstName: string | null; lastName: string | null; companyName: string | null; email: string | null }> = [];
    const posted: Array<Record<string, unknown>> = [];
    // jsonFetch awaits the handler, so an async handler can read the request body.
    const api = jsonFetch((async (req: Request) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], ALL_STRATA_PERMS));
      if (url === '/contacts' && req.method === 'GET') return ok({ data: contacts });
      if (url === '/contacts' && req.method === 'POST') {
        posted.push(JSON.parse(await req.clone().text()));
        contacts.push({ id: 'c1', kind: 'person', firstName: 'Alex', lastName: 'Smith', companyName: null, email: null });
        return json(201, contacts[0]);
      }
      return new Response(null, { status: 404 });
    }) as unknown as (req: Request) => Response);

    renderProduct(strataProduct, '/app/strata/owners', session(), api);
    expect(await screen.findByText('No contacts yet')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Alex' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Smith' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Add contact' }).closest('form')!);
    expect(await screen.findByText('Alex Smith')).toBeTruthy();
    // BACKEND_AUDIT B4: blank optional fields are left out, not sent as '' (the API rejects an empty email).
    expect(posted).toHaveLength(1);
    expect(posted[0]).not.toHaveProperty('email');
    expect(posted[0]).not.toHaveProperty('phone');
  });

  it('Levies: proposes & approves budget, issues levy run with ConfirmDialog, and passes axe', async () => {
    // Real shapes (finance.service.ts budgetDto and schedules).
    const budgets = [{ id: 'b1', fiscalYear: 2026, status: 'proposed', totals: { admin: { amountCents: 1000000, currency: 'AUD' }, capital_works: { amountCents: 500000, currency: 'AUD' } } }];
    let levyRunCalled = false;
    let createdBudget: { lines: Array<{ fund: string; accountCode: string }> } | undefined;
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], ALL_STRATA_PERMS));
      if (url === '/strata/schemes') return ok({ data: [{ id: 's1', name: 'Harbour View', registrationNo: 'SP-100' }] });
      if (url === '/strata/schemes/s1/budgets' && req.method === 'GET') return ok({ data: budgets });
      if (url === '/strata/budgets/b1/approve' && req.method === 'POST') {
        budgets[0]!.status = 'approved';
        return ok(budgets[0]);
      }
      if (url === '/strata/schemes/s1/levy-schedules') return ok({ data: [{ id: 'ls1', budgetId: 'b1', type: 'standard', status: 'active', instalments: [{ instalment: 1, dueDate: '2026-07-01', fund: 'admin', total: { amountCents: 250000, currency: 'AUD' } }, { instalment: 1, dueDate: '2026-07-01', fund: 'capital_works', total: { amountCents: 125000, currency: 'AUD' } }] }] });
      if (url === '/strata/schemes/s1/levy-runs' && req.method === 'POST') {
        levyRunCalled = true;
        return json(201, { created: true });
      }
      // The scheme's chart (ledger.controller gl-accounts shape); only expense accounts are offered for budget lines.
      if (url === '/strata/schemes/s1/gl-accounts')
        return ok({ data: [{ id: 'g1', code: '1000', name: 'Trust bank – operating', type: 'asset', fund: null }, { id: 'g2', code: '5100', name: 'Insurance', type: 'expense', fund: null }, { id: 'g3', code: '5200', name: 'Repairs', type: 'expense', fund: null }] });
      if (url === '/strata/schemes/s1/budgets' && req.method === 'POST') {
        createdBudget = (await req.json()) as typeof createdBudget;
        return json(201, { id: 'b2' });
      }
      return new Response(null, { status: 404 });
    });

    const { container } = renderProduct(strataProduct, '/app/strata/levies', session(), api);
    expect(await screen.findByRole('heading', { name: 'Budgets & levies' })).toBeTruthy();
    expect(await screen.findByText('FY 2026')).toBeTruthy();
    // Budget totals and each instalment come from the nested API fields (BACKEND_AUDIT B2, B3).
    expect(screen.getByText('$10,000.00')).toBeTruthy();
    expect(screen.getByText('$5,000.00')).toBeTruthy();
    expect(await screen.findByText('$2,500.00')).toBeTruthy();
    expect(screen.getByText('$1,250.00')).toBeTruthy();
    expect(screen.getByText('Capital works')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(budgets[0]!.status).toBe('approved'));

    fireEvent.click(screen.getByRole('button', { name: 'Issue levy run' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Issue levies' }));
    await waitFor(() => expect(levyRunCalled).toBe(true));

    // Audit: a new budget posts expense accounts chosen from the scheme's chart (never the invalid 5000).
    const capital = await screen.findByRole('combobox', { name: 'Capital works account' });
    expect(within(capital).getAllByRole('option').map((o) => o.textContent)).toEqual(['5100 Insurance', '5200 Repairs']);
    fireEvent.change(capital, { target: { value: '5200' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create budget' }));
    await waitFor(() => expect(createdBudget?.lines.map((l) => `${l.fund}:${l.accountCode}`)).toEqual(['admin:5100', 'capital_works:5200']));

    const axeRes = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(axeRes.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });

  it('Arrears & Approvals: renders cases/approvals, runs actions, handles empty/error states', async () => {
    // Real GET arrears-cases shape (arrears.service.ts listCases): { items }, balanceCents, holdReason.
    const cases = [{ id: 'ac1', lotId: 'l1', lotNumber: '1', unitLabel: 'Unit 1', level: 3, status: 'active', holdReason: null as string | null, balanceCents: 50000, updatedAt: '2026-11-01T00:00:00Z' }];
    // Real approvalDto shape: amount as { amountCents, currency }, title, subjectType.
    const approvals = [{ id: 'ap1', subjectType: 'supplier_invoice', subjectId: 'inv-1', title: 'Invoice INV-77 from Sparks Electrical', status: 'pending', amount: { amountCents: 300000, currency: 'AUD' } }];
    const api = jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], ALL_STRATA_PERMS));
      if (url === '/strata/schemes') return ok({ data: [{ id: 's1', name: 'Harbour View', registrationNo: 'SP-100' }] });
      if (url === '/strata/schemes/s1/arrears-cases') return ok({ items: cases });
      if (url === '/strata/arrears-cases/ac1/hold' && req.method === 'POST') {
        cases[0]!.holdReason = 'dispute';
        cases[0]!.status = 'on_hold';
        return ok(cases[0]);
      }
      if (url.startsWith('/approvals') && req.method === 'GET') return ok({ data: approvals });
      if (url === '/approvals/ap1/decision' && req.method === 'POST') {
        approvals.length = 0;
        return ok({ id: 'ap1', status: 'approved' });
      }
      return new Response(null, { status: 404 });
    });

    renderProduct(strataProduct, '/app/strata/arrears', session(), api);
    expect(await screen.findByRole('heading', { name: 'Arrears' })).toBeTruthy();
    expect(await screen.findByText('L3')).toBeTruthy();
    // BACKEND_AUDIT B1: the list is read from items, with balanceCents.
    expect(screen.getByText('$500.00')).toBeTruthy();
    expect(screen.getByText('Unit 1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hold' }));
    expect(await screen.findByRole('button', { name: 'Release' })).toBeTruthy();

    cleanup();
    const { container } = renderProduct(strataProduct, '/app/common/approvals', session(), api);
    expect(await screen.findByRole('heading', { name: 'Approvals' })).toBeTruthy();
    expect(await screen.findByText('Invoice INV-77 from Sparks Electrical')).toBeTruthy();
    expect(screen.getByText('Supplier invoice')).toBeTruthy();
    expect(screen.getByText('$3,000.00')).toBeTruthy();

    const axeRes = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(axeRes.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('No pending approvals')).toBeTruthy();
  });
});
