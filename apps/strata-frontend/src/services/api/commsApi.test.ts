// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  audienceText,
  createCampaign,
  fetchCampaigns,
  fetchMyNotifications,
  fetchWall,
  markAllNotificationsRead,
  moderateWallPost,
  postToWall,
  reportWallPost,
  sendCampaign,
  testSendCampaign,
  unknownMergeFields,
} from './commsApi';
import { ApiProblemError } from './vertexApi';

const json = (body: unknown, status = 200) => () => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
afterEach(() => vi.restoreAllMocks());

describe('comms campaigns API', () => {
  it('lists campaigns from { data }', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(json({ data: [{ id: 'c1', name: 'AGM notice' }] }));
    expect(await fetchCampaigns()).toEqual([{ id: 'c1', name: 'AGM notice' }]);
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/strata/campaigns');
  });

  it('creates a campaign with the exact body the API validates', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(json({ id: 'c1' }, 201));
    const input = { name: 'N', subject: 'S {{scheme.name}}', body: 'B', category: 'operational' as const, channels: ['email' as const], audience: { schemeIds: ['s1'], roles: ['owner' as const] } };
    await createCampaign(input);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('http://api.test/api/v1/strata/campaigns');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual(input);
  });

  it('test-sends and sends by id, and surfaces 409 TEST_REQUIRED as an API problem', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(json({ testedAt: '2026-12-03T00:00:00Z', deliveries: [] })).mockImplementationOnce(json({ code: 'TEST_REQUIRED', detail: 'send a test to yourself first' }, 409));
    await testSendCampaign('c 1');
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/strata/campaigns/c%201/test');
    const err = await sendCampaign('c1').catch((e: unknown) => e);
    expect(f.mock.calls[1][0]).toBe('http://api.test/api/v1/strata/campaigns/c1/send');
    expect(err).toBeInstanceOf(ApiProblemError);
    expect((err as ApiProblemError).status).toBe(409);
  });

  it('flags merge fields the API would refuse', () => {
    expect(unknownMergeFields('Hi {{owner.first_name}}, {{ lot.label }} owes {{balance.total}} in {{scheme.name}}')).toEqual([]);
    expect(unknownMergeFields('Hi {{owner.name}} {{x}} {{x}}')).toEqual(['owner.name', 'x']);
  });

  it('describes an audience', () => {
    expect(audienceText({ schemeIds: ['s1'], roles: ['owner', 'committee'] }, () => 'Harbour View')).toBe('Owners, Committee · Harbour View');
    expect(audienceText({ schemeIds: ['s1', 's2'], roles: ['occupier'] })).toBe('Occupiers · 2 schemes');
  });
});

describe('walls API', () => {
  it('reads a wall with the wall kind as a query parameter', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(json({ data: [], moderator: true }));
    expect(await fetchWall('s1', 'committee')).toEqual({ data: [], moderator: true });
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/strata/schemes/s1/wall?wall=committee');
  });

  it('posts, reports and moderates', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(json({ id: 'p1' }));
    await postToWall('s1', 'community', 'Lift is fixed');
    await reportWallPost('p1');
    await reportWallPost('p1', 'spam');
    await moderateWallPost('p1', { pinned: true });
    expect(f.mock.calls.map((c) => c[0])).toEqual([
      'http://api.test/api/v1/strata/schemes/s1/wall',
      'http://api.test/api/v1/strata/wall-posts/p1/report',
      'http://api.test/api/v1/strata/wall-posts/p1/report',
      'http://api.test/api/v1/strata/wall-posts/p1/moderate',
    ]);
    expect(f.mock.calls.map((c) => JSON.parse(String(c[1]?.body)))).toEqual([{ wall: 'community', body: 'Lift is fixed' }, {}, { reason: 'spam' }, { pinned: true }]);
  });
});

describe('my notifications API', () => {
  it('lists and marks all read', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(json({ data: [], unread: 0 })).mockImplementationOnce(json({ updated: 3 }));
    await fetchMyNotifications({ unread: true, limit: 50 });
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/notifications?unread=true&limit=50');
    expect(await markAllNotificationsRead()).toEqual({ updated: 3 });
    expect(f.mock.calls[1][0]).toBe('http://api.test/api/v1/notifications/read-all');
  });
});
