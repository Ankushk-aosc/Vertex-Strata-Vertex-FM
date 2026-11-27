/**
 * BACKEND_AUDIT M4: the Strata Comms screen on the real API shapes (comms.service.ts DTOs, OPENAPI Campaign /
 * CampaignDetail / WallPost): creating a campaign (exact request), preview, the mandatory test before send, the
 * delivery log, wall moderation, empty and error states, the permission gate and accessibility (axe).
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { apiPath, fakeAuth, jsonFetch, meFixture, ok, renderProduct } from '@vertex/web-platform/testing';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { strataProduct } from './product';

const session = () => fakeAuth({ accessToken: 'tok', expired: false });
const PERMS = ['strata.scheme.read', 'strata.campaign.send', 'strata.wall.post'];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const asyncFetch = (handler: (req: Request) => Promise<Response>) => jsonFetch(handler as unknown as (req: Request) => Response);
const noSerious = async (el: Element) => {
  const res = await axe.run(el, { rules: { 'color-contrast': { enabled: false } } });
  expect(res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
};

const SCHEMES = { data: [{ id: 's1', name: 'Harbour View', registrationNo: 'SP-100' }], nextCursor: null };
const CAMPAIGN = { id: 'c1', name: 'Lift works', subject: 'Lift works at {{scheme.name}}', body: 'Dear {{owner.first_name}}', category: 'operational', channels: ['email', 'in_app'], audience: { schemeIds: ['s1'], roles: ['owner'] }, status: 'draft', testedAt: null, sentAt: null, createdAt: '2026-11-27T00:00:00.000Z', updatedAt: '2026-11-27T00:00:00.000Z' };
const DETAIL = { ...CAMPAIGN, delivery: { sent: 0, failed: 0, optedOut: 0, recipients: [] } };
const PREVIEW = { count: 2, sample: [{ contactId: 'k1', name: 'Olive Owner', lotLabel: 'Unit 1', schemeName: 'Harbour View' }], rendered: { subject: 'Lift works at Harbour View', body: 'Dear Olive\nSee you soon' } };
const POSTS = { moderator: true, data: [{ id: 'p1', schemeId: 's1', wall: 'community', authorContactId: 'k1', authorName: 'Olive Owner', body: 'Bin night moved', pinned: false, createdAt: '2026-11-27T00:00:00.000Z', hidden: true, reportCount: 3 }] };

afterEach(cleanup);

describe('BACKEND_AUDIT M4: Strata Comms screen', () => {
  it('creates a campaign with the exact body, previews it, and only sends after a test', async () => {
    const created: unknown[] = [];
    let tested = false;
    let sent = false;
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/campaigns' && req.method === 'POST') {
        created.push(await req.json());
        return json(201, CAMPAIGN);
      }
      if (url === '/strata/campaigns') return ok({ data: [CAMPAIGN] });
      if (url === '/strata/campaigns/c1/preview') return ok(PREVIEW);
      if (url === '/strata/campaigns/c1/test') {
        tested = true;
        return ok({ testedAt: '2026-11-28T01:00:00.000Z', deliveries: [{ channel: 'in_app', status: 'delivered' }] });
      }
      if (url === '/strata/campaigns/c1/send') {
        sent = true;
        return ok({ ...DETAIL, status: 'sent', testedAt: '2026-11-28T01:00:00.000Z', sentAt: '2026-11-28T01:05:00.000Z', delivery: { sent: 1, failed: 0, optedOut: 1, recipients: [{ contactId: 'k1', name: 'Olive Owner', status: 'sent', channels: ['email'] }, { contactId: 'k2', name: 'Quinn Quiet', status: 'opted_out', channels: [] }] } });
      }
      if (url === '/strata/campaigns/c1') {
        if (sent) return ok({ ...DETAIL, status: 'sent', testedAt: '2026-11-28T01:00:00.000Z', sentAt: '2026-11-28T01:05:00.000Z', delivery: { sent: 1, failed: 0, optedOut: 1, recipients: [{ contactId: 'k1', name: 'Olive Owner', status: 'sent', channels: ['email'] }, { contactId: 'k2', name: 'Quinn Quiet', status: 'opted_out', channels: [] }] } });
        return ok({ ...DETAIL, testedAt: tested ? '2026-11-28T01:00:00.000Z' : null });
      }
      if (url.startsWith('/strata/schemes/s1/wall')) return ok({ moderator: true, data: [] });
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(strataProduct, '/app/strata/comms', session(), api);
    expect(await screen.findByRole('heading', { name: 'Comms' })).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'New campaign' }));
    const form = await screen.findByRole('form', { name: 'New campaign' });
    fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Lift works' } });
    fireEvent.change(within(form).getByLabelText('Subject'), { target: { value: 'Lift works at {{scheme.name}}' } });
    fireEvent.change(within(form).getByLabelText('Message'), { target: { value: 'Dear {{owner.first_name}}' } });
    fireEvent.click(await within(form).findByLabelText('Harbour View'));
    fireEvent.click(within(form).getByLabelText('Committee'));
    fireEvent.click(within(form).getByRole('button', { name: 'Create campaign' }));
    await waitFor(() => expect(created).toHaveLength(1));
    expect(created[0]).toEqual({ name: 'Lift works', subject: 'Lift works at {{scheme.name}}', body: 'Dear {{owner.first_name}}', category: 'operational', channels: ['email', 'in_app'], audience: { schemeIds: ['s1'], roles: ['owner', 'committee'] } });

    const panel = await screen.findByRole('region', { name: 'Campaign Lift works' });
    expect(await within(panel).findByText('Lift works at Harbour View')).toBeTruthy();
    const sendBtn = await within(panel).findByRole('button', { name: 'Send to 2 recipients' });
    expect((sendBtn as HTMLButtonElement).disabled).toBe(true); // BR-ST-21: test first
    await noSerious(container);

    fireEvent.click(within(panel).getByRole('button', { name: 'Send me a test' }));
    expect(await within(panel).findByText('Test sent to you. Check it, then send.')).toBeTruthy();
    await waitFor(() => expect((within(panel).getByRole('button', { name: 'Send to 2 recipients' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(within(panel).getByRole('button', { name: 'Send to 2 recipients' }));
    expect(await within(panel).findByText('Sent: 1 delivered, 0 failed, 1 opted out.')).toBeTruthy();
    expect(await within(panel).findByText('opted out')).toBeTruthy();
  });

  it('moderates the wall: hidden posts are flagged and can be shown again', async () => {
    const moderated: unknown[] = [];
    const api = asyncFetch(async (req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/campaigns') return ok({ data: [] });
      if (url === '/strata/schemes/s1/wall?wall=community') return ok(POSTS);
      if (url === '/strata/wall-posts/p1/moderate') {
        moderated.push(await req.json());
        return ok({ ...POSTS.data[0], hidden: false });
      }
      return new Response(null, { status: 404 });
    });
    const { container } = renderProduct(strataProduct, '/app/strata/comms', session(), api);
    expect(await screen.findByText('No campaigns yet')).toBeTruthy();
    const wall = await screen.findByRole('region', { name: 'Wall moderation' });
    expect(await within(wall).findByText('hidden · 3 reports')).toBeTruthy();
    await noSerious(container);
    fireEvent.click(within(wall).getByRole('button', { name: 'Show post by Olive Owner' }));
    await waitFor(() => expect(moderated).toEqual([{ hidden: false }]));
    fireEvent.click(within(wall).getByRole('button', { name: 'Pin post by Olive Owner' }));
    await waitFor(() => expect(moderated).toEqual([{ hidden: false }, { pinned: true }]));
  });

  it('shows the API error, and is not shown without strata.campaign.send', async () => {
    renderProduct(strataProduct, '/app/strata/comms', session(), jsonFetch((req) => {
      const url = apiPath(req);
      if (url === '/me') return ok(meFixture(['strata'], PERMS));
      if (url === '/strata/schemes') return ok(SCHEMES);
      if (url === '/strata/campaigns') return new Response(JSON.stringify({ title: 'Comms unavailable', status: 503 }), { status: 503, headers: { 'content-type': 'application/problem+json' } });
      return ok({ moderator: true, data: [] });
    }));
    expect(await screen.findByText('Comms unavailable')).toBeTruthy();
    cleanup();
    renderProduct(strataProduct, '/app/strata/comms', session(), jsonFetch((req) => (apiPath(req) === '/me' ? ok(meFixture(['strata'], ['strata.scheme.read'])) : ok({ data: [] }))));
    expect(await screen.findByText('We couldn’t find that page')).toBeTruthy();
  });
});
