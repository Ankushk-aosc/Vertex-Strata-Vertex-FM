/**
 * BACKEND_AUDIT M5: the Strata Insurance & compliance screen on the real API shapes (insurance.service.ts DTOs,
 * OPENAPI InsurancePolicy / ComplianceItem): what needs attention, recording a policy (exact request), renewing,
 * completing a compliance item with its next occurrence, empty and error states, the permission gate and axe.
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { apiPath, fakeAuth, jsonFetch, meFixture, ok, renderProduct } from '@vertex/web-platform/testing';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { strataProduct } from './product';

const session = () => fakeAuth({ accessToken: 'tok', expired: false });
const PERMS = ['strata.scheme.read', 'strata.insurance.manage'];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const asyncFetch = (handler: (req: Request) => Promise<Response>) => jsonFetch(handler as unknown as (req: Request) => Response);
const noSerious = async (el: Element) => {
  const res = await axe.run(el, { rules: { 'color-contrast': { enabled: false } } });
  expect(res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
};

const SCHEMES = { data: [{ id: 's1', name: 'Harbour View', registrationNo: 'SP-100' }], nextCursor: null };
const base = { schemeId: 's1', schemeName: 'Harbour View', renewalWindowDays: 60, documentId: null, notes: null, renewedFromId: null, renewedById: null, createdAt: '2026-11-27T00:00:00.000Z', updatedAt: '2026-11-27T00:00:00.000Z' };
const EXPIRING = { ...base, id: 'p1', insurer: 'CHU', policyNo: 'HV-1', type: 'Building', sumInsuredCents: 1_250_000_000, premiumCents: 1_840_000, startDate: '2026-01-25', endDate: '2027-01-25', status: 'expiring', daysToExpiry: 58, renewalTaskId: 't1' };
const itemBase = { schemeId: 's1', schemeName: 'Harbour View', reminderWindowDays: 60, documentId: null, notes: null, completedAt: null, createdAt: '2026-11-27T00:00:00.000Z', updatedAt: '2026-11-27T00:00:00.000Z' };
const AFSS = { ...itemBase, id: 'i1', type: 'Annual fire safety statement', dueDate: '2026-11-25', status: 'overdue', daysToDue: -3, reminderTaskId: 't2' };

afterEach(cleanup);

describe('BACKEND_AUDIT M5: Strata Insurance & compliance screen', () => {
  it('shows what needs attention, records a policy with the exact body, and renews one', async () => {
    const created: unknown[] = [];
    const renewed: unknown[] = [];
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/insurance-policies?status=expiring') return ok({ data: [EXPIRING] });
      if (url === '/strata/compliance-items') return ok({ data: [AFSS, { ...AFSS, id: 'i2', type: 'Lift registration', status: 'open', daysToDue: 200 }] });
      if (url === '/strata/schemes/s1/insurance-policies' && req.method === 'POST') {
        created.push(await req.json());
        return json(201, { ...EXPIRING, id: 'p2', status: 'active' });
      }
      if (url === '/strata/schemes/s1/insurance-policies') return ok({ data: [EXPIRING] });
      if (url === '/strata/insurance-policies/p1/renew') {
        renewed.push(await req.json());
        return json(201, { previous: { ...EXPIRING, status: 'renewed' }, policy: { ...EXPIRING, id: 'p3', status: 'pending' } });
      }
      if (url === '/strata/schemes/s1/compliance-items') return ok({ data: [] });
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(strataProduct, '/app/strata/insurance', session(), api);
    expect(await screen.findByRole('heading', { name: 'Insurance & compliance' })).toBeTruthy();
    const attention = await screen.findByRole('region', { name: 'Needs attention' });
    expect(await within(attention).findByText(/Building insurance \(CHU HV-1\) ends in 58 days/)).toBeTruthy();
    expect(within(attention).getByText(/Annual fire safety statement 3 days overdue/)).toBeTruthy();
    expect(within(attention).queryByText(/Lift registration/)).toBeNull(); // open, not yet due: not flagged

    const policies = await screen.findByRole('region', { name: 'Insurance policies' });
    expect(await within(policies).findByText('$12,500,000.00')).toBeTruthy();
    expect(within(policies).getByText('ends in 58 days')).toBeTruthy();
    await noSerious(container);

    fireEvent.click(within(policies).getByRole('button', { name: 'New policy' }));
    const form = await within(policies).findByRole('form', { name: 'New policy' });
    fireEvent.change(within(form).getByLabelText('Insurer'), { target: { value: 'CHU' } });
    fireEvent.change(within(form).getByLabelText('Policy number'), { target: { value: 'PL-9' } });
    fireEvent.change(within(form).getByLabelText('Type'), { target: { value: 'Public liability' } });
    fireEvent.change(within(form).getByLabelText('Sum insured'), { target: { value: '20000000' } });
    fireEvent.change(within(form).getByLabelText('Start'), { target: { value: '2026-12-01' } });
    fireEvent.change(within(form).getByLabelText('End'), { target: { value: '2027-12-01' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add policy' }));
    await waitFor(() => expect(created).toHaveLength(1));
    expect(created[0]).toEqual({ insurer: 'CHU', policyNo: 'PL-9', type: 'Public liability', startDate: '2026-12-01', endDate: '2027-12-01', sumInsuredCents: 2_000_000_000 });

    fireEvent.click(await within(policies).findByRole('button', { name: 'Renew Building policy HV-1' }));
    const renew = await within(policies).findByRole('form', { name: 'Renew Building policy HV-1' });
    fireEvent.change(within(renew).getByLabelText('Policy number'), { target: { value: 'HV-2' } });
    fireEvent.change(within(renew).getByLabelText('Premium'), { target: { value: '19900' } });
    fireEvent.change(within(renew).getByLabelText('End'), { target: { value: '2028-01-25' } });
    fireEvent.click(within(renew).getByRole('button', { name: 'Record renewal' }));
    await waitFor(() => expect(renewed).toEqual([{ policyNo: 'HV-2', endDate: '2028-01-25', premiumCents: 1_990_000 }]));
  });

  it('completes a compliance item and schedules the next one', async () => {
    const completed: unknown[] = [];
    let done = false;
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/insurance-policies?status=expiring') return ok({ data: [] });
      if (url === '/strata/compliance-items') return ok({ data: done ? [] : [AFSS] });
      if (url === '/strata/schemes/s1/insurance-policies') return ok({ data: [] });
      if (url === '/strata/schemes/s1/compliance-items') return ok({ data: done ? [{ ...AFSS, status: 'completed', completedAt: '2026-11-28T00:00:00.000Z' }, { ...AFSS, id: 'i3', dueDate: '2027-11-25', status: 'open', daysToDue: 362 }] : [AFSS] });
      if (url === '/strata/compliance-items/i1/complete') {
        completed.push(await req.json());
        done = true;
        return ok({ item: { ...AFSS, status: 'completed' }, next: { ...AFSS, id: 'i3', dueDate: '2027-11-25', status: 'open' } });
      }
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(strataProduct, '/app/strata/insurance', session(), api);
    expect(await screen.findByText('No policies recorded')).toBeTruthy();
    const compliance = await screen.findByRole('region', { name: 'Compliance' });
    fireEvent.click(await within(compliance).findByRole('button', { name: 'Complete Annual fire safety statement' }));
    const form = await within(compliance).findByRole('form', { name: 'Complete Annual fire safety statement' });
    await noSerious(container);
    fireEvent.change(within(form).getByLabelText('Next due (optional)'), { target: { value: '2027-11-25' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Mark complete' }));
    await waitFor(() => expect(completed).toEqual([{ nextDueDate: '2027-11-25' }]));
    expect(await within(compliance).findByText('completed')).toBeTruthy();
    expect(await within(compliance).findByText('due 2027-11-25')).toBeTruthy();
    const attention = screen.getByRole('region', { name: 'Needs attention' });
    expect(await within(attention).findByText('No policy is inside its renewal window and nothing is due soon.')).toBeTruthy();
  });

  it('shows the API error (e.g. the auditor writing), and is not shown without strata.insurance.manage', async () => {
    renderProduct(strataProduct, '/app/strata/insurance', session(), jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/insurance-policies?status=expiring') return new Response(JSON.stringify({ title: 'Register unavailable', status: 503 }), { status: 503, headers: { 'content-type': 'application/problem+json' } });
      return ok({ data: [] });
    }));
    expect(await screen.findByText('Register unavailable')).toBeTruthy();
    cleanup();

    renderProduct(strataProduct, '/app/strata/insurance', session(), jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/schemes/s1/compliance-items' && req.method === 'POST') return new Response(JSON.stringify({ title: 'Forbidden', status: 403, detail: 'You do not have permission to do this' }), { status: 403, headers: { 'content-type': 'application/problem+json' } });
      return ok({ data: [] });
    }));
    const compliance = await screen.findByRole('region', { name: 'Compliance' });
    fireEvent.click(within(compliance).getByRole('button', { name: 'New item' }));
    const form = await within(compliance).findByRole('form', { name: 'New compliance item' });
    fireEvent.change(within(form).getByLabelText('Obligation'), { target: { value: 'AFSS' } });
    fireEvent.change(within(form).getByLabelText('Due'), { target: { value: '2027-01-01' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add item' }));
    expect(await within(compliance).findByText('You do not have permission to do this')).toBeTruthy();
    cleanup();

    renderProduct(strataProduct, '/app/strata/insurance', session(), jsonFetch((req) => (apiPath(req) === '/me' ? ok(meFixture(['strata'], ['strata.scheme.read'])) : ok({ data: [] }))));
    expect(await screen.findByText('We couldn’t find that page')).toBeTruthy();
  });
});
