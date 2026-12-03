// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchMyOpenWorkOrders, fetchMyPendingApprovals, laneOf, sortByDue } from './fmMyWork';
import type { ApiWorkOrder } from './fmApi';

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
afterEach(() => vi.restoreAllMocks());
const ok = (body: unknown) => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(body), { status: 200 }));
const wo = (id: string, completeDueAt: string | null) => ({ id, completeDueAt }) as ApiWorkOrder;

describe('FM my work', () => {
  it('asks for the open work orders in the user reach', async () => {
    const f = ok({ data: [wo('b', null), wo('a', '2026-12-05T00:00:00Z')] });
    const rows = await fetchMyOpenWorkOrders();
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/fm/me/work-orders?status=new%2Cassigned%2Caccepted%2Cin_progress%2Con_hold%2Cawaiting_approval&limit=100');
    expect(rows.map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('asks only for pending approvals this user may decide', async () => {
    const f = ok({ data: [] });
    await fetchMyPendingApprovals();
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/approvals?status=pending&mine=true');
  });

  it('puts each open status in one lane and drops closed ones', () => {
    expect(['new', 'assigned', 'accepted', 'in_progress', 'on_hold', 'awaiting_approval', 'completed', 'closed'].map(laneOf)).toEqual(['unassigned', 'todo', 'todo', 'todo', 'waiting', 'waiting', null, null]);
    expect(sortByDue([wo('x', '2027-01-02T00:00:00Z'), wo('y', '2027-01-01T00:00:00Z')]).map((w) => w.id)).toEqual(['y', 'x']);
  });
});
