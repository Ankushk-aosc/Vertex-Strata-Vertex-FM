/**
 * BACKEND_AUDIT M10 against real Postgres:
 *  - POST /fm/me/sync (FR-FM-10 offline queue): a technician's queued actions (accept, check-in, start, checklist,
 *    time, complete) apply in order through the normal rules; a replayed batch changes nothing (time is not doubled);
 *    a bad event is rejected on its own while the rest apply; another user cannot reuse an event id; only executors
 *    may sync; tenant isolation and RLS on fm.sync_events;
 *  - the customer portal (SCR-261): an fm_client raises a request as themself and sees their client's requests only,
 *    with a status timeline that never shows who or where; owners with fm.request.create see only their own requests;
 *    other clients and tenants get 404.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let t0: string;
let region: string;
let clientA: string;
let clientB: string;
let propA: string;
let propB: string;
type Method = 'GET' | 'POST';
const coord = (method: Method, url: string, body?: unknown, tenant = 0) => h.call(method, url, { role: 'fm_coordinator', body, tenant });
const q = (text: string, params: unknown[] = [], tenant = t0) => asTenant(h.db, tenant, text, params);
const ev = () => randomUUID();

async function technician(tenant = 0) {
  const u = await h.identity([{ role: 'technician' }], tenant);
  const id = (await coord('POST', '/fm/technicians', { userId: u.userId, trades: ['cleaning'], hourlyRateCents: 6_000 }, tenant)).json().id as string;
  return { ...u, technicianId: id };
}
async function assignedWorkOrder(technicianId: string, property = propA, tenant = 0) {
  const wo = await coord('POST', '/fm/work-orders', { propertyId: property, priority: 'P3', category: 'cleaning', description: 'Lobby clean', checklist: [{ label: 'Mop floor', required: true }] }, tenant);
  expect(wo.statusCode, wo.body).toBe(201);
  const id = wo.json().id as string;
  expect((await coord('POST', `/fm/work-orders/${id}/assign`, { technicianId }, tenant)).statusCode).toBe(200);
  return { id, checklistItem: (await coord('GET', `/fm/work-orders/${id}`, undefined, tenant)).json().checklist[0].id as string };
}
const sync = (token: string, events: unknown[]) => h.call('POST', '/fm/me/sync', { token, body: { events } });

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  t0 = h.tenants[0]!;
  region = (await h.call('POST', '/fm/regions', { role: 'tenant_admin', body: { name: `R ${randomUUID().slice(0, 4)}` } })).json().id;
  clientA = (await h.call('POST', '/fm/clients', { role: 'tenant_admin', body: { name: 'Client A' } })).json().id;
  clientB = (await h.call('POST', '/fm/clients', { role: 'tenant_admin', body: { name: 'Client B' } })).json().id;
  propA = (await h.call('POST', '/fm/properties', { role: 'tenant_admin', body: { name: 'A Tower', regionId: region, clientId: clientA } })).json().id;
  propB = (await h.call('POST', '/fm/properties', { role: 'tenant_admin', body: { name: 'B Tower', regionId: region, clientId: clientB } })).json().id;
});
afterAll(async () => h?.close());

describe('FM field app sync (M10)', () => {
  it('applies a queued day of work in order, once; a replay changes nothing', async () => {
    const tech = await technician();
    const wo = await assignedWorkOrder(tech.technicianId);
    // The queued day is 28 Nov; the job must exist before its first event (FIX-07), so it is dated that morning.
    await asTenant(h.db, h.tenants[0]!, "UPDATE fm.work_orders SET created_at = '2026-11-28T09:00:00Z' WHERE id = $1", [wo.id]);
    await asTenant(h.db, h.tenants[0]!, "UPDATE fm.work_order_events SET occurred_at = '2026-11-28T09:00:00Z' WHERE work_order_id = $1", [wo.id]);
    const events = [
      { clientEventId: ev(), workOrderId: wo.id, type: 'transition', to: 'accepted', occurredAt: '2026-11-28T22:00:00+11:00' },
      { clientEventId: ev(), workOrderId: wo.id, type: 'check_in', geo: { lat: -33.86, lng: 151.2 }, occurredAt: '2026-11-28T22:30:00+11:00' },
      { clientEventId: ev(), workOrderId: wo.id, type: 'transition', to: 'in_progress', occurredAt: '2026-11-28T22:31:00+11:00' },
      { clientEventId: ev(), workOrderId: wo.id, type: 'checklist', items: [{ id: wo.checklistItem, done: true }] },
      { clientEventId: ev(), workOrderId: wo.id, type: 'time_entry', minutes: 45 },
      { clientEventId: ev(), workOrderId: wo.id, type: 'transition', to: 'completed', occurredAt: '2026-11-28T23:20:00+11:00' },
    ];
    const first = await sync(tech.token, events);
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toMatchObject({ applied: 6, rejected: 0, duplicates: 0 });
    expect(first.json().results.map((r: { status: string }) => r.status)).toEqual(['applied', 'applied', 'applied', 'applied', 'applied', 'applied']);
    expect(first.json().results.at(-1)).toMatchObject({ workOrderStatus: 'completed', duplicate: false });
    expect((await coord('GET', `/fm/work-orders/${wo.id}`)).json()).toMatchObject({ status: 'completed' });
    // the device did not hear back and sends the same batch again: nothing changes, time is not doubled
    const again = await sync(tech.token, events);
    expect(again.json()).toMatchObject({ applied: 0, rejected: 0, duplicates: 6 });
    expect(again.json().results.every((r: { status: string; duplicate: boolean }) => r.status === 'applied' && r.duplicate)).toBe(true);
    expect((await q('SELECT coalesce(sum(minutes), 0)::int AS m FROM fm.time_entries WHERE work_order_id = $1', [wo.id])).rows[0].m).toBe(45);
    // the offline times are kept on the events
    const checkIn = (await q("SELECT occurred_at FROM fm.work_order_events WHERE work_order_id = $1 AND type = 'check_in'", [wo.id])).rows[0];
    expect(new Date(checkIn.occurred_at).toISOString()).toBe('2026-11-28T11:30:00.000Z');
  });

  it('a bad event is rejected on its own and kept; later events still apply; ids cannot be reused by others', async () => {
    const tech = await technician();
    const mine = await assignedWorkOrder(tech.technicianId);
    const other = await technician();
    const theirs = await assignedWorkOrder(other.technicianId);
    const reusedId = ev();
    const res = await sync(tech.token, [
      { clientEventId: ev(), workOrderId: theirs.id, type: 'transition', to: 'accepted' }, // not assigned to me
      { clientEventId: ev(), workOrderId: mine.id, type: 'transition', to: 'in_progress' }, // must accept first
      { clientEventId: reusedId, workOrderId: mine.id, type: 'transition', to: 'accepted' },
      { clientEventId: ev(), workOrderId: mine.id, type: 'time_entry', minutes: 10 }, // only while in progress
    ]);
    expect(res.statusCode, res.body).toBe(200);
    const r = res.json().results;
    expect(r[0]).toMatchObject({ status: 'rejected' });
    expect(['FORBIDDEN', 'NOT_FOUND']).toContain(r[0].code);
    expect(r[1]).toMatchObject({ status: 'rejected', code: 'INVALID_STATE_TRANSITION' });
    expect(r[2]).toMatchObject({ status: 'applied', workOrderStatus: 'accepted' });
    expect(r[3]).toMatchObject({ status: 'rejected', code: 'INVALID_STATE_TRANSITION' });
    expect(res.json()).toMatchObject({ applied: 1, rejected: 3 });
    expect((await coord('GET', `/fm/work-orders/${theirs.id}`)).json().status).toBe('assigned'); // untouched
    // a rejected event replays as the same rejection
    const replay = await sync(tech.token, [{ clientEventId: r[1].clientEventId, workOrderId: mine.id, type: 'transition', to: 'in_progress' }]);
    expect(replay.json().results[0]).toMatchObject({ status: 'rejected', duplicate: true, code: 'INVALID_STATE_TRANSITION' });
    // another user's event id
    const stolen = await sync(other.token, [{ clientEventId: reusedId, workOrderId: theirs.id, type: 'transition', to: 'accepted' }]);
    expect(stolen.json().results[0]).toMatchObject({ status: 'rejected', code: 'IDEMPOTENCY_KEY_REUSED', workOrderId: theirs.id });
    expect((await coord('GET', `/fm/work-orders/${theirs.id}`)).json().status).toBe('assigned');
  });

  it('only executors sync; the batch is validated; tenants are isolated', async () => {
    const tech = await technician();
    const wo = await assignedWorkOrder(tech.technicianId);
    for (const role of ['fm_coordinator', 'fm_manager', 'fm_client', 'owner']) {
      expect((await h.call('POST', '/fm/me/sync', { role, body: { events: [{ clientEventId: ev(), workOrderId: wo.id, type: 'check_in' }] } })).statusCode, role).toBe(403);
    }
    const id = ev();
    expect((await sync(tech.token, [{ clientEventId: id, workOrderId: wo.id, type: 'check_in' }, { clientEventId: id, workOrderId: wo.id, type: 'check_in' }])).statusCode).toBe(422);
    expect((await sync(tech.token, [{ clientEventId: ev(), workOrderId: wo.id, type: 'teleport' }])).statusCode).toBe(422);
    expect((await sync(tech.token, [])).statusCode).toBe(422);
    // tenant B's technician syncing tenant A's work order: rejected, and nothing of A changes
    const techB = await technician(1);
    const crossed = await sync(techB.token, [{ clientEventId: ev(), workOrderId: wo.id, type: 'transition', to: 'accepted' }]);
    expect(crossed.json().results[0]).toMatchObject({ status: 'rejected' });
    expect((await coord('GET', `/fm/work-orders/${wo.id}`)).json().status).toBe('assigned');
    const applied = (await sync(tech.token, [{ clientEventId: ev(), workOrderId: wo.id, type: 'transition', to: 'accepted' }])).json().results[0];
    expect((await q('SELECT count(*)::int AS n FROM fm.sync_events WHERE client_event_id = $1', [applied.clientEventId], h.tenants[1]!)).rows[0].n).toBe(0);
    expect((await q('SELECT count(*)::int AS n FROM fm.sync_events WHERE client_event_id = $1', [applied.clientEventId])).rows[0].n).toBe(1);
  });
});

describe('FM customer portal (M10)', () => {
  it('a client raises a request, sees only its client’s requests, and follows a timeline without who or where', async () => {
    const client = await h.identity([{ role: 'fm_client', scopeType: 'client', scopeId: clientA }]);
    const contact = (await h.call('POST', '/contacts', { role: 'tenant_admin', body: { kind: 'person', firstName: 'Cleo', lastName: 'Client' } })).json().id;
    await q('UPDATE platform.contacts SET user_id = $1 WHERE id = $2', [client.userId, contact]);
    const as = (method: Method, url: string, body?: unknown) => h.call(method, url, { token: client.token, body });
    const raised = await as('POST', '/fm/portal/requests', { propertyId: propA, category: 'cleaning', description: 'Spill in lobby', accessConsent: { granted: true, window: 'after 9am' } });
    expect(raised.statusCode, raised.body).toBe(201);
    expect(raised.json()).toMatchObject({ propertyName: 'A Tower', status: 'submitted', requestedByMe: true, workOrder: null, timeline: [{ step: 'Submitted' }] });
    const rid = raised.json().id;
    expect((await q('SELECT source, requester_contact_id FROM common.service_requests WHERE id = $1', [rid])).rows[0]).toEqual({ source: 'portal', requester_contact_id: contact });
    // another client's property: refused; another client's request: not listed, 404
    const refused = await as('POST', '/fm/portal/requests', { propertyId: propB, category: 'cleaning', description: 'x' });
    expect(refused.statusCode).toBe(422); // the existing request rule: a property out of reach is 'not found'
    expect(refused.json().errors[0]).toMatchObject({ path: '/propertyId', code: 'NOT_FOUND' });
    const other = (await coord('POST', '/fm/service-requests', { propertyId: propB, category: 'cleaning', description: 'B spill' })).json();
    const otherId = other.id ?? other.request?.id;
    const listed = (await as('GET', '/fm/portal/requests')).json().data.map((x: { id: string }) => x.id);
    expect(listed).toContain(rid);
    expect(listed).not.toContain(otherId);
    expect((await as('GET', `/fm/portal/requests/${otherId}`)).statusCode).toBe(404);

    // staff triage it into a work order, assign and work it: the client sees the steps
    expect((await coord('POST', `/fm/service-requests/${rid}/triage`, { priority: 'P3', category: 'cleaning', convert: true })).statusCode).toBe(200);
    const woId = (await q('SELECT work_order_id FROM common.service_requests WHERE id = $1', [rid])).rows[0].work_order_id;
    const tech = await technician();
    expect((await coord('POST', `/fm/work-orders/${woId}/assign`, { technicianId: tech.technicianId, scheduledStart: '2026-12-02T09:00:00+11:00' })).statusCode).toBe(200);
    const done = await sync(tech.token, [
      { clientEventId: ev(), workOrderId: woId, type: 'transition', to: 'accepted' },
      { clientEventId: ev(), workOrderId: woId, type: 'check_in', geo: { lat: -33.8, lng: 151.1 } },
      { clientEventId: ev(), workOrderId: woId, type: 'transition', to: 'in_progress' },
      { clientEventId: ev(), workOrderId: woId, type: 'time_entry', minutes: 20 },
      { clientEventId: ev(), workOrderId: woId, type: 'transition', to: 'completed' },
    ]);
    expect(done.json().applied).toBe(5);
    const detail = await as('GET', `/fm/portal/requests/${rid}`);
    expect(detail.statusCode, detail.body).toBe(200);
    expect(detail.json()).toMatchObject({ status: 'converted', workOrder: { id: woId, status: 'completed', scheduledStart: '2026-12-01T22:00:00.000Z' }, completion: { photos: 0, minutesOnSite: 20 } });
    expect(detail.json().timeline.map((s: { step: string }) => s.step)).toEqual(['Submitted', 'Scheduled', 'Accepted by the technician', 'Technician on site', 'Work started', 'Work completed']);
    expect(detail.body).not.toContain(tech.userId); // never who
    expect(detail.body).not.toContain('151.1'); // never where
  });

  it('owners see only the requests they raised; roles without fm.request.create are refused; tenants are isolated', async () => {
    const owner = await h.identity([{ role: 'owner' }]);
    const contact = (await h.call('POST', '/contacts', { role: 'tenant_admin', body: { kind: 'person', firstName: 'Olive', lastName: 'Owner' } })).json().id;
    await q('UPDATE platform.contacts SET user_id = $1 WHERE id = $2', [owner.userId, contact]);
    const staffRaised = (await coord('POST', '/fm/service-requests', { propertyId: propA, category: 'cleaning', description: 'staff one' })).json();
    const staffId = staffRaised.id ?? staffRaised.request?.id;
    const mine = await h.call('POST', '/fm/portal/requests', { token: owner.token, body: { propertyId: propA, category: 'cleaning', description: 'my bin' } });
    expect(mine.statusCode, mine.body).toBe(201);
    const listed = (await h.call('GET', '/fm/portal/requests', { token: owner.token })).json().data.map((x: { id: string }) => x.id);
    expect(listed).toEqual([mine.json().id]);
    expect(listed).not.toContain(staffId);
    expect((await h.call('GET', `/fm/portal/requests/${staffId}`, { token: owner.token })).statusCode).toBe(404);
    for (const role of ['contractor', 'auditor', 'strata_accountant']) expect((await h.call('GET', '/fm/portal/requests', { role })).statusCode, role).toBe(403);
    // tenant B never sees tenant A's requests
    expect((await coord('GET', `/fm/portal/requests/${mine.json().id}`, undefined, 1)).statusCode).toBe(404);
    expect((await coord('GET', '/fm/portal/requests', undefined, 1)).body).not.toContain(mine.json().id);
    expect((await coord('GET', '/fm/portal/requests')).json().data.map((x: { id: string }) => x.id)).toContain(mine.json().id); // staff reach
  });
});
