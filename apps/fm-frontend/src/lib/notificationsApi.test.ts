// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchNotifications, markAllNotificationsRead, markNotificationRead, notificationKind, notificationLink, notificationTitle, timeAgo } from './notificationsApi';

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
afterEach(() => vi.restoreAllMocks());
const ok = (body: unknown) => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(body), { status: 200 }));

describe('notifications API', () => {
  it('lists unread only when asked and returns the unread count', async () => {
    const f = ok({ data: [], unread: 3 });
    expect(await fetchNotifications({ unreadOnly: true })).toEqual({ data: [], unread: 3 });
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/notifications?unread=true&limit=100');
    await fetchNotifications();
    expect(f.mock.calls[1][0]).toBe('http://api.test/api/v1/notifications?limit=100');
  });

  it('marks one and all read', async () => {
    const f = ok({ updated: 2 });
    await markNotificationRead('n1');
    await markAllNotificationsRead();
    expect(f.mock.calls.map((c) => [c[0], c[1]?.method])).toEqual([
      ['http://api.test/api/v1/notifications/n1/read', 'POST'],
      ['http://api.test/api/v1/notifications/read-all', 'POST'],
    ]);
  });

  it('links to the work order or the approvals queue, and names the event', () => {
    expect(notificationLink({ templateKey: 'fm.workorder.assigned', data: { workOrderId: 'w1' } })).toBe('/app/fm/work-orders/w1');
    expect(notificationLink({ templateKey: 'approval.requested', data: {} })).toBe('/app/common/approvals');
    expect(notificationLink({ templateKey: 'identity.invite.created', data: {} })).toBeNull();
    expect(notificationKind('fm.workorder.sla_breached')).toBe('sla');
    expect(notificationTitle({ title: null, templateKey: 'fm.workorder.completed' })).toBe('Fm workorder completed');
  });

  it('says how long ago', () => {
    const now = Date.parse('2026-12-04T10:00:00Z');
    expect(timeAgo('2026-12-04T09:55:00Z', now)).toBe('5 mins ago');
    expect(timeAgo('2026-12-04T07:00:00Z', now)).toBe('3 hours ago');
    expect(timeAgo('2026-12-03T09:00:00Z', now)).toBe('Yesterday');
  });
});
