/**
 * BACKEND_AUDIT M6: the owner portal (/portal) and the public pay page (/pay/$token) on the real API shapes
 * (portal.service.ts and finance pay-link DTOs; OPENAPI PortalHome, PortalSchemeSummary, Ballot, WallPost): home with
 * what is owed and Pay now (Idempotency-Key, redirect to the provider), the committee summary, the levy ledger,
 * voting, the community wall, the paid banner, the pay page's charge choice, empty and error states, and axe.
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { apiPath, fakeAuth, jsonFetch, meFixture, ok, renderProduct } from '@vertex/web-platform/testing';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkoutRedirect } from './pay';
import { strataProduct } from './product';

const session = () => fakeAuth({ accessToken: 'tok', expired: false });
const OWNER = ['strata.scheme.read', 'strata.lot.read', 'strata.ledger.read', 'strata.payment.create', 'strata.vote.cast', 'strata.wall.post'];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const asyncFetch = (handler: (req: Request) => Promise<Response>) => jsonFetch(handler as unknown as (req: Request) => Response);
const noSerious = async (el: Element) => {
  const res = await axe.run(el, { rules: { 'color-contrast': { enabled: false } } });
  expect(res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
};
const aud = (c: number) => ({ amountCents: c, currency: 'AUD' });

const HOME = {
  asAt: '2026-11-28',
  currency: 'AUD',
  lots: [
    { lotId: 'l1', lotNumber: '1', unitLabel: 'Unit 1', schemeId: 's1', schemeName: 'Harbour View', relation: 'owner', crn: '1000012', outstanding: aud(42_050), overdue: aud(12_050), nextDueDate: '2026-12-18', openCharges: 2, canPay: true },
    { lotId: 'l2', lotNumber: '2', unitLabel: null, schemeId: 's1', schemeName: 'Harbour View', relation: 'occupier', crn: null, outstanding: null, overdue: null, nextDueDate: null, openCharges: 0, canPay: false },
  ],
  committee: [{ schemeId: 's1', schemeName: 'Harbour View', position: 'treasurer', summary: true }],
};
const SUMMARY = { schemeId: 's1', schemeName: 'Harbour View', asAt: '2026-11-28', trustCash: aud(2_500_000), adminCash: aud(0), capitalWorksCash: aud(0), unassignedCash: aud(2_500_000), bankBalance: null, bankStatementDate: null, investments: aud(0), schemeArrears: aud(1_500_000) };
const LEDGER = { lotId: 'l1', openingBalance: aud(0), closingBalance: aud(42_050), from: null, to: null, lines: [{ date: '2026-11-18', type: 'sundry', fund: null, description: 'Key replacement', debit: aud(12_050), credit: aud(0), runningBalance: aud(12_050) }] };
const MEETING = { id: 'm1', schemeId: 's1', type: 'agm', scheduledAt: '2026-12-20T09:00:00.000Z', mode: 'onsite', location: 'Lobby', videoLink: null, recordDate: '2026-12-20', quorumPct: 25, status: 'open', noticeSentAt: '2026-11-20T00:00:00.000Z', openedAt: '2026-12-20T09:00:00.000Z', closedAt: null, createdAt: '2026-11-01T00:00:00.000Z' };
const ballot = (choice: string | null) => ({ meeting: MEETING, lots: [{ lotId: 'l1', lotNumber: '1', viaProxy: false }], motions: [{ id: 'mo1', number: 1, title: 'Adopt the budget', body: null, resolutionType: 'ordinary', secretBallot: false, status: 'open', result: null, myVotes: choice ? [{ lotId: 'l1', choice }] : [] }] });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('BACKEND_AUDIT M6: owner portal', () => {
  it('home shows what is owed, pays through the provider, and shows the committee summary', async () => {
    const go = vi.spyOn(checkoutRedirect, 'go').mockImplementation(() => undefined);
    const intents: Array<{ key: string | null; body: unknown }> = [];
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], OWNER));
      if (url === '/portal/home') return ok(HOME);
      if (url === '/portal/schemes/s1/summary') return ok(SUMMARY);
      if (url === '/portal/payments/intent') {
        intents.push({ key: req.headers.get('idempotency-key'), body: await req.json() });
        return json(201, { checkoutSessionId: 'cs_1', checkoutUrl: 'https://pay.example.test/cs_1', amount: aud(42_050), chargeIds: ['c1', 'c2'] });
      }
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(strataProduct, '/portal', session(), api);
    const lot = await screen.findByRole('listitem', { name: 'Harbour View Unit 1 (lot 1)' });
    expect(within(lot).getByText('$420.50')).toBeTruthy();
    expect(within(lot).getByText('($120.50 overdue)')).toBeTruthy();
    expect(within(lot).getByText('Next due 2026-12-18')).toBeTruthy();
    const resident = screen.getByRole('listitem', { name: 'Harbour View Lot 2' });
    expect(within(resident).queryByRole('button', { name: /Pay/ })).toBeNull();
    const summary = await screen.findByRole('region', { name: 'Committee summary Harbour View' });
    expect(within(summary).getByText('$25,000.00 not yet split by fund')).toBeTruthy();
    expect(within(summary).getByText('No statement yet')).toBeTruthy();
    expect(within(summary).getByText('$15,000.00')).toBeTruthy();
    await noSerious(container);

    fireEvent.click(within(lot).getByRole('button', { name: 'Pay $420.50 for Unit 1 (lot 1)' }));
    await waitFor(() => expect(go).toHaveBeenCalledWith('https://pay.example.test/cs_1'));
    expect(intents).toHaveLength(1);
    expect(intents[0]!.body).toEqual({ lotId: 'l1' });
    expect(intents[0]!.key).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('shows the levy ledger, votes on an open motion and posts on the community wall', async () => {
    let choice: string | null = null;
    const votes: unknown[] = [];
    const posts: unknown[] = [];
    const reports: string[] = [];
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], OWNER));
      if (url === '/portal/home') return ok({ ...HOME, committee: [] });
      if (url === '/strata/lots/l1/ledger') return ok(LEDGER);
      if (url === '/strata/my-meetings') return ok({ data: [MEETING] });
      if (url === '/strata/meetings/m1/ballot') return ok(ballot(choice));
      if (url === '/strata/motions/mo1/votes') {
        const b = (await req.json()) as { choice: string };
        votes.push(b);
        choice = b.choice;
        return ok({ motionId: 'mo1', lotId: 'l1', choice: b.choice, weight: 1, channel: 'online', viaProxy: false, changed: false });
      }
      if (url === '/strata/schemes/s1/wall' && req.method === 'POST') {
        posts.push(await req.json());
        return json(201, { id: 'p2', schemeId: 's1', wall: 'community', authorContactId: 'k1', authorName: 'Olive Owner', body: 'Hi all', pinned: false, createdAt: '2026-11-28T00:00:00.000Z' });
      }
      if (url === '/strata/schemes/s1/wall?wall=community') return ok({ moderator: false, data: [{ id: 'p1', schemeId: 's1', wall: 'community', authorContactId: 'k9', authorName: 'Ned Neighbour', body: 'Bin night moved', pinned: true, createdAt: '2026-11-27T00:00:00.000Z' }] });
      if (url === '/strata/wall-posts/p1/report') {
        reports.push('p1');
        return ok({ postId: 'p1', reports: 1, hidden: false, alreadyReported: false });
      }
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(strataProduct, '/portal', session(), api);
    const nav = await screen.findByRole('navigation', { name: 'Portal' });

    fireEvent.click(within(nav).getByRole('button', { name: 'Levies' }));
    const levies = await screen.findByRole('region', { name: 'My levies' });
    expect(await within(levies).findByText('Key replacement')).toBeTruthy();
    expect(within(levies).getByText('$420.50')).toBeTruthy();

    fireEvent.click(await within(nav).findByRole('button', { name: 'Meetings' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Open ballot' }));
    const group = await screen.findByRole('group', { name: 'Vote for lot 1 on motion 1' });
    await noSerious(container);
    fireEvent.click(within(group).getByRole('button', { name: 'For' }));
    await waitFor(() => expect(votes).toEqual([{ lotId: 'l1', choice: 'for' }]));
    await waitFor(() => expect(within(screen.getByRole('group', { name: 'Vote for lot 1 on motion 1' })).getByRole('button', { name: 'For' }).getAttribute('aria-pressed')).toBe('true'));

    fireEvent.click(within(nav).getByRole('button', { name: 'Community' }));
    const wall = await screen.findByRole('region', { name: 'Community wall' });
    expect(await within(wall).findByText('Bin night moved')).toBeTruthy();
    fireEvent.change(within(wall).getByLabelText('New post'), { target: { value: 'Hi all' } });
    fireEvent.click(within(wall).getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(posts).toEqual([{ wall: 'community', body: 'Hi all' }]));
    fireEvent.click(within(wall).getByRole('button', { name: 'Report post by Ned Neighbour' }));
    expect(await within(wall).findByText('Thanks, the post was reported to the strata manager.')).toBeTruthy();
    expect(reports).toEqual(['p1']);
  });

  it('shows the paid banner after checkout, the empty home, and the API error', async () => {
    renderProduct(strataProduct, '/portal?paid=1', session(), jsonFetch((req) => (apiPath(req) === '/me' ? ok(meFixture(['strata'], OWNER)) : apiPath(req) === '/portal/home' ? ok({ asAt: '2026-11-28', currency: 'AUD', lots: [], committee: [] }) : new Response(null, { status: 404 }))));
    expect(await screen.findByRole('status')).toBeTruthy();
    expect(await screen.findByText('No lots linked to your account yet')).toBeTruthy();
    cleanup();
    renderProduct(strataProduct, '/portal', session(), jsonFetch((req) => (apiPath(req) === '/me' ? ok(meFixture(['strata'], OWNER)) : apiPath(req) === '/portal/home' ? new Response(JSON.stringify({ title: 'Portal unavailable', status: 503 }), { status: 503, headers: { 'content-type': 'application/problem+json' } }) : ok({}))));
    expect(await screen.findByText('Portal unavailable')).toBeTruthy();
  });
});

describe('BACKEND_AUDIT M6: pay page', () => {
  const LINK = { scheme: 'Harbour View', lotNumber: '3', crn: '1000038', charges: [{ id: 'c1', description: 'Admin levy Q3', dueDate: '2026-10-01', outstanding: aud(50_000) }, { id: 'c2', description: 'Capital works levy Q3', dueDate: '2026-10-01', outstanding: aud(25_000) }], total: aud(75_000) };

  it('pays all or some charges without a login and redirects to the provider', async () => {
    const go = vi.spyOn(checkoutRedirect, 'go').mockImplementation(() => undefined);
    const bodies: unknown[] = [];
    const auth = fakeAuth(null);
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      if (url === '/pay/tok1') return ok(LINK);
      if (url === '/pay/tok1/checkout') {
        bodies.push(await req.json());
        return json(201, { checkoutSessionId: 'cs_9', url: 'https://pay.example.test/cs_9', amount: aud(50_000) });
      }
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(strataProduct, '/pay/tok1', auth, api);
    const form = await screen.findByRole('form', { name: 'Choose what to pay' });
    expect(screen.getByText(/reference 1000038/)).toBeTruthy();
    expect(within(form).getByRole('button', { name: 'Pay $750.00' })).toBeTruthy();
    await noSerious(container);
    fireEvent.click(within(form).getByLabelText(/Capital works levy Q3/));
    fireEvent.click(within(form).getByRole('button', { name: 'Pay $500.00' }));
    await waitFor(() => expect(go).toHaveBeenCalledWith('https://pay.example.test/cs_9'));
    expect(bodies).toEqual([{ chargeIds: ['c1'] }]);
    expect(auth.login).not.toHaveBeenCalled();
  });

  it('says thank you after checkout and shows when nothing is owed', async () => {
    renderProduct(strataProduct, '/pay/tok2?paid=1', fakeAuth(null), jsonFetch((req) => (apiPath(req) === '/pay/tok2' ? ok({ ...LINK, charges: [], total: aud(0) }) : new Response(null, { status: 404 }))));
    expect(await screen.findByRole('status')).toBeTruthy();
    expect(await screen.findByText('Nothing to pay')).toBeTruthy();
  });
});
