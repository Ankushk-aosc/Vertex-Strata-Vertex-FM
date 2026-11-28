/**
 * BACKEND_AUDIT M9 (FM technicians for in-house dispatch; FR-FM-11, API_CATALOG /fm/technicians) against real Postgres:
 *  - a technician profile only for a technician-role member of the tenant, one per user; candidates list who has none;
 *  - the list (trade / region / active filters) with workload and availability from the business calendar;
 *  - dispatch: a work order is assigned to a listed technician through the existing assign route and lands in that
 *    technician's own job list; a deactivated technician cannot be assigned;
 *  - RBAC on the endpoint (coordinators and managers only), region scope, validation;
 *  - tenant isolation: A → A allowed, A → B and B → A 404, and forced RLS at the database.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let t0: string;
let regionA: string;
let regionB: string;
let property: string;
let calendar: string;
type Method = 'GET' | 'POST' | 'PATCH';
const coord = (method: Method, url: string, body?: unknown, tenant = 0) => h.call(method, url, { role: 'fm_coordinator', body, tenant });
const q = (text: string, params: unknown[] = [], tenant = t0) => asTenant(h.db, tenant, text, params);
// A weekday in Sydney, well in the future: 09:00–17:00 working (calendar below), 8 h.
const DAY = '2027-03-02';

async function technicianUser(tenant = 0) {
  return h.identity([{ role: 'technician' }], tenant);
}

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  t0 = h.tenants[0]!;
  regionA = (await h.call('POST', '/fm/regions', { role: 'tenant_admin', body: { name: `North ${randomUUID().slice(0, 4)}` } })).json().id;
  regionB = (await h.call('POST', '/fm/regions', { role: 'tenant_admin', body: { name: `South ${randomUUID().slice(0, 4)}` } })).json().id;
  const client = (await h.call('POST', '/fm/clients', { role: 'tenant_admin', body: { name: 'Acme' } })).json().id;
  property = (await h.call('POST', '/fm/properties', { role: 'tenant_admin', body: { name: 'Tower', regionId: regionA, clientId: client } })).json().id;
  calendar = randomUUID();
  await q("INSERT INTO fm.business_calendars (id, tenant_id, name, timezone, weekly_hours) VALUES ($1, $2, 'Weekdays 9-5', 'Australia/Sydney', $3)", [calendar, t0, JSON.stringify({ 1: [['09:00', '17:00']], 2: [['09:00', '17:00']], 3: [['09:00', '17:00']], 4: [['09:00', '17:00']], 5: [['09:00', '17:00']] })]);
});
afterAll(async () => h?.close());

describe('FM technicians (M9)', () => {
  it('creates a profile only for a technician-role member, once; lists candidates', async () => {
    const tech = await technicianUser();
    expect((await coord('GET', '/fm/technician-candidates')).json().data.map((c: { userId: string }) => c.userId)).toContain(tech.userId);
    const created = await coord('POST', '/fm/technicians', { userId: tech.userId, trades: ['plumbing', 'hvac'], hourlyRateCents: 9_500, regionId: regionA, calendarId: calendar });
    expect(created.statusCode, created.body).toBe(201);
    expect(created.json()).toMatchObject({ userId: tech.userId, trades: ['plumbing', 'hvac'], hourlyRateCents: 9_500, regionId: regionA, calendarId: calendar, calendarName: 'Weekdays 9-5', active: true, workload: { openAssignments: 0, inProgress: 0 } });
    expect(created.json().name).toBeTruthy();
    expect((await coord('GET', '/fm/technician-candidates')).json().data.map((c: { userId: string }) => c.userId)).not.toContain(tech.userId);
    // once per user
    const again = await coord('POST', '/fm/technicians', { userId: tech.userId, trades: ['plumbing'], hourlyRateCents: 1 });
    expect(again.statusCode).toBe(409);
    expect(again.json().code).toBe('TECHNICIAN_EXISTS');
    // not a technician, or not a member of this tenant
    const client = await h.identity([{ role: 'fm_client' }]);
    expect((await coord('POST', '/fm/technicians', { userId: client.userId, trades: ['plumbing'], hourlyRateCents: 1 })).json().errors[0].code).toBe('NOT_A_TECHNICIAN');
    const other = await technicianUser(1);
    expect((await coord('POST', '/fm/technicians', { userId: other.userId, trades: ['plumbing'], hourlyRateCents: 1 })).json().errors[0].code).toBe('NOT_A_TECHNICIAN');
    // references and validation
    const t2 = await technicianUser();
    expect((await coord('POST', '/fm/technicians', { userId: t2.userId, trades: ['plumbing'], hourlyRateCents: 1, calendarId: randomUUID() })).json().errors[0].code).toBe('UNKNOWN_CALENDAR');
    expect((await coord('POST', '/fm/technicians', { userId: t2.userId, trades: [], hourlyRateCents: 1 })).statusCode).toBe(422);
    expect((await coord('POST', '/fm/technicians', { userId: t2.userId, trades: ['x'], hourlyRateCents: -1 })).statusCode).toBe(422);
  });

  it('shows workload and availability; dispatch assigns a listed technician, who sees the job', async () => {
    const tech = await technicianUser();
    const id = (await coord('POST', '/fm/technicians', { userId: tech.userId, trades: ['electrical'], hourlyRateCents: 8_000, regionId: regionA, calendarId: calendar })).json().id;
    const free = (await coord('GET', `/fm/technicians?trade=electrical&date=${DAY}`)).json();
    expect(free.date).toBe(DAY);
    expect(free.data.find((t: { id: string }) => t.id === id)).toMatchObject({ availability: { date: DAY, workingMinutes: 480, bookedMinutes: 0, available: true } });
    expect((await coord('GET', '/fm/technicians?trade=carpentry')).json().data.map((t: { id: string }) => t.id)).not.toContain(id);

    const wo = (await coord('POST', '/fm/work-orders', { propertyId: property, priority: 'P3', category: 'electrical', description: 'Lights out', nte: { amountCents: 10_000 } })).json().id;
    // 10:00–13:00 Sydney (AEDT, UTC+11) on DAY
    const assigned = await coord('POST', `/fm/work-orders/${wo}/assign`, { technicianId: id, scheduledStart: `${DAY}T10:00:00+11:00`, scheduledEnd: `${DAY}T13:00:00+11:00` });
    expect(assigned.statusCode, assigned.body).toBe(200);
    expect(assigned.json()).toMatchObject({ status: 'assigned', assignment: { technicianId: id } });
    const busy = (await coord('GET', `/fm/technicians/${id}?date=${DAY}`)).json();
    expect(busy).toMatchObject({ workload: { openAssignments: 1, inProgress: 0 }, availability: { workingMinutes: 480, bookedMinutes: 180, available: true } });
    // the technician sees it in their own job list
    const mine = (await h.call('GET', '/fm/me/work-orders', { token: tech.token })).json().data.map((w: { id: string }) => w.id);
    expect(mine).toContain(wo);
    // a weekend has no working time
    expect((await coord('GET', `/fm/technicians/${id}?date=2027-03-06`)).json().availability).toMatchObject({ workingMinutes: 0, available: false });

    // deactivated: out of the active list and cannot be assigned
    expect((await coord('PATCH', `/fm/technicians/${id}`, { active: false })).json()).toMatchObject({ active: false });
    expect((await coord('GET', '/fm/technicians?active=true')).json().data.map((t: { id: string }) => t.id)).not.toContain(id);
    const wo2 = (await coord('POST', '/fm/work-orders', { propertyId: property, priority: 'P3', category: 'electrical', description: 'Switch', nte: { amountCents: 10_000 } })).json().id;
    expect((await coord('POST', `/fm/work-orders/${wo2}/assign`, { technicianId: id })).statusCode).toBe(422);
    // edits
    expect((await coord('PATCH', `/fm/technicians/${id}`, { trades: ['electrical', 'data'], hourlyRateCents: 8_500, active: true })).json()).toMatchObject({ trades: ['electrical', 'data'], hourlyRateCents: 8_500, active: true });
    expect((await coord('PATCH', `/fm/technicians/${id}`, {})).statusCode).toBe(422);
    expect((await q("SELECT count(*)::int AS n FROM platform.audit_events WHERE entity_id = $1 AND action = 'fm.technician.updated'", [id])).rows[0].n).toBe(2); // deactivate, edit (the empty patch was refused)
  });
});

describe('FM technicians access (M9)', () => {
  it('coordinators and managers only; a region-scoped coordinator reaches only their regions', async () => {
    const north = (await coord('POST', '/fm/technicians', { userId: (await technicianUser()).userId, trades: ['plumbing'], hourlyRateCents: 1, regionId: regionA })).json().id;
    const south = (await coord('POST', '/fm/technicians', { userId: (await technicianUser()).userId, trades: ['plumbing'], hourlyRateCents: 1, regionId: regionB })).json().id;
    expect((await h.call('GET', '/fm/technicians', { role: 'fm_manager' })).statusCode).toBe(200);
    for (const role of ['technician', 'contractor', 'fm_client', 'strata_manager', 'owner']) {
      expect((await h.call('GET', '/fm/technicians', { role })).statusCode, role).toBe(403);
      expect((await h.call('POST', '/fm/technicians', { role, body: { userId: randomUUID(), trades: ['x'], hourlyRateCents: 1 } })).statusCode, role).toBe(403);
    }
    const scoped = await h.identity([{ role: 'fm_coordinator', scopeType: 'region', scopeId: regionA }]);
    const as = (method: Method, url: string, body?: unknown) => h.call(method, url, { token: scoped.token, body });
    const listed = (await as('GET', '/fm/technicians')).json().data.map((t: { id: string }) => t.id);
    expect(listed).toContain(north);
    expect(listed).not.toContain(south);
    expect((await as('GET', `/fm/technicians/${south}`)).statusCode).toBe(404);
    expect((await as('PATCH', `/fm/technicians/${south}`, { active: false })).statusCode).toBe(404);
    const newTech = (await technicianUser()).userId;
    expect((await as('POST', '/fm/technicians', { userId: newTech, trades: ['x'], hourlyRateCents: 1, regionId: regionB })).json().errors[0].code).toBe('UNKNOWN_REGION');
    expect((await as('POST', '/fm/technicians', { userId: newTech, trades: ['x'], hourlyRateCents: 1 })).json().errors[0].code).toBe('REGION_REQUIRED');
    expect((await as('POST', '/fm/technicians', { userId: newTech, trades: ['x'], hourlyRateCents: 1, regionId: regionA })).statusCode).toBe(201);
  });

  it('tenant isolation: A → A allowed, A → B and B → A 404, and forced RLS at the database', async () => {
    const a = (await coord('POST', '/fm/technicians', { userId: (await technicianUser()).userId, trades: ['plumbing'], hourlyRateCents: 1 })).json().id;
    const b = (await coord('POST', '/fm/technicians', { userId: (await technicianUser(1)).userId, trades: ['plumbing'], hourlyRateCents: 1 }, 1)).json().id;
    expect((await coord('GET', `/fm/technicians/${a}`)).statusCode).toBe(200);
    expect((await coord('GET', `/fm/technicians/${b}`)).statusCode).toBe(404);
    expect((await coord('GET', `/fm/technicians/${a}`, undefined, 1)).statusCode).toBe(404);
    expect((await coord('PATCH', `/fm/technicians/${a}`, { active: false }, 1)).statusCode).toBe(404);
    expect((await coord('GET', '/fm/technicians', undefined, 1)).body).not.toContain(a);
    expect((await coord('GET', '/fm/technician-candidates', undefined, 1)).body).not.toContain(a);
    expect((await q('SELECT count(*)::int AS n FROM fm.technicians WHERE id = $1', [a], h.tenants[1]!)).rows[0].n).toBe(0);
    expect((await q('SELECT count(*)::int AS n FROM fm.technicians WHERE id = $1', [a])).rows[0].n).toBe(1);
  });
});
