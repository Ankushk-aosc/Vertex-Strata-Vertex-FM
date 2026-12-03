// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchMyOpenTasks, fetchRecentNotifications, roleNames } from './homeApi';

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
afterEach(() => vi.restoreAllMocks());

describe('home API', () => {
  it('asks for the signed-in user own open tasks', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ data: [{ id: 't1' }] }))));
    expect(await fetchMyOpenTasks()).toEqual([{ id: 't1' }]);
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/tasks?status=open&mine=true');
  });

  it('reads the latest notifications and the unread count, empty when there are none', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(new Response(JSON.stringify({}))));
    expect(await fetchRecentNotifications(3)).toEqual({ data: [], unread: 0 });
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/notifications?limit=3');
  });

  it('names roles once each', () => {
    expect(roleNames([{ role: 'strata_manager' }, { role: 'strata_manager', scopeType: 'scheme' }, { role: 'auditor' }, {}])).toEqual(['Strata manager', 'Auditor']);
    expect(roleNames(undefined)).toEqual([]);
  });
});
