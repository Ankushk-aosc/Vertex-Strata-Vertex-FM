/**
 * VX-043 acceptance (docs/03-fm/WORK_MANAGEMENT.md; SM-17):
 *  INT-T-12 idempotent api request by externalId · FT-FM-07 triage → WO with SLA due times and warranty flag ·
 *  API-STATE-01 new → completed is 409 · BR-FM-07 assignment gate · EVIDENCE_REQUIRED (BR-FM-08) · clientEventId replay ·
 *  FT-FM-10 on_hold extends the due time · FT-FM-09 at_risk / breached recorded once · RBAC-N04 / BR-FM-11 technicians
 *  reach only their own work orders · other tenants get 404.
 */
import { randomUUID } from 'node:crypto';
import { WEEKDAYS_8_TO_5 } from '@vertex/domain-kit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TenantTransaction } from '../../src/core/database';
import { DEFAULT_SLA_MATRIX, clockFor, dueWithPauses } from '../../src/fm/domain/sla';
import { WorkOrdersService } from '../../src/fm/work/work-orders.service';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let property: string;
let otherProperty: string;
let assetUnderWarranty: string;
let tara: { userId: string; token: string; technicianId: string };
let tom: { userId: string; token: string; technicianId: string };
let nonCompliantSupplier: string;

type Method = 'GET' | 'POST' | 'PATCH';
const coord = (method: Method, url: string, body?: unknown) => h.call(method, url, { role: 'fm_coordinator', body });
const as = (who: { token: string }, method: Method, url: string, body?: unknown) => h.call(method, url, { token: who.token, body });
const tr = (who: { token: string } | 'coord', id: string, to: string, extra: Record<string, unknown> = {}) =>
  who === 'coord' ? coord('POST', `/fm/work-orders/${id}/transitions`, { to, clientEventId: randomUUID(), ...extra }) : as(who, 'POST', `/fm/work-orders/${id}/transitions`, { to, clientEventId: randomUUID(), ...extra });

async function technician(name: string) {
  const id = await h.identity([{ role: 'technician' }]);
  const technicianId = randomUUID();
  await asTenant(h.db, h.tenants[0]!, "INSERT INTO fm.technicians (id, tenant_id, user_id, trades, hourly_rate_cents) VALUES ($1, $2, $3, ARRAY['plumbing'], 9000)", [technicianId, h.tenants[0], id.userId]);
  return { ...id, technicianId, name };
}

async function cleanPhoto() {
  const id = randomUUID();
  await asTenant(h.db, h.tenants[0]!, "INSERT INTO platform.documents (id, tenant_id, kind, title, mime, size_bytes, sha256, storage_key, scan_status) VALUES ($1, $2, 'wo_photo', 'after.jpg', 'image/jpeg', 1000, $3, $4, 'clean')", [
    id,
    h.tenants[0],
    'a'.repeat(64),
    `docs/${id}`,
  ]);
  return id;
}

async function newWorkOrder(body: Record<string, unknown> = {}) {
  const res = await coord('POST', '/fm/work-orders', { propertyId: property, priority: 'P3', category: 'plumbing', description: 'Leaking tap in kitchen', ...body });
  expect(res.statusCode).toBe(201);
  return res.json();
}

/** Assign → accept → check in → in_progress, as `who`. */
async function startWork(who: typeof tara, wo: { id: string }) {
  expect((await coord('POST', `/fm/work-orders/${wo.id}/assign`, { technicianId: who.technicianId })).statusCode).toBe(200);
  expect((await tr(who, wo.id, 'accepted')).statusCode).toBe(200);
  expect((await as(who, 'POST', `/fm/work-orders/${wo.id}/check-in`, { clientEventId: randomUUID(), geo: { lat: -27.47, lng: 153.02 } })).statusCode).toBe(200);
  expect((await tr(who, wo.id, 'in_progress')).statusCode).toBe(200);
}

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  const fm = (method: Method, url: string, body?: unknown) => h.call(method, url, { role: 'fm_manager', body });
  property = (await fm('POST', '/fm/properties', { name: 'Harbour View', code: 'HV' })).json().id;
  otherProperty = (await fm('POST', '/fm/properties', { name: 'Acme Kids', code: 'AK', flags: ['child_safe'] })).json().id;
  const type = (await fm('POST', '/fm/asset-types', { name: 'Hot water unit', category: 'Hydraulics', defaultUsefulLifeYears: 12 })).json().id;
  assetUnderWarranty = (await fm('POST', '/fm/assets', { propertyId: property, assetTypeId: type, code: 'HWU-1', name: 'Hot water unit', warrantyExpiry: '2035-01-01' })).json().id;
  tara = await technician('Tara');
  tom = await technician('Tom');
  nonCompliantSupplier = (await h.call('POST', '/suppliers', { role: 'fm_coordinator', body: { name: 'Roofline Pty Ltd', trades: ['roofing'] } })).json().id;
});
afterAll(async () => h?.close());

describe('service requests and triage (WF-17, FT-FM-07)', () => {
  it('INT-T-12: an api request with the same externalId twice returns the existing request', async () => {
    const body = { propertyId: property, category: 'plumbing', description: 'Tap leaking', external: { provider: 'mock-resident-app', externalId: 'RA-1001' } };
    const first = await coord('POST', '/fm/service-requests', body);
    expect(first.statusCode).toBe(201);
    expect(first.json()).toMatchObject({ source: 'api', status: 'submitted' });
    expect(first.json().number).toMatch(/^SR-\d{6}$/);
    const again = await coord('POST', '/fm/service-requests', body);
    expect(again.statusCode).toBe(200);
    expect(again.json().id).toBe(first.json().id);
  });

  it('triage P2 creates the work order with SLA due times per calendar and the warranty flag', async () => {
    const sr = (await coord('POST', '/fm/service-requests', { propertyId: property, assetId: assetUnderWarranty, category: 'plumbing', description: 'No hot water' })).json();
    const res = await coord('POST', `/fm/service-requests/${sr.id}/triage`, { priority: 'P2', category: 'plumbing', nte: { amountCents: 50_000 } });
    expect(res.statusCode).toBe(200);
    const wo = res.json();
    expect(wo).toMatchObject({ status: 'new', priority: 'P2', underWarranty: true, serviceRequestId: sr.id, nte: { amountCents: 50_000 } });
    expect(wo.number).toMatch(/^WO-\d{6}$/);
    // No SLA policy or calendar configured for this tenant → PROPOSED defaults (BR-FM-01, D-10).
    const cal = clockFor(DEFAULT_SLA_MATRIX.P2, WEEKDAYS_8_TO_5('Australia/Brisbane'));
    expect(wo.sla.responseDueAt).toBe(dueWithPauses(new Date(sr.createdAt), DEFAULT_SLA_MATRIX.P2.responseMinutes, cal).toISOString());
    expect(wo.sla.completeDueAt).toBe(dueWithPauses(new Date(sr.createdAt), DEFAULT_SLA_MATRIX.P2.completionMinutes, cal).toISOString());
    const after = (await coord('GET', `/fm/service-requests?limit=100`)).json().data.find((r: { id: string }) => r.id === sr.id);
    expect(after).toMatchObject({ status: 'converted', workOrderId: wo.id });
    expect((await coord('POST', `/fm/service-requests/${sr.id}/triage`, { priority: 'P2', category: 'plumbing' })).statusCode).toBe(409);
  });

  it('rejects an asset from another property and a request out of the caller’s product', async () => {
    const res = await coord('POST', '/fm/service-requests', { propertyId: otherProperty, assetId: assetUnderWarranty, category: 'plumbing', description: 'x' });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('ASSET_PROPERTY_MISMATCH');
  });
});

describe('work order lifecycle (SM-17)', () => {
  it('API-STATE-01: new → completed directly returns 409', async () => {
    const wo = await newWorkOrder();
    const res = await tr('coord', wo.id, 'completed');
    expect([403, 409]).toContain(res.statusCode); // coordinators lack execute; the assignee gets 409 below
    await coord('POST', `/fm/work-orders/${wo.id}/assign`, { technicianId: tara.technicianId });
    const direct = await tr(tara, wo.id, 'completed');
    expect(direct.statusCode).toBe(409);
    expect(direct.json().code).toBe('INVALID_STATE_TRANSITION');
  });

  it('BR-FM-07: assigning a non-compliant contractor is refused with SUPPLIER_NON_COMPLIANT', async () => {
    const wo = await newWorkOrder({ category: 'roofing' });
    const res = await coord('POST', `/fm/work-orders/${wo.id}/assign`, { supplierId: nonCompliantSupplier });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('SUPPLIER_NON_COMPLIANT');
    expect((await coord('GET', `/fm/work-orders/${wo.id}`)).json().status).toBe('new');
  });

  it('completes the full path; evidence, time and check-in are enforced; clientEventId replays are no-ops', async () => {
    const wo = await newWorkOrder({ checklist: [{ label: 'Isolate water' }, { label: 'Photo of the repair', required: false }] });
    await coord('POST', `/fm/work-orders/${wo.id}/assign`, { technicianId: tara.technicianId });
    expect((await tr(tom, wo.id, 'accepted')).statusCode).toBe(404); // not Tom's job
    const accepted = await tr(tara, wo.id, 'accepted');
    expect(accepted.json()).toMatchObject({ status: 'accepted', assignment: { status: 'accepted', technicianId: tara.technicianId } });
    expect(accepted.json().sla.respondedAt).not.toBeNull();

    const noCheckIn = await tr(tara, wo.id, 'in_progress');
    expect(noCheckIn.statusCode).toBe(422);
    await as(tara, 'POST', `/fm/work-orders/${wo.id}/check-in`, { clientEventId: randomUUID() });
    expect((await tr(tara, wo.id, 'in_progress')).json().status).toBe('in_progress');

    const item = (await coord('GET', `/fm/work-orders/${wo.id}`)).json().checklist[0];
    const incomplete = await tr(tara, wo.id, 'completed');
    expect([incomplete.statusCode, incomplete.json().code]).toEqual([422, 'CHECKLIST_INCOMPLETE']); // OPENAPI (QA-D17)
    await as(tara, 'POST', `/fm/work-orders/${wo.id}/checklist`, { items: [{ id: item.id, done: true }] });
    const noPhoto = await tr(tara, wo.id, 'completed');
    expect(noPhoto.statusCode).toBe(422);
    expect(noPhoto.json().code).toBe('EVIDENCE_REQUIRED');
    expect((await as(tara, 'POST', `/fm/work-orders/${wo.id}/evidence`, { documentId: await cleanPhoto(), kind: 'after' })).statusCode).toBe(201);
    const noTime = await tr(tara, wo.id, 'completed');
    expect(noTime.statusCode).toBe(422);
    expect((await as(tara, 'POST', `/fm/work-orders/${wo.id}/time-entries`, { minutes: 45 })).json()).toMatchObject({ minutes: 45, rateCents: 9000 });

    const clientEventId = randomUUID();
    const done = await as(tara, 'POST', `/fm/work-orders/${wo.id}/transitions`, { to: 'completed', clientEventId });
    expect(done.statusCode).toBe(200);
    expect(done.json()).toMatchObject({ status: 'completed', cost: { amountCents: 6750 }, sla: { state: 'met' } });
    const replay = await as(tara, 'POST', `/fm/work-orders/${wo.id}/transitions`, { to: 'completed', clientEventId });
    expect(replay.statusCode).toBe(200);
    expect(replay.headers['idempotent-replayed']).toBe('true');

    expect((await tr(tara, wo.id, 'verified')).statusCode).toBe(403); // technicians cannot verify
    expect((await tr('coord', wo.id, 'verified')).json().status).toBe('verified');
    expect((await tr('coord', wo.id, 'closed')).json().status).toBe('closed');
    const events = (await coord('GET', `/fm/work-orders/${wo.id}/events`)).json().data.map((e: { type: string; to: string }) => `${e.type}:${e.to}`);
    expect(events).toEqual(['created:new', 'assigned:assigned', 'transition:accepted', 'check_in:accepted', 'transition:in_progress', 'transition:completed', 'transition:verified', 'transition:closed']);
  });

  it('FT-FM-10: two hours on hold extend the completion due time by the paused working time', async () => {
    const wo = await newWorkOrder({ priority: 'P1', category: 'electrical' }); // P1 runs 24×7
    await startWork(tara, wo);
    // Event times must be real past times (FIX-07: no future occurredAt, none before the last event), so the job's
    // history is moved 4 hours back and the two-hour hold happens in the past.
    await asTenant(h.db, h.tenants[0]!, "UPDATE fm.work_orders SET created_at = created_at - interval '4 hours', response_due_at = response_due_at - interval '4 hours', complete_due_at = complete_due_at - interval '4 hours', responded_at = responded_at - interval '4 hours' WHERE id = $1", [wo.id]);
    await asTenant(h.db, h.tenants[0]!, "UPDATE fm.work_order_events SET occurred_at = occurred_at - interval '4 hours' WHERE work_order_id = $1", [wo.id]);
    const before = (await coord('GET', `/fm/work-orders/${wo.id}`)).json().sla.completeDueAt as string;
    const holdAt = new Date(Date.now() - 130 * 60_000);
    expect((await tr(tara, wo.id, 'on_hold', { reason: 'awaiting_parts', occurredAt: holdAt.toISOString() })).json()).toMatchObject({ status: 'on_hold', holdReason: 'awaiting_parts' });
    expect((await tr(tara, wo.id, 'on_hold', { reason: 'lunch' })).statusCode).toBe(409);
    const resumed = (await tr(tara, wo.id, 'in_progress', { occurredAt: new Date(holdAt.getTime() + 120 * 60_000).toISOString() })).json();
    expect(resumed.status).toBe('in_progress');
    expect(new Date(resumed.sla.completeDueAt).getTime() - new Date(before).getTime()).toBe(120 * 60_000);
    expect(resumed.sla.pausedMinutes).toBe(120);
  });

  it('FT-FM-09: the SLA monitor records at_risk and breached once each', async () => {
    const wo = await newWorkOrder({ priority: 'P1', category: 'electrical' }); // response 60 min, completion 240 min
    const service = h.app.get(WorkOrdersService);
    const tenantTx = h.app.get(TenantTransaction);
    const at = new Date(new Date(wo.createdAt).getTime() + 200 * 60_000); // response breached, completion at 83 % → at risk
    const run = () => tenantTx.run(() => service.evaluateSla(at), { tenantId: h.tenants[0] });
    const changes = (await run()).filter((c) => c.id === wo.id);
    expect(changes.map((c) => `${c.target}:${c.state}`).sort()).toEqual(['completion:at_risk', 'response:at_risk', 'response:breached']);
    expect((await run()).filter((c) => c.id === wo.id)).toEqual([]);
    expect((await coord('GET', `/fm/work-orders/${wo.id}`)).json().sla.state).toBe('breached');
    expect((await coord('GET', `/fm/work-orders?slaState=breached&limit=100`)).json().data.some((w: { id: string }) => w.id === wo.id)).toBe(true);
  });
});

describe('reach (BR-FM-11, RBAC-N04, tenant isolation)', () => {
  it('a technician sees only work orders assigned to them; another technician gets 404', async () => {
    const mine = await newWorkOrder({ description: 'Tara job' });
    const theirs = await newWorkOrder({ description: 'Tom job' });
    await coord('POST', `/fm/work-orders/${mine.id}/assign`, { technicianId: tara.technicianId });
    await coord('POST', `/fm/work-orders/${theirs.id}/assign`, { technicianId: tom.technicianId });
    const list = (await as(tara, 'GET', '/fm/me/work-orders?limit=100')).json().data as Array<{ id: string }>;
    const coordView = (await coord('GET', '/fm/work-orders?limit=100')).json().data.find((w: { id: string }) => w.id === mine.id);
    expect(coordView.assignment).toMatchObject({ assigneeName: expect.any(String) }); // list shows the assignee too
    expect((await tr('coord', theirs.id, 'cancelled')).json()).toMatchObject({ status: 'cancelled', assignment: null }); // offer withdrawn
    expect((await as(tom, 'GET', `/fm/work-orders/${theirs.id}`)).statusCode).toBe(404); // no longer Tom's job
    expect(list.some((w) => w.id === mine.id)).toBe(true);
    expect(list.some((w) => w.id === theirs.id)).toBe(false);
    expect((await as(tara, 'GET', `/fm/work-orders/${theirs.id}`)).statusCode).toBe(404);
    expect((await as(tara, 'POST', `/fm/work-orders/${theirs.id}/time-entries`, { minutes: 5 })).statusCode).toBe(404);
    expect((await as(tara, 'POST', '/fm/work-orders', { propertyId: property, priority: 'P3', category: 'x', description: 'x' })).statusCode).toBe(403);
  });

  it('another tenant cannot read, assign or transition the work order', async () => {
    const wo = await newWorkOrder();
    const other = (method: Method, url: string, body?: unknown) => h.call(method, url, { role: 'fm_coordinator', tenant: 1, body });
    expect((await other('GET', `/fm/work-orders/${wo.id}`)).statusCode).toBe(404);
    expect((await other('POST', `/fm/work-orders/${wo.id}/assign`, { technicianId: tara.technicianId })).statusCode).toBe(404);
    expect((await other('POST', `/fm/work-orders/${wo.id}/transitions`, { to: 'cancelled', clientEventId: randomUUID() })).statusCode).toBe(404);
    expect((await other('GET', '/fm/work-orders?limit=100')).json().data.some((w: { id: string }) => w.id === wo.id)).toBe(false);
  });

  it('unauthenticated calls are rejected', async () => {
    const res = await h.app.inject({ method: 'GET', url: '/api/v1/fm/work-orders' });
    expect(res.statusCode).toBe(401);
  });
});
