/**
 * BACKEND_AUDIT M5 (Strata insurance & compliance register, WF-27, FR-ST-26, BR-ST-22, FT-ST-30) against real Postgres:
 *  - policies: end after start, certificate must be a real document; status derived from the dates; the register
 *    filtered by status (expiring policies);
 *  - BR-ST-22 / FT-ST-30: a policy ending in 59 days has a renewal task at once; one ending later gets it from the daily
 *    job once inside the window (scheme override honoured), exactly once; moving the end out of the window cancels it;
 *    renewing links the new policy, marks the old one renewed and its task done; a policy renews once;
 *  - compliance items: reminder task inside the window; completion closes it and can schedule the next occurrence;
 *    completed items are read-only;
 *  - RBAC on the endpoint: manager and accountant write, the auditor only reads, committee and owners have no access;
 *    a scheme-scoped manager reaches only their scheme;
 *  - tenant isolation: A → A allowed, A → B and B → A 404; forced RLS at the database.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TenantTransaction } from '../../src/core/database';
import { InsuranceRemindersJob, InsuranceService } from '../../src/strata/insurance/insurance.service';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let t0: string;
let today: string;
type Method = 'GET' | 'POST' | 'PATCH';
const as = (role: string, method: Method, url: string, body?: unknown, tenant = 0) => h.call(method, url, { role, body, tenant });
const mgr = (method: Method, url: string, body?: unknown, tenant = 0) => as('strata_manager', method, url, body, tenant);
const q = (text: string, params: unknown[] = [], tenant = t0) => asTenant(h.db, tenant, text, params);
/** The tenant's local date `n` days from today (the service uses the tenant timezone, as arrears does). */
const day = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

async function scheme(name: string, tenant = 0) {
  const res = await mgr('POST', '/strata/schemes', { name, registrationNo: `SP-${Math.floor(10000 + Math.random() * 89999)}`, jurisdiction: 'AU-NSW', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' }, tenant);
  expect(res.statusCode, res.body).toBe(201);
  return res.json().id as string;
}
const policy = (overrides: Record<string, unknown> = {}) => ({ insurer: 'CHU', policyNo: `P-${randomUUID().slice(0, 6)}`, type: 'Building', sumInsuredCents: 1_250_000_000, premiumCents: 1_840_000, startDate: day(-300), endDate: day(200), ...overrides });
const tasksFor = async (entityId: string) => (await q('SELECT id, status, rule_key, due_at FROM platform.tasks WHERE entity_id = $1 ORDER BY created_at', [entityId])).rows;

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  t0 = h.tenants[0]!;
  const tz = (await h.db.query('SELECT timezone FROM platform.tenants WHERE id = $1', [t0])).rows[0]?.timezone ?? 'Australia/Brisbane';
  today = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
});
afterAll(async () => h?.close());

describe('Strata insurance register (M5)', () => {
  it('records policies, derives status, and creates the BR-ST-22 renewal task 60 days out (FT-ST-30)', async () => {
    const s = await scheme('Cover One');
    // validation
    const backwards = await mgr('POST', `/strata/schemes/${s}/insurance-policies`, policy({ startDate: day(10), endDate: day(10) }));
    expect(backwards.statusCode).toBe(422);
    expect(backwards.json().errors[0]).toMatchObject({ path: '/endDate', code: 'END_BEFORE_START' });
    const noDoc = await mgr('POST', `/strata/schemes/${s}/insurance-policies`, policy({ documentId: randomUUID() }));
    expect(noDoc.json().errors[0]).toMatchObject({ path: '/documentId', code: 'UNKNOWN_DOCUMENT' });
    expect((await mgr('POST', `/strata/schemes/${s}/insurance-policies`, { ...policy(), extra: 1 })).statusCode).toBe(422);

    // FT-ST-30: a policy that ends in 59 days has its renewal task straight away
    const doc = (await mgr('POST', '/documents', { title: 'Certificate of currency', kind: 'insurance', mime: 'application/pdf', sizeBytes: 10, sha256: 'b'.repeat(64), links: [{ entityType: 'scheme', entityId: s }] })).json().document;
    const soon = await mgr('POST', `/strata/schemes/${s}/insurance-policies`, policy({ endDate: day(59), documentId: doc.id }));
    expect(soon.statusCode, soon.body).toBe(201);
    expect(soon.json()).toMatchObject({ schemeId: s, schemeName: 'Cover One', status: 'expiring', daysToExpiry: 59, renewalWindowDays: 60, documentId: doc.id });
    const [task] = await tasksFor(soon.json().id);
    expect(task).toMatchObject({ status: 'open', rule_key: 'insurance.renewal', id: soon.json().renewalTaskId });
    expect(new Date(task.due_at).toISOString().slice(0, 10)).toBe(day(59));

    // a policy further out has none, until its end moves inside the window; moving it out again cancels the task
    const later = (await mgr('POST', `/strata/schemes/${s}/insurance-policies`, policy())).json();
    expect(later).toMatchObject({ status: 'active', renewalTaskId: null });
    const moved = (await mgr('PATCH', `/strata/insurance-policies/${later.id}`, { endDate: day(30) })).json();
    expect(moved).toMatchObject({ status: 'expiring' });
    expect(moved.renewalTaskId).toBeTruthy();
    const back = (await mgr('PATCH', `/strata/insurance-policies/${later.id}`, { endDate: day(200) })).json();
    expect(back).toMatchObject({ status: 'active', renewalTaskId: null });
    expect((await tasksFor(later.id)).map((t) => t.status)).toEqual(['cancelled']);

    // statuses and the register
    const pending = (await mgr('POST', `/strata/schemes/${s}/insurance-policies`, policy({ startDate: day(5), endDate: day(370) }))).json();
    const lapsed = (await mgr('POST', `/strata/schemes/${s}/insurance-policies`, policy({ startDate: day(-400), endDate: day(-1) }))).json();
    expect(pending.status).toBe('pending');
    expect(lapsed).toMatchObject({ status: 'expired', daysToExpiry: -1 });
    const expiring = (await mgr('GET', `/strata/insurance-policies?status=expiring&schemeId=${s}`)).json().data.map((p: { id: string }) => p.id);
    expect(expiring).toEqual([soon.json().id]);
    expect((await mgr('GET', `/strata/schemes/${s}/insurance-policies`)).json().data).toHaveLength(4);
    expect((await mgr('GET', '/strata/insurance-policies?status=soon')).statusCode).toBe(422);
  });

  it('renews a policy once: the new one is linked, the old one is renewed and its task done', async () => {
    const s = await scheme('Cover Two');
    const old = (await mgr('POST', `/strata/schemes/${s}/insurance-policies`, policy({ endDate: day(20) }))).json();
    const renewed = await mgr('POST', `/strata/insurance-policies/${old.id}/renew`, { policyNo: 'P-NEXT', endDate: day(385), premiumCents: 1_990_000 });
    expect(renewed.statusCode, renewed.body).toBe(201);
    expect(renewed.json().previous).toMatchObject({ id: old.id, status: 'renewed', renewedById: renewed.json().policy.id });
    expect(renewed.json().policy).toMatchObject({ renewedFromId: old.id, insurer: 'CHU', type: 'Building', startDate: day(20), endDate: day(385), premiumCents: 1_990_000, status: 'pending', renewalTaskId: null }); // starts when the old one ends
    expect((await tasksFor(old.id)).map((t) => t.status)).toEqual(['done']);
    const again = await mgr('POST', `/strata/insurance-policies/${old.id}/renew`, { policyNo: 'P-AGAIN', endDate: day(400) });
    expect(again.statusCode).toBe(409);
    expect(again.json().code).toBe('ALREADY_RENEWED');
    expect((await q("SELECT count(*)::int AS n FROM platform.audit_events WHERE entity_id = $1 AND action = 'strata.insurance.renewed'", [renewed.json().policy.id])).rows[0].n).toBe(1);
    // the renewed policy is out of the expiring report
    expect((await mgr('GET', `/strata/insurance-policies?status=expiring&schemeId=${s}`)).json().data).toEqual([]);
  });

  it('the daily job creates tasks as dates come into the window, once, honouring the scheme setting', async () => {
    const s = await scheme('Cover Three');
    const p = (await mgr('POST', `/strata/schemes/${s}/insurance-policies`, policy({ endDate: day(80) }))).json();
    const i = (await mgr('POST', `/strata/schemes/${s}/compliance-items`, { type: 'Annual fire safety statement', dueDate: day(75) })).json();
    expect(p.renewalTaskId).toBeNull();
    expect(i.reminderTaskId).toBeNull();
    // the worker's job (every active Strata tenant) once; repeat sweeps on this tenant only, to keep the test fast
    expect((await h.app.get(InsuranceRemindersJob).run(new Date())).tenants).toBeGreaterThanOrEqual(1);
    const sweep = () => h.app.get(TenantTransaction).run(() => h.app.get(InsuranceService).sweep(new Date()), { tenantId: t0 });
    expect(await tasksFor(p.id)).toEqual([]); // 80 days: outside the default 60
    // the scheme widens its windows (settings.insurance.renewalDays, settings.compliance.reminderDays)
    await q(`UPDATE strata.schemes SET settings = coalesce(settings, '{}'::jsonb) || '{"insurance":{"renewalDays":90},"compliance":{"reminderDays":90}}'::jsonb WHERE id = $1`, [s]);
    const first = await sweep();
    expect(first.renewals).toBeGreaterThanOrEqual(1);
    expect(first.reminders).toBeGreaterThanOrEqual(1);
    await sweep();
    expect((await tasksFor(p.id)).map((t) => t.rule_key)).toEqual(['insurance.renewal']);
    expect((await tasksFor(i.id)).map((t) => t.rule_key)).toEqual(['compliance.reminder']);
    expect((await mgr('GET', `/strata/insurance-policies/${p.id}`)).json()).toMatchObject({ status: 'expiring', renewalWindowDays: 90 });
    // a task staff closed is not recreated
    await q("UPDATE platform.tasks SET status = 'cancelled' WHERE entity_id = $1", [p.id]);
    await sweep();
    expect((await tasksFor(p.id)).map((t) => t.status)).toEqual(['cancelled']);
  });
});

describe('Strata compliance items (M5)', () => {
  it('reminds inside the window, completes with evidence, and schedules the next occurrence', async () => {
    const s = await scheme('Comply One');
    const soon = await mgr('POST', `/strata/schemes/${s}/compliance-items`, { type: 'Annual fire safety statement', dueDate: day(20), notes: 'AFSS to council' });
    expect(soon.statusCode, soon.body).toBe(201);
    expect(soon.json()).toMatchObject({ schemeId: s, status: 'due_soon', daysToDue: 20, notes: 'AFSS to council' });
    expect((await tasksFor(soon.json().id))[0]).toMatchObject({ status: 'open', rule_key: 'compliance.reminder', id: soon.json().reminderTaskId });
    const far = (await mgr('POST', `/strata/schemes/${s}/compliance-items`, { type: 'Lift registration', dueDate: day(200) })).json();
    expect(far).toMatchObject({ status: 'open', reminderTaskId: null });
    const overdue = (await mgr('POST', `/strata/schemes/${s}/compliance-items`, { type: 'Pool barrier certificate', dueDate: day(-3) })).json();
    expect(overdue.status).toBe('overdue');
    expect((await mgr('GET', `/strata/compliance-items?status=overdue&schemeId=${s}`)).json().data.map((x: { id: string }) => x.id)).toEqual([overdue.id]);

    const id = soon.json().id;
    expect((await mgr('POST', `/strata/compliance-items/${id}/complete`, { nextDueDate: day(10) })).json().errors[0].code).toBe('NEXT_NOT_LATER');
    const done = await mgr('POST', `/strata/compliance-items/${id}/complete`, { nextDueDate: day(385) });
    expect(done.statusCode, done.body).toBe(200);
    expect(done.json().item).toMatchObject({ id, status: 'completed' });
    expect(done.json().item.completedAt).toBeTruthy();
    expect(done.json().next).toMatchObject({ type: 'Annual fire safety statement', dueDate: day(385), status: 'open' });
    expect((await tasksFor(id)).map((t) => t.status)).toEqual(['done']);
    expect((await mgr('POST', `/strata/compliance-items/${id}/complete`, {})).statusCode).toBe(409);
    expect((await mgr('PATCH', `/strata/compliance-items/${id}`, { dueDate: day(5) })).statusCode).toBe(409);
    // an open one can be rescheduled; out of the window its reminder goes
    expect((await mgr('PATCH', `/strata/compliance-items/${far.id}`, { dueDate: day(10) })).json().reminderTaskId).toBeTruthy();
    expect((await mgr('PATCH', `/strata/compliance-items/${far.id}`, { dueDate: day(300) })).json()).toMatchObject({ status: 'open', reminderTaskId: null });
    expect((await mgr('PATCH', `/strata/compliance-items/${far.id}`, {})).statusCode).toBe(422);
  });
});

describe('Insurance & compliance access (M5)', () => {
  it('manager and accountant write; the auditor only reads; committee and owners have no access; scheme scope holds', async () => {
    const s = await scheme('Access One');
    const other = await scheme('Access Two');
    const p = (await as('strata_accountant', 'POST', `/strata/schemes/${s}/insurance-policies`, policy())).json();
    expect(p.id).toBeTruthy();
    const otherPolicy = (await mgr('POST', `/strata/schemes/${other}/insurance-policies`, policy())).json();
    expect((await as('auditor', 'GET', `/strata/insurance-policies/${p.id}`)).statusCode).toBe(200);
    expect((await as('auditor', 'POST', `/strata/schemes/${s}/insurance-policies`, policy())).statusCode).toBe(403);
    expect((await as('auditor', 'PATCH', `/strata/insurance-policies/${p.id}`, { notes: 'x' })).statusCode).toBe(403);
    expect((await as('auditor', 'POST', `/strata/schemes/${s}/compliance-items`, { type: 'x', dueDate: day(10) })).statusCode).toBe(403);
    for (const role of ['committee_member', 'owner', 'occupier', 'fm_manager', 'contractor']) {
      expect((await as(role, 'GET', `/strata/schemes/${s}/insurance-policies`)).statusCode, role).toBe(403);
      expect((await as(role, 'GET', '/strata/compliance-items')).statusCode, role).toBe(403);
    }
    const scoped = await h.identity([{ role: 'strata_manager', scopeType: 'scheme', scopeId: s }]);
    expect((await h.call('GET', `/strata/insurance-policies/${p.id}`, { token: scoped.token })).statusCode).toBe(200);
    expect((await h.call('GET', `/strata/insurance-policies/${otherPolicy.id}`, { token: scoped.token })).statusCode).toBe(404);
    expect((await h.call('POST', `/strata/schemes/${other}/insurance-policies`, { token: scoped.token, body: policy() })).statusCode).toBe(404);
    expect((await h.call('POST', `/strata/insurance-policies/${otherPolicy.id}/renew`, { token: scoped.token, body: { policyNo: 'x', endDate: day(500) } })).statusCode).toBe(404);
    const reg = (await h.call('GET', '/strata/insurance-policies', { token: scoped.token })).json().data.map((x: { schemeId: string }) => x.schemeId);
    expect(new Set(reg)).toEqual(new Set([s]));
  });

  it('tenant isolation: A → A allowed, A → B and B → A 404, and forced RLS at the database', async () => {
    const a = await scheme('Tenant A cover');
    const b = await scheme('Tenant B cover', 1);
    const pa = (await mgr('POST', `/strata/schemes/${a}/insurance-policies`, policy())).json();
    const ia = (await mgr('POST', `/strata/schemes/${a}/compliance-items`, { type: 'AFSS', dueDate: day(10) })).json();
    const pb = (await mgr('POST', `/strata/schemes/${b}/insurance-policies`, policy(), 1)).json();
    expect((await mgr('GET', `/strata/insurance-policies/${pa.id}`)).statusCode).toBe(200);
    for (const [url, tenant] of [[`/strata/insurance-policies/${pa.id}`, 1], [`/strata/compliance-items/${ia.id}`, 1], [`/strata/insurance-policies/${pb.id}`, 0], [`/strata/schemes/${b}/insurance-policies`, 0], [`/strata/schemes/${a}/compliance-items`, 1]] as const) {
      expect((await mgr('GET', url, undefined, tenant)).statusCode, url).toBe(404);
    }
    expect((await mgr('PATCH', `/strata/insurance-policies/${pa.id}`, { notes: 'x' }, 1)).statusCode).toBe(404);
    expect((await mgr('POST', `/strata/compliance-items/${ia.id}/complete`, {}, 1)).statusCode).toBe(404);
    expect((await mgr('POST', `/strata/schemes/${a}/insurance-policies`, policy(), 1)).statusCode).toBe(404);
    const regB = (await mgr('GET', '/strata/insurance-policies', undefined, 1)).body;
    expect(regB).not.toContain(pa.id);
    expect((await mgr('GET', '/strata/compliance-items', undefined, 1)).body).not.toContain(ia.id);
    // the database itself: tenant B's session cannot see tenant A's rows
    expect((await q('SELECT count(*)::int AS n FROM strata.insurance_policies WHERE id = $1', [pa.id], h.tenants[1]!)).rows[0].n).toBe(0);
    expect((await q('SELECT count(*)::int AS n FROM strata.compliance_items WHERE id = $1', [ia.id], h.tenants[1]!)).rows[0].n).toBe(0);
    expect((await q('SELECT count(*)::int AS n FROM strata.insurance_policies WHERE id = $1', [pa.id])).rows[0].n).toBe(1);
  });
});
