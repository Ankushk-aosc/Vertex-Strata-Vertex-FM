/**
 * FIX-01 (AUD-01, docs/14-traceability/REAL_STATUS_2026-11-30.md), API part:
 *  - fm_client could never verify work: POST /fm/work-orders/:id/transitions was gated @Permission('fm.workorder.read'),
 *    and the guard treats a POST as a write, so the client's read-only grant was refused before the per-transition
 *    check (fm.workorder.verify: full) ran. Transitions also loaded the work order within the read reach.
 *  - AI proposal confirm created a service request with an unchecked propertyId (any property, any licence) and with
 *    values the table refuses (status 'new', source 'ai'), so it could only fail.
 *  - Tasks: every task.manage holder listed and edited every task in the tenant; assignees were not checked.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let verifyProp: string; // client_verification on
let plainProp: string; // client_verification off
let otherProp: string;

async function completedWo(propertyId: string) {
  const id = randomUUID();
  await asTenant(h.db, h.tenants[0]!, "INSERT INTO fm.work_orders (id, tenant_id, number, type, property_id, priority, category, description, status) VALUES ($1, $2, $3, 'reactive', $4, 'P3', 'general', 'fix01', 'completed')", [id, h.tenants[0], `F01-${id.slice(0, 8)}`, propertyId]);
  return id;
}
const verify = (token: string, id: string) => h.call('POST', `/fm/work-orders/${id}/transitions`, { token, body: { to: 'verified', clientEventId: randomUUID() } });

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  const mk = async (name: string, code: string, flags?: string[]) => {
    const r = await h.call('POST', '/fm/properties', { role: 'fm_manager', body: { name, code, ...(flags ? { flags } : {}) } });
    expect(r.statusCode).toBe(201);
    return r.json().id as string;
  };
  verifyProp = await mk('F01 verify', 'F01-V', ['client_verification']);
  plainProp = await mk('F01 plain', 'F01-P');
  otherProp = await mk('F01 other', 'F01-O', ['client_verification']);
});
afterAll(async () => h?.close());

describe('FIX-01: fm_client verifies completed work where the property allows it', () => {
  it('a property-scoped fm_client verifies a completed work order on its property (200, verified)', async () => {
    const client = await h.identity([{ role: 'fm_client', scopeType: 'property', scopeId: verifyProp }]);
    const wo = await completedWo(verifyProp);
    const res = await verify(client.token, wo);
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('verified');
  });

  it('it cannot verify on another property (404), nor where client verification is off (403)', async () => {
    const client = await h.identity([{ role: 'fm_client', scopeType: 'property', scopeId: verifyProp }]);
    expect((await verify(client.token, await completedWo(otherProp))).statusCode).toBe(404);
    const plainClient = await h.identity([{ role: 'fm_client', scopeType: 'property', scopeId: plainProp }]);
    const r = await verify(plainClient.token, await completedWo(plainProp));
    expect(r.statusCode).toBe(403);
  });

  it('read-only roles still cannot move work orders (403), and a property-scoped coordinator only in its reach (404)', async () => {
    const auditor = await h.identity([{ role: 'auditor' }]);
    expect((await verify(auditor.token, await completedWo(verifyProp))).statusCode).toBe(403);
    const coord = await h.identity([{ role: 'fm_coordinator', scopeType: 'property', scopeId: plainProp }]);
    expect((await verify(coord.token, await completedWo(otherProp))).statusCode).toBe(404);
    expect((await verify(coord.token, await completedWo(plainProp))).statusCode).toBe(200);
  });
});

describe('FIX-01: AI proposal confirm uses the real service-request path', () => {
  async function confirm(token: string, args: Record<string, unknown>, product: 'strata' | 'fm' = 'fm', tenant = 0) {
    const convo = await h.call('POST', '/ai/conversations', { token, tenant, body: { product } });
    expect(convo.statusCode).toBe(201);
    const prop = await h.call('POST', `/ai/conversations/${convo.json().id}/proposals`, { token, tenant, body: { action: 'create_service_request', args } });
    expect(prop.statusCode).toBe(201);
    return h.call('POST', `/ai/proposals/${prop.json().id}/confirm`, { token, tenant });
  }
  const requestsOn = async (propertyId: string) => (await asTenant(h.db, h.tenants[0]!, 'SELECT number, status, source FROM common.service_requests WHERE property_id = $1', [propertyId])).rows;

  it('within reach it creates a numbered, submitted staff request', async () => {
    const coord = await h.identity([{ role: 'fm_coordinator', scopeType: 'property', scopeId: plainProp }]);
    const res = await confirm(coord.token, { propertyId: plainProp, title: 'Leak in lobby', description: 'Water near the lift' });
    expect(res.statusCode).toBeLessThan(300);
    const rows = await requestsOn(plainProp);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'submitted', source: 'staff' });
    expect(rows[0].number).toMatch(/^SR-/);
  });

  it('outside the caller\'s reach it is refused and nothing is created', async () => {
    const coord = await h.identity([{ role: 'fm_coordinator', scopeType: 'property', scopeId: plainProp }]);
    const before = (await requestsOn(otherProp)).length;
    const res = await confirm(coord.token, { propertyId: otherProp, title: 'Not mine' });
    // Same answer as the staff request path for a property outside reach (WorkOrdersService.property).
    expect(res.statusCode).toBe(422);
    expect(res.json().errors).toEqual([expect.objectContaining({ path: '/propertyId', code: 'NOT_FOUND' })]);
    expect((await requestsOn(otherProp)).length).toBe(before);
  });

  it('a malformed property id is a 422, not a 500', async () => {
    const coord = await h.identity([{ role: 'fm_coordinator' }]);
    const res = await confirm(coord.token, { propertyId: 'not-a-uuid', title: 'x' });
    expect(res.statusCode).toBe(422);
  });

  it('in a tenant without FM it is refused with PRODUCT_NOT_LICENSED', async () => {
    await h.db.query("UPDATE platform.tenants SET products = ARRAY['strata'] WHERE id = $1", [h.tenants[1]]);
    const mgr = await h.identity([{ role: 'strata_manager' }], 1);
    const res = await confirm(mgr.token, { propertyId: randomUUID(), title: 'x' }, 'strata', 1);
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('PRODUCT_NOT_LICENSED');
  });
});

describe('FIX-01: tasks are limited to the caller\'s reach', () => {
  it('a scheme-scoped manager lists and edits only tasks assigned to them; a tenant-wide manager sees all', async () => {
    const admin = await h.identity([{ role: 'tenant_admin' }]);
    const scoped = await h.identity([{ role: 'strata_manager', scopeType: 'scheme', scopeId: randomUUID() }]);
    const other = await h.call('POST', '/tasks', { token: admin.token, body: { title: 'Admin task' } });
    expect(other.statusCode).toBe(201);
    const mine = await h.call('POST', '/tasks', { token: admin.token, body: { title: 'For scoped', assigneeUserId: scoped.userId } });
    expect(mine.statusCode).toBe(201);

    const list = await h.call('GET', '/tasks', { token: scoped.token });
    expect(list.statusCode).toBe(200);
    expect(list.json().data.map((t: { id: string }) => t.id)).toEqual([mine.json().id]);
    expect((await h.call('PATCH', `/tasks/${other.json().id}`, { token: scoped.token, body: { status: 'done' } })).statusCode).toBe(404);
    expect((await h.call('PATCH', `/tasks/${mine.json().id}`, { token: scoped.token, body: { status: 'done' } })).statusCode).toBe(200);

    const all = await h.call('GET', '/tasks', { token: admin.token });
    expect(all.json().data.map((t: { id: string }) => t.id)).toEqual(expect.arrayContaining([other.json().id, mine.json().id]));
  });

  it('a task cannot be assigned to someone outside the organisation (422)', async () => {
    const admin = await h.identity([{ role: 'tenant_admin' }]);
    const outsider = await h.identity([{ role: 'tenant_admin' }], 1);
    const res = await h.call('POST', '/tasks', { token: admin.token, body: { title: 'x', assigneeUserId: outsider.userId } });
    expect(res.statusCode).toBe(422);
  });
});

describe('FIX-01: budget editors can read the scheme chart of accounts', () => {
  const scheme = (name: string, registrationNo: string) => ({ name, registrationNo, jurisdiction: 'AU-QLD', address: { line1: '1 Test St', suburb: 'Brisbane', state: 'QLD', postcode: '4000', country: 'AU' }, levyFrequency: 'quarterly', firstDueDate: '2026-07-01' });
  it('a scheme-scoped strata_manager reads its scheme chart (200) but not another scheme or tenant (404), and still cannot add accounts (403)', async () => {
    const a = await h.call('POST', '/strata/schemes', { role: 'strata_manager', body: scheme('F01 Chart A', 'CTS 81001') });
    const b = await h.call('POST', '/strata/schemes', { role: 'strata_manager', body: scheme('F01 Chart B', 'CTS 81002') });
    const other = await h.call('POST', '/strata/schemes', { role: 'strata_manager', tenant: 1, body: scheme('F01 Chart T2', 'CTS 81003') });
    expect([a.statusCode, b.statusCode]).toEqual([201, 201]);
    const mgr = await h.identity([{ role: 'strata_manager', scopeType: 'scheme', scopeId: a.json().id }]);
    const chart = await h.call('GET', `/strata/schemes/${a.json().id}/gl-accounts`, { token: mgr.token });
    expect(chart.statusCode).toBe(200);
    expect(chart.json().data.map((x: { code: string }) => x.code)).toEqual(expect.arrayContaining(['1000', '4000', '5200']));
    expect((await h.call('GET', `/strata/schemes/${b.json().id}/gl-accounts`, { token: mgr.token })).statusCode).toBe(404);
    if (other.statusCode === 201) expect((await h.call('GET', `/strata/schemes/${other.json().id}/gl-accounts`, { token: mgr.token })).statusCode).toBe(404);
    expect((await h.call('POST', `/strata/schemes/${a.json().id}/gl-accounts`, { token: mgr.token, body: { code: '5990', name: 'Sundry', type: 'expense' } })).statusCode).toBe(403);
  });

  it('a tenant-wide strata_manager reads any scheme chart; an owner of scheme A gets 404 for scheme B', async () => {
    const a = await h.call('POST', '/strata/schemes', { role: 'strata_manager', body: scheme('F01 Chart C', 'CTS 81004') });
    const b = await h.call('POST', '/strata/schemes', { role: 'strata_manager', body: scheme('F01 Chart D', 'CTS 81005') });
    expect((await h.call('GET', `/strata/schemes/${b.json().id}/gl-accounts`, { role: 'strata_manager' })).statusCode).toBe(200);
    const owner = await h.identity([{ role: 'owner', scopeType: 'scheme', scopeId: a.json().id }]);
    expect((await h.call('GET', `/strata/schemes/${b.json().id}/gl-accounts`, { token: owner.token })).statusCode).toBe(404);
  });
});
