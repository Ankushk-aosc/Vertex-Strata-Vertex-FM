/**
 * BACKEND_AUDIT M3: the Strata Meetings screen on the real API shapes (meetings.service.ts DTOs, OPENAPI Meeting /
 * MeetingDetail / Motion): list, create (exact request), motions, the notice-period refusal, recording a vote while
 * open, results after close, the permission gate and accessibility (axe).
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { apiPath, fakeAuth, jsonFetch, meFixture, ok, renderProduct } from '@vertex/web-platform/testing';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { strataProduct } from './product';

const session = () => fakeAuth({ accessToken: 'tok', expired: false });
const PERMS = ['strata.scheme.read', 'strata.meeting.manage', 'strata.contact.manage'];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const asyncFetch = (handler: (req: Request) => Promise<Response>) => jsonFetch(handler as unknown as (req: Request) => Response);
const noSerious = async (el: Element) => {
  const res = await axe.run(el, { rules: { 'color-contrast': { enabled: false } } });
  expect(res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
};

const SCHEMES = { data: [{ id: 's1', name: 'Harbour View', registrationNo: 'SP-100' }], nextCursor: null };
const LOTS = { data: [{ id: 'l1', lotNumber: '1', unitLabel: 'Unit 1' }, { id: 'l2', lotNumber: '2', unitLabel: null }], nextCursor: null };
const CONTACTS = { data: [{ id: 'c1', displayName: 'Penny Proxy' }], nextCursor: null };
const MEETING = { id: 'm1', schemeId: 's1', type: 'agm', scheduledAt: '2027-03-22T09:00:00.000Z', mode: 'hybrid', location: 'Community room', videoLink: null, recordDate: null, quorumPct: 25, status: 'draft', noticeSentAt: null, openedAt: null, closedAt: null, createdAt: '2026-11-27T00:00:00.000Z' };
const motion = (over: Record<string, unknown> = {}) => ({ id: 'mo1', meetingId: 'm1', number: 1, title: 'Adopt the budget', body: null, resolutionType: 'ordinary', weighting: 'per_lot', secretBallot: false, status: 'draft', votesRecorded: 0, result: null, ...over });
const detail = (over: Record<string, unknown> = {}) => ({ ...MEETING, motions: [motion()], proxies: [], attendance: [], quorum: { representedLots: 0, totalLots: 2, quorumPct: 25, met: false }, ...over });

afterEach(cleanup);

describe('BACKEND_AUDIT M3: Strata Meetings screen', () => {
  it('lists meetings, creates one with the exact body, adds a motion and shows the notice-period refusal', async () => {
    const sent: Record<string, unknown[]> = { create: [], motion: [], move: [] };
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/schemes/s1/lots') return ok(LOTS);
      if (url === '/contacts') return ok(CONTACTS);
      if (url === '/strata/schemes/s1/meetings' && req.method === 'POST') {
        sent.create!.push(await req.json());
        return json(201, detail({ motions: [] }));
      }
      if (url === '/strata/schemes/s1/meetings') return ok({ data: [MEETING] });
      if (url === '/strata/meetings/m1/motions') {
        sent.motion!.push(await req.json());
        return json(201, motion());
      }
      if (url === '/strata/meetings/m1/transitions') {
        sent.move!.push(await req.json());
        return json(422, { title: 'Validation failed', status: 422, code: 'VALIDATION_FAILED', errors: [{ path: '/scheduledAt', code: 'NOTICE_PERIOD', message: "a agm needs 21 days' notice (D-05 default, not signed off)" }] });
      }
      if (url === '/strata/meetings/m1') return ok(detail());
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(strataProduct, '/app/strata/meetings', session(), api);
    expect(await screen.findByRole('heading', { name: 'Meetings' })).toBeTruthy();
    const row = await screen.findByRole('button', { name: /^AGM · / });
    await noSerious(container);

    fireEvent.click(screen.getByRole('button', { name: 'New meeting' }));
    const form = await screen.findByRole('form', { name: 'New meeting' });
    fireEvent.change(within(form).getByLabelText('Type'), { target: { value: 'egm' } });
    fireEvent.change(within(form).getByLabelText('Date and time'), { target: { value: '2027-04-01T18:30' } });
    fireEvent.change(within(form).getByLabelText('Mode'), { target: { value: 'online' } });
    fireEvent.change(within(form).getByLabelText('Quorum (% of lots)'), { target: { value: '30' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Create meeting' }));
    await waitFor(() => expect(sent.create).toHaveLength(1));
    expect(sent.create![0]).toEqual({ type: 'egm', scheduledAt: new Date('2027-04-01T18:30').toISOString(), mode: 'online', quorumPct: 30 });

    fireEvent.click(row);
    const panel = await screen.findByRole('region', { name: /^AGM/ });
    expect(within(panel).getByText(/0 of 2 lots represented \(needs 25%\) — not met/)).toBeTruthy();
    const motionForm = within(panel).getByRole('form', { name: 'Add a motion' });
    fireEvent.change(within(motionForm).getByLabelText('Motion'), { target: { value: 'Repaint the building' } });
    fireEvent.change(within(motionForm).getByLabelText('Resolution'), { target: { value: 'special' } });
    fireEvent.change(within(motionForm).getByLabelText('Weighting'), { target: { value: 'entitlement' } });
    fireEvent.click(within(motionForm).getByLabelText('Secret ballot'));
    fireEvent.click(within(motionForm).getByRole('button', { name: 'Add motion' }));
    await waitFor(() => expect(sent.motion).toEqual([{ title: 'Repaint the building', resolutionType: 'special', weighting: 'entitlement', secretBallot: true }]));

    fireEvent.click(within(panel).getByRole('button', { name: 'Issue notice' }));
    await waitFor(() => expect(sent.move).toEqual([{ to: 'notice_issued' }]));
    expect((await within(panel).findByRole('alert')).textContent).toContain("21 days' notice");
    await noSerious(container);
  });

  it('records a vote for a lot while open, and shows results once closed', async () => {
    const votes: unknown[] = [];
    let state: 'open' | 'closed' = 'open';
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/schemes/s1/lots') return ok(LOTS);
      if (url === '/contacts') return ok(CONTACTS);
      if (url === '/strata/schemes/s1/meetings') return ok({ data: [{ ...MEETING, status: state }] });
      if (url === '/strata/motions/mo1/recorded-votes') {
        votes.push(await req.json());
        return ok({ motionId: 'mo1', lotId: 'l2', choice: 'against', weight: 1, channel: 'staff', viaProxy: false, changed: false });
      }
      if (url === '/strata/meetings/m1/transitions') {
        state = 'closed';
        return ok(detail({ status: 'closed' }));
      }
      if (url === '/strata/meetings/m1') {
        return ok(
          state === 'open'
            ? detail({ status: 'open', motions: [motion({ status: 'open', votesRecorded: 1 })], attendance: [{ lotId: 'l1', lotNumber: '1', recordedAt: '2027-03-22T09:00:00.000Z' }], quorum: { representedLots: 1, totalLots: 2, quorumPct: 25, met: true } })
            : detail({ status: 'closed', motions: [motion({ status: 'carried', votesRecorded: 2, result: { for: 1, against: 0, abstain: 1, votesCast: 1, outcome: 'carried', lotsVoted: 2, weighting: 'per_lot', rule: 'BR-ST-19 default (D-05, not signed off)' } })] }),
        );
      }
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(strataProduct, '/app/strata/meetings', session(), api);
    fireEvent.click(await screen.findByRole('button', { name: /^AGM · / }));
    const panel = await screen.findByRole('region', { name: /^AGM/ });
    expect(within(panel).getByText('1 lot voted')).toBeTruthy();
    const voteForm = within(panel).getByRole('form', { name: 'Record a vote' });
    await waitFor(() => expect(within(voteForm).getAllByRole('option', { name: /^Lot / }).length).toBe(2));
    fireEvent.change(within(voteForm).getByLabelText('Lot'), { target: { value: 'l2' } });
    fireEvent.change(within(voteForm).getByLabelText('Vote'), { target: { value: 'against' } });
    fireEvent.click(within(voteForm).getByRole('button', { name: 'Record vote' }));
    await waitFor(() => expect(votes).toEqual([{ lotId: 'l2', choice: 'against' }]));
    await noSerious(container);

    fireEvent.click(within(panel).getByRole('button', { name: 'Close meeting and count votes' }));
    expect(await within(panel).findByText('for 1 · against 0 · abstain 1')).toBeTruthy();
    expect(within(panel).getByText('carried')).toBeTruthy();
  });

  it('shows an empty state, the API error, and is not shown without strata.meeting.manage', async () => {
    renderProduct(strataProduct, '/app/strata/meetings', session(), jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      return ok({ data: [] });
    }));
    expect(await screen.findByText('No meetings yet')).toBeTruthy();
    cleanup();

    renderProduct(strataProduct, '/app/strata/meetings', session(), jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      return new Response(JSON.stringify({ title: 'Meetings unavailable', status: 503 }), { status: 503, headers: { 'content-type': 'application/problem+json' } });
    }));
    expect(await screen.findByText('Meetings unavailable')).toBeTruthy();
    cleanup();

    renderProduct(strataProduct, '/app/strata/meetings', session(), jsonFetch((req) => (apiPath(req) === '/me' ? ok(meFixture(['strata'], ['strata.scheme.read'])) : ok({ data: [] }))));
    expect(await screen.findByText('We couldn’t find that page')).toBeTruthy();
  });
});
