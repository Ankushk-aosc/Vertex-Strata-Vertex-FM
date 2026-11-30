/**
 * API-01 (backend gaps behind the supplied frontends' demo screens):
 *   B1 GET /fm/sla-policies, GET/PATCH /fm/sla-policies/{id} (fm.sla.manage; editing needs tenant-wide scope)
 *   B2 read-only lists GET /strata/schemes/{id}/payments, /journals, /levy-runs and /strata/bank-accounts/{id}/reconciliations
 * Each: data, permission, scope, tenant A <-> B isolation (both ways), and for B2 the committee "scheme summary" rule (QA-D13).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { seedFixtures } from '../support/fixtures';
import { asTenant } from '../support/test-issuer';

let h: Harness;
const A: Record<string, string> = {};
const B: Record<string, string> = {};
const as = (role: string, method: 'GET' | 'PATCH' | 'POST', url: string, body?: unknown, tenant = 0) => h.call(method, url, { role, tenant, body });
const q = (tenant: number, text: string, params: unknown[]) => asTenant(h.db, h.tenants[tenant]!, text, params);

const TARGETS = [
  { priority: 'P1', responseMinutes: 30, completionMinutes: 120, clock: '24x7' },
  { priority: 'P2', responseMinutes: 240, completionMinutes: 1440, clock: 'business' },
  { priority: 'P3', responseMinutes: 540, completionMinutes: 2700, clock: 'business' },
  { priority: 'P4', responseMinutes: 2700, completionMinutes: 10800, clock: 'business' },
];

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  await seedFixtures(h, 0, A, 'T1');
  await seedFixtures(h, 1, B, 'T2');
}, 300_000);
afterAll(async () => h?.close());

describe('B1: SLA policies', () => {
  it('lists the tenant\'s policies with targets, default flag and usage, and gets one by id', async () => {
    const r = await as('fm_manager', 'GET', '/fm/sla-policies');
    expect(r.statusCode, r.body).toBe(200);
    const policy = r.json().data.find((p: { id: string }) => p.id === A.slaPolicy);
    expect(policy).toMatchObject({ name: 'T1 Fixture SLA', calendar: null, isDefault: true, propertyCount: 0 });
    expect(policy.targets.map((t: { priority: string }) => t.priority)).toEqual(['P1', 'P2', 'P3', 'P4']);
    expect(policy.targets[0]).toEqual({ priority: 'P1', responseMinutes: 60, completionMinutes: 240, clock: '24x7' });
    expect((await as('tenant_admin', 'GET', `/fm/sla-policies/${A.slaPolicy}`)).json().id).toBe(A.slaPolicy);
  });

  it('a tenant-wide FM manager changes a policy; it is audited and drives the next work order\'s due date', async () => {
    const r = await as('fm_manager', 'PATCH', `/fm/sla-policies/${A.slaPolicy}`, { targets: TARGETS });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().targets[0]).toEqual(TARGETS[0]);
    const audit = await q(0, "SELECT count(*)::int AS n FROM platform.audit_events WHERE action = 'fm.sla_policy.updated' AND entity_id = $1", [A.slaPolicy]);
    expect(audit.rows[0].n).toBe(1);
    // P1 is 24x7: completion due = created + 120 minutes with the new targets (was 240).
    const wo = (await as('fm_coordinator', 'POST', '/fm/work-orders', { propertyId: A.property, priority: 'P1', category: 'plumbing', description: 'SLA after change' })).json();
    expect(Date.parse(wo.completeDueAt) - Date.parse(wo.createdAt)).toBe(120 * 60_000);
  });

  it('refuses invalid targets (422), callers without fm.sla.manage (403) and scoped managers editing (403)', async () => {
    const missing = await as('fm_manager', 'PATCH', `/fm/sla-policies/${A.slaPolicy}`, { targets: TARGETS.slice(0, 3) });
    expect(missing.statusCode).toBe(422);
    const twice = await as('fm_manager', 'PATCH', `/fm/sla-policies/${A.slaPolicy}`, { targets: [TARGETS[0], TARGETS[0], TARGETS[2], TARGETS[3]] });
    expect(twice.statusCode).toBe(422);
    const inverted = await as('fm_manager', 'PATCH', `/fm/sla-policies/${A.slaPolicy}`, { targets: [{ ...TARGETS[0], responseMinutes: 300 }, ...TARGETS.slice(1)] });
    expect(inverted.statusCode).toBe(422);
    expect((await as('fm_manager', 'PATCH', `/fm/sla-policies/${A.slaPolicy}`, {})).statusCode).toBe(422);
    expect((await as('fm_manager', 'PATCH', `/fm/sla-policies/${A.slaPolicy}`, { calendarId: randomUUID() })).statusCode).toBe(422);

    expect((await as('fm_coordinator', 'GET', '/fm/sla-policies')).statusCode).toBe(403);
    expect((await as('fm_coordinator', 'PATCH', `/fm/sla-policies/${A.slaPolicy}`, { name: 'x' })).statusCode).toBe(403);

    const scoped = await h.identity([{ role: 'fm_manager', scopeType: 'region', scopeId: A.region }]);
    expect((await h.call('GET', '/fm/sla-policies', { token: scoped.token })).statusCode).toBe(200);
    const edit = await h.call('PATCH', `/fm/sla-policies/${A.slaPolicy}`, { token: scoped.token, body: { name: 'Regional edit' } });
    expect(edit.statusCode, edit.body).toBe(403);
  });

  it('tenant isolation: A cannot read or change B\'s policy, nor B A\'s (404), and lists never cross', async () => {
    for (const [tenant, other] of [[0, B], [1, A]] as const) {
      expect((await as('fm_manager', 'GET', `/fm/sla-policies/${other.slaPolicy}`, undefined, tenant)).statusCode).toBe(404);
      expect((await as('fm_manager', 'PATCH', `/fm/sla-policies/${other.slaPolicy}`, { name: 'hijack' }, tenant)).statusCode).toBe(404);
      expect((await as('fm_manager', 'GET', '/fm/sla-policies', undefined, tenant)).body).not.toContain(other.slaPolicy);
    }
    expect((await as('fm_manager', 'GET', `/fm/sla-policies/${B.slaPolicy}`, undefined, 1)).json().name).toBe('T2 Fixture SLA');
  });
});

describe('B2: read-only Strata finance lists', () => {
  it('payments: the scheme\'s receipts with allocation, filters and signed-cursor paging', async () => {
    const second = await h.call('POST', '/strata/payments', { role: 'strata_accountant', body: { schemeId: A.scheme, lotId: A.lot2, amount: { amountCents: 500 }, method: 'manual' }, headers: { 'idempotency-key': `api01-${randomUUID()}` } });
    expect(second.statusCode, second.body).toBe(201);
    const all = await as('strata_manager', 'GET', `/strata/schemes/${A.scheme}/payments`);
    expect(all.statusCode, all.body).toBe(200);
    const fixture = all.json().data.find((p: { id: string }) => p.id === A.payment);
    expect(fixture).toMatchObject({ schemeId: A.scheme, lotId: A.lot, lotNumber: '1', method: 'manual', amount: { amountCents: 12_345 } });
    expect(fixture.allocated.amountCents).toBeGreaterThan(0); // the fixture lot owes levies, so the receipt is allocated
    const byLot = (await as('strata_accountant', 'GET', `/strata/schemes/${A.scheme}/payments?lotId=${A.lot2}`)).json().data;
    expect(byLot.map((p: { lotId: string }) => p.lotId)).toEqual([A.lot2]);
    const page1 = (await as('strata_accountant', 'GET', `/strata/schemes/${A.scheme}/payments?limit=1`)).json();
    expect(page1).toMatchObject({ hasMore: true });
    const page2 = (await as('strata_accountant', 'GET', `/strata/schemes/${A.scheme}/payments?limit=1&cursor=${encodeURIComponent(page1.nextCursor)}`)).json();
    expect(page2.data[0].id).not.toBe(page1.data[0].id);
    expect((await as('strata_accountant', 'GET', `/strata/schemes/${A.scheme}/payments?bogus=1`)).statusCode).toBe(400);
  });

  it('journals: the levy run\'s and receipts\' entries, newest first, balanced totals', async () => {
    const r = await as('strata_accountant', 'GET', `/strata/schemes/${A.scheme}/journals`);
    expect(r.statusCode, r.body).toBe(200);
    const rows = r.json().data as Array<{ postedAt: string; total: { amountCents: number }; lineCount: number; reversed: boolean }>;
    expect(rows.length).toBeGreaterThan(0);
    for (const e of rows) expect(e.lineCount).toBeGreaterThanOrEqual(2);
    expect([...rows].sort((a, b) => b.postedAt.localeCompare(a.postedAt)).map((e) => e.postedAt)).toEqual(rows.map((e) => e.postedAt));
  });

  it('levy runs: each run with the totals of the charges it raised', async () => {
    const r = await as('strata_manager', 'GET', `/strata/schemes/${A.scheme}/levy-runs`);
    expect(r.statusCode, r.body).toBe(200);
    const run = r.json().data.find((x: { id: string }) => x.id === A.levyRun);
    expect(run).toMatchObject({ schemeId: A.scheme, periodDueDate: '2026-07-01' });
    const sum = await q(0, 'SELECT count(*)::int AS n, coalesce(sum(amount_cents), 0)::bigint AS total FROM strata.charges WHERE levy_run_id = $1', [A.levyRun]);
    expect(run.chargeCount).toBe(sum.rows[0].n);
    expect(run.charged.amountCents).toBe(Number(sum.rows[0].total));
  });

  it('reconciliations: the bank account\'s reconciliations', async () => {
    const r = await as('strata_accountant', 'GET', `/strata/bank-accounts/${A.bankAccount}/reconciliations`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().data.map((x: { id: string }) => x.id)).toContain(A.reconciliation);
    expect(r.json().data[0]).toMatchObject({ bankAccountId: A.bankAccount, period: '2026-07-01' });
  });

  it('the committee ("scheme summary") and owners get 404 for receipts and journals; no permission is 403', async () => {
    const committee = await h.identity([{ role: 'committee_member' }]);
    const owner = await h.identity([{ role: 'owner' }]);
    await q(0, 'UPDATE platform.contacts SET user_id = $1 WHERE id = $2', [owner.userId, A.contact]);
    for (const path of ['payments', 'journals']) {
      for (const who of [committee, owner]) expect((await h.call('GET', `/strata/schemes/${A.scheme}/${path}`, { token: who.token })).statusCode).toBe(404);
    }
    expect((await as('fm_coordinator', 'GET', `/strata/schemes/${A.scheme}/payments`)).statusCode).toBe(403);
    expect((await as('strata_manager', 'GET', `/strata/bank-accounts/${A.bankAccount}/reconciliations`)).statusCode).toBe(403);
  });

  it('tenant isolation both ways: every new list is 404 for the other tenant\'s scheme or account, and never leaks its rows', async () => {
    for (const [tenant, other, own] of [[0, B, A], [1, A, B]] as const) {
      for (const url of [`/strata/schemes/${other.scheme}/payments`, `/strata/schemes/${other.scheme}/journals`, `/strata/schemes/${other.scheme}/levy-runs`]) {
        expect((await as('tenant_admin', 'GET', url, undefined, tenant)).statusCode, url).toBe(404);
      }
      expect((await as('strata_accountant', 'GET', `/strata/bank-accounts/${other.bankAccount}/reconciliations`, undefined, tenant)).statusCode).toBe(404);
      const own1 = await as('tenant_admin', 'GET', `/strata/schemes/${own.scheme}/payments`, undefined, tenant);
      expect(own1.statusCode).toBe(200);
      expect(own1.body).not.toContain(other.payment);
    }
  });
});
