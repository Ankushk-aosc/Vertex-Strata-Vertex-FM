/**
 * FIX-07 (AUD-01 F-D10): a technician's client-supplied occurredAt (transitions, check-in, offline sync) had no bounds.
 * It becomes completed_at, responded_at and the pause/resume times and decides whether the SLA was met, so a late job
 * could be recorded as on time, and a resume before its pause gave a negative pause. Now it may be at most 5 minutes in
 * the future (clock skew) and never earlier than the work order's creation or its last recorded event; offline events
 * replay in order, so genuine offline times still fit.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let property: string;
let tara: { userId: string; token: string; technicianId: string };
const coord = (method: 'POST', url: string, body?: unknown) => h.call(method, url, { role: 'fm_coordinator', body });
const as = (url: string, body: unknown) => h.call('POST', url, { token: tara.token, body });
const minutes = (n: number) => new Date(Date.now() + n * 60_000).toISOString();

async function assignedWorkOrder() {
  const wo = await coord('POST', '/fm/work-orders', { propertyId: property, priority: 'P3', category: 'plumbing', description: 'Leak' });
  expect(wo.statusCode).toBe(201);
  expect((await coord('POST', `/fm/work-orders/${wo.json().id}/assign`, { technicianId: tara.technicianId })).statusCode).toBe(200);
  return wo.json().id as string;
}

beforeAll(async () => {
  h = await startHarness({ tenants: 1 });
  property = (await h.call('POST', '/fm/properties', { role: 'fm_manager', body: { name: 'F07 House', code: 'F07' } })).json().id;
  const id = await h.identity([{ role: 'technician' }]);
  const technicianId = randomUUID();
  await asTenant(h.db, h.tenants[0]!, "INSERT INTO fm.technicians (id, tenant_id, user_id, trades, hourly_rate_cents) VALUES ($1, $2, $3, ARRAY['plumbing'], 9000)", [technicianId, h.tenants[0], id.userId]);
  tara = { ...id, technicianId };
});
afterAll(async () => h?.close());

describe('FIX-07: occurredAt is bounded', () => {
  it('a time more than 5 minutes in the future is refused (422 /occurredAt)', async () => {
    const id = await assignedWorkOrder();
    const res = await as(`/fm/work-orders/${id}/transitions`, { to: 'accepted', clientEventId: randomUUID(), occurredAt: minutes(60) });
    expect(res.statusCode).toBe(422);
    expect(res.json().errors).toEqual([expect.objectContaining({ path: '/occurredAt' })]);
  });

  it('a time before the work order was created is refused (422)', async () => {
    const id = await assignedWorkOrder();
    const res = await as(`/fm/work-orders/${id}/transitions`, { to: 'accepted', clientEventId: randomUUID(), occurredAt: minutes(-24 * 60) });
    expect(res.statusCode).toBe(422);
  });

  it('a time before the last recorded event is refused, for check-in too (422)', async () => {
    const id = await assignedWorkOrder();
    expect((await as(`/fm/work-orders/${id}/transitions`, { to: 'accepted', clientEventId: randomUUID() })).statusCode).toBe(200);
    const backdated = await as(`/fm/work-orders/${id}/check-in`, { clientEventId: randomUUID(), occurredAt: minutes(-30) });
    expect(backdated.statusCode).toBe(422);
  });

  it('a time just after the last event (within clock skew) is accepted and recorded as given', async () => {
    const id = await assignedWorkOrder();
    expect((await as(`/fm/work-orders/${id}/transitions`, { to: 'accepted', clientEventId: randomUUID() })).statusCode).toBe(200);
    const at = minutes(0.05);
    const ok = await as(`/fm/work-orders/${id}/check-in`, { clientEventId: randomUUID(), occurredAt: at });
    expect(ok.statusCode, ok.body).toBe(200);
    const [row] = (await asTenant(h.db, h.tenants[0]!, "SELECT occurred_at FROM fm.work_order_events WHERE work_order_id = $1 AND type = 'check_in'", [id])).rows;
    expect(new Date(row.occurred_at).toISOString()).toBe(new Date(at).toISOString());
  });
});
