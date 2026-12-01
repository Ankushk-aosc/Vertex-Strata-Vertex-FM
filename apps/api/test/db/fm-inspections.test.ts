/**
 * FX-07 FM inspections (FR-FM-14, FT-FM-16): a template, an inspection work order, results recorded by the assignee,
 * a failed item turned into one follow-up reactive work order (never twice), RBAC and tenant isolation.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let propId: string;
let tech: { userId: string; token: string };
let technicianId: string;
const fm = (method: 'GET' | 'POST', url: string, body?: unknown, tenant = 0) => h.call(method, url, { role: 'fm_manager', body, tenant });
const q = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => (await asTenant(h.db, h.tenants[0]!, text, params)).rows as T[];

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  const p = await fm('POST', '/fm/properties', { name: 'FX07 Tower', code: 'FX07-1' });
  expect(p.statusCode, p.body).toBe(201);
  propId = p.json().id;
  tech = await h.identity([{ role: 'technician' }]);
  technicianId = randomUUID();
  await q("INSERT INTO fm.technicians (id, tenant_id, user_id, trades, hourly_rate_cents) VALUES ($1, $2, $3, ARRAY['fire'], 9000)", [technicianId, h.tenants[0], tech.userId]);
});
afterAll(async () => h?.close());

describe('FX-07: inspections', () => {
  it('records results, fails on a failed item and raises exactly one follow-up work order (FT-FM-16)', async () => {
    const tpl = await fm('POST', '/fm/inspection-templates', { name: 'Fire safety monthly', items: [{ label: 'Extinguishers tagged', critical: true }, { label: 'Exit signs lit' }] });
    expect(tpl.statusCode, tpl.body).toBe(201);
    const [extinguishers, exitSigns] = tpl.json().items as Array<{ id: string }>;
    expect((await fm('GET', '/fm/inspection-templates')).json().data.some((t: { id: string }) => t.id === tpl.json().id)).toBe(true);

    const created = await fm('POST', '/fm/inspections', { propertyId: propId, templateId: tpl.json().id });
    expect(created.statusCode, created.body).toBe(201);
    const ins = created.json();
    expect(ins.workOrder.type).toBe('inspection');
    expect(ins.outcome).toBeNull();
    expect(ins.items).toHaveLength(2);

    // Only the assignee records results, and only while the work is in progress.
    const asTech = (url: string, body: unknown) => h.call('POST', url, { token: tech.token, body });
    const answerFail = { results: [{ itemId: extinguishers!.id, outcome: 'fail', note: 'Two expired tags on level 3' }] };
    expect((await asTech(`/fm/inspections/${ins.id}/results`, answerFail)).statusCode).toBe(404); // not assigned yet: outside the technician's reach
    expect((await fm('POST', `/fm/work-orders/${ins.workOrder.id}/assign`, { technicianId })).statusCode).toBe(200);
    expect((await asTech(`/fm/work-orders/${ins.workOrder.id}/transitions`, { to: 'accepted', clientEventId: randomUUID() })).statusCode).toBe(200);
    expect((await asTech(`/fm/inspections/${ins.id}/results`, answerFail)).statusCode).toBe(409); // accepted, not in progress
    expect((await asTech(`/fm/work-orders/${ins.workOrder.id}/check-in`, { clientEventId: randomUUID() })).statusCode).toBe(200);
    expect((await asTech(`/fm/work-orders/${ins.workOrder.id}/transitions`, { to: 'in_progress', clientEventId: randomUUID() })).statusCode).toBe(200);

    const unknownItem = await asTech(`/fm/inspections/${ins.id}/results`, { results: [{ itemId: randomUUID(), outcome: 'pass' }] });
    expect(unknownItem.statusCode).toBe(422);
    const r1 = await asTech(`/fm/inspections/${ins.id}/results`, answerFail);
    expect(r1.statusCode, r1.body).toBe(200);
    expect(r1.json().outcome).toBe('fail');
    const r2 = await asTech(`/fm/inspections/${ins.id}/results`, { results: [{ itemId: exitSigns!.id, outcome: 'pass' }] });
    expect(r2.json().outcome).toBe('fail');
    expect(r2.json().items.map((i: { outcome: string }) => i.outcome)).toEqual(['fail', 'pass']);

    // The manager raises the follow-up; a retry creates nothing new.
    expect((await h.call('POST', `/fm/inspections/${ins.id}/follow-ups`, { token: tech.token, body: {} })).statusCode).toBe(403);
    const notFailed = await fm('POST', `/fm/inspections/${ins.id}/follow-ups`, { itemIds: [exitSigns!.id] });
    expect(notFailed.statusCode).toBe(422);
    const f1 = await fm('POST', `/fm/inspections/${ins.id}/follow-ups`, {});
    expect(f1.statusCode, f1.body).toBe(200);
    expect(f1.json().created).toHaveLength(1);
    const followId = f1.json().created[0] as string;
    const follow = (await fm('GET', `/fm/work-orders/${followId}`)).json();
    expect(follow).toMatchObject({ type: 'reactive', propertyId: propId });
    expect(follow.description).toContain('Extinguishers tagged');
    expect(f1.json().inspection.items[0].followUpWorkOrderId).toBe(followId);
    const f2 = await fm('POST', `/fm/inspections/${ins.id}/follow-ups`, {});
    expect(f2.json().created).toEqual([]);

    const failing = (await fm('GET', '/fm/inspections?outcome=fail')).json().data as Array<{ id: string }>;
    expect(failing.some((x) => x.id === ins.id)).toBe(true);
    expect(((await fm('GET', '/fm/inspections?outcome=pass')).json().data as Array<{ id: string }>).some((x) => x.id === ins.id)).toBe(false);
  });

  it('passes when every item is answered and none failed', async () => {
    const tpl = (await fm('POST', '/fm/inspection-templates', { name: 'Roof walk', items: [{ label: 'Gutters clear' }] })).json();
    const ins = (await fm('POST', '/fm/inspections', { propertyId: propId, templateId: tpl.id })).json();
    expect((await fm('POST', `/fm/work-orders/${ins.workOrder.id}/assign`, { technicianId })).statusCode).toBe(200);
    const asTech = (url: string, body: unknown) => h.call('POST', url, { token: tech.token, body });
    await asTech(`/fm/work-orders/${ins.workOrder.id}/transitions`, { to: 'accepted', clientEventId: randomUUID() });
    await asTech(`/fm/work-orders/${ins.workOrder.id}/check-in`, { clientEventId: randomUUID() });
    await asTech(`/fm/work-orders/${ins.workOrder.id}/transitions`, { to: 'in_progress', clientEventId: randomUUID() });
    const r = await asTech(`/fm/inspections/${ins.id}/results`, { results: [{ itemId: tpl.items[0].id, outcome: 'pass' }] });
    expect(r.json().outcome).toBe('pass');
  });

  it('enforces RBAC and tenant isolation', async () => {
    const tpl = (await fm('POST', '/fm/inspection-templates', { name: 'Lift check', items: [{ label: 'Doors' }] })).json();
    const ins = (await fm('POST', '/fm/inspections', { propertyId: propId, templateId: tpl.id })).json();
    // Roles without the permission
    expect((await h.call('POST', '/fm/inspection-templates', { role: 'technician', body: { name: 'x', items: [{ label: 'y' }] } })).statusCode).toBe(403);
    expect((await h.call('POST', '/fm/inspections', { role: 'technician', body: { propertyId: propId, templateId: tpl.id } })).statusCode).toBe(403);
    expect((await h.call('GET', '/fm/inspections', { role: 'owner' })).statusCode).toBe(403);
    // Tenant B cannot see or use tenant A's inspection, template or property
    expect((await fm('GET', `/fm/inspections/${ins.id}`, undefined, 1)).statusCode).toBe(404);
    expect((await fm('GET', '/fm/inspections', undefined, 1)).json().data.some((x: { id: string }) => x.id === ins.id)).toBe(false);
    expect((await fm('GET', '/fm/inspection-templates', undefined, 1)).json().data.some((t: { id: string }) => t.id === tpl.id)).toBe(false);
    const cross = await fm('POST', '/fm/inspections', { propertyId: propId, templateId: tpl.id }, 1);
    expect([404, 422]).toContain(cross.statusCode);
    expect((await fm('POST', `/fm/inspections/${ins.id}/follow-ups`, {}, 1)).statusCode).toBe(404);
  });
});
