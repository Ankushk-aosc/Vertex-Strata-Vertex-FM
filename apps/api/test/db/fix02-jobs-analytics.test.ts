/**
 * FIX-02 (AUD-01, docs/14-traceability/REAL_STATUS_2026-11-30.md):
 *  - Supplier compliance never expired by itself: SuppliersService.expireAndRecompute existed but no job ran it, so
 *    stored compliance_status and Ops Centre compliance alerts went stale (SM-20, BR-SUP-01). Now a daily scheduled job.
 *  - FM analytics (KPI_CATALOG): KPI-FM-05 PPM compliance counted every materialised occurrence, including ones not
 *    due yet, and ignored the period; KPI-FM-02 SLA completion counted a completed work order with no completion
 *    target as met.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { COMPLIANCE_EXPIRY_JOB, ComplianceExpiryJob } from '../../src/common/suppliers/suppliers.service';
import { SCHEDULED_JOBS } from '../../src/scheduled-jobs';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let propertyId: string;
let today: string;

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

async function insertWo(status: string, extra: { completedAt?: string; dueAt?: string; scheduleId?: string } = {}) {
  const id = randomUUID();
  await asTenant(
    h.db,
    h.tenants[0]!,
    `INSERT INTO fm.work_orders (id, tenant_id, number, type, property_id, priority, category, description, status, completed_at, complete_due_at, maintenance_schedule_id)
     VALUES ($1, $2, $3, $4, $5, 'P3', 'general', 'fix02', $6, $7, $8, $9)`,
    [id, h.tenants[0], `F02-${id.slice(0, 8)}`, extra.scheduleId ? 'planned' : 'reactive', propertyId, status, extra.completedAt ?? null, extra.dueAt ?? null, extra.scheduleId ?? null],
  );
  return id;
}

async function schedule(dueDate: string, woStatus?: string) {
  const planId = randomUUID();
  await asTenant(h.db, h.tenants[0]!, `INSERT INTO fm.maintenance_plans (id, tenant_id, name, target_type, target_id, property_id, rrule) VALUES ($1, $2, $3, 'location', $4, $5, 'FREQ=DAILY')`, [planId, h.tenants[0], `F02 plan ${randomUUID().slice(0, 6)}`, randomUUID(), propertyId]);
  const schedId = randomUUID();
  await asTenant(h.db, h.tenants[0]!, `INSERT INTO fm.maintenance_schedules (id, tenant_id, plan_id, due_date, status) VALUES ($1, $2, $3, $4, 'generated')`, [schedId, h.tenants[0], planId, dueDate]);
  if (woStatus) {
    const woId = await insertWo(woStatus, { scheduleId: schedId, ...(woStatus === 'completed' ? { completedAt: new Date().toISOString() } : {}) });
    await asTenant(h.db, h.tenants[0]!, 'UPDATE fm.maintenance_schedules SET work_order_id = $1 WHERE id = $2', [woId, schedId]);
  }
}

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  const p = await h.call('POST', '/fm/properties', { role: 'fm_manager', body: { name: 'F02 Tower', code: 'F02-1' } });
  expect(p.statusCode).toBe(201);
  propertyId = p.json().id;
  today = (await h.call('GET', `/fm/ops-centre?propertyId=${propertyId}`, { role: 'fm_manager' })).json().asAt;
  const due = new Date('2026-11-20T12:00:00Z');
  await insertWo('completed', { dueAt: due.toISOString(), completedAt: new Date(due.getTime() - 30 * 60_000).toISOString() }); // met
  await insertWo('completed', { dueAt: due.toISOString(), completedAt: new Date(due.getTime() + 30 * 60_000).toISOString() }); // missed
  await insertWo('completed', { completedAt: new Date().toISOString() }); // no completion target
  await schedule(today, 'completed');
  await schedule(today, 'in_progress');
  await schedule(addDays(today, 10)); // not due yet
  await schedule(addDays(today, 40)); // not due yet
});
afterAll(async () => h?.close());

describe('FIX-02: FM analytics follow KPI_CATALOG', () => {
  it('KPI-FM-02: a completed work order with no completion target is not counted (1 met of 2 with a target = 50 %)', async () => {
    const k = (await h.call('GET', `/fm/analytics?propertyId=${propertyId}`, { role: 'fm_manager' })).json().kpis;
    expect(k.slaCompletionPct).toBe(50);
  });

  it('KPI-FM-05: only occurrences due by the end of the period count (default today): 1 done of 2 due = 50 %', async () => {
    const k = (await h.call('GET', `/fm/analytics?propertyId=${propertyId}`, { role: 'fm_manager' })).json().kpis;
    expect(k.ppmCompliancePct).toBe(50);
  });

  it('KPI-FM-05 honours from/to: a window holding only an open future occurrence is 0 %', async () => {
    const from = addDays(today, 5);
    const to = addDays(today, 20);
    const k = (await h.call('GET', `/fm/analytics?propertyId=${propertyId}&from=${from}&to=${to}`, { role: 'fm_manager' })).json().kpis;
    expect(k.ppmCompliancePct).toBe(0);
  });
});

describe('FIX-02: supplier compliance expires on schedule', () => {
  it('the daily job is scheduled', () => {
    const job = SCHEDULED_JOBS.find((j) => j.name === COMPLIANCE_EXPIRY_JOB);
    expect(job).toBeDefined();
    expect(job!.schedule).toMatchObject({ dailyAt: expect.any(String) });
  });

  it('running it expires a lapsed verified record and recomputes the supplier in every tenant, without touching others\' data', async () => {
    const sup = (method: 'GET' | 'POST', url: string, body?: unknown, tenant = 0) => h.call(method, url, { role: 'fm_manager', body, tenant });
    const mk = async (tenant: number) => {
      const s = (await sup('POST', '/suppliers', { name: `F02 Sparks ${tenant}`, trades: ['electrical'] }, tenant)).json();
      for (const r of [
        { typeCode: 'PUBLIC_LIABILITY', expiryDate: '2027-12-31', coverCents: 2_000_000_000 },
        { typeCode: 'WORKERS_COMP', expiryDate: '2027-12-31' },
        { typeCode: 'TRADE_LICENCE', expiryDate: '2028-06-30' },
        { typeCode: 'SWMS' },
      ]) {
        const rec = await sup('POST', `/suppliers/${s.id}/compliance-records`, { ...r, number: 'X1' }, tenant);
        expect(rec.statusCode).toBe(201);
        expect((await sup('POST', `/compliance-records/${rec.json().id}/verify`, undefined, tenant)).statusCode).toBe(200);
      }
      return s.id as string;
    };
    const a = await mk(0);
    const b = await mk(1);
    expect((await sup('GET', `/suppliers/${a}`)).json().complianceStatus).toBe('compliant');
    // Tenant A's public liability lapses; tenant B's stays valid.
    await asTenant(h.db, h.tenants[0]!, "UPDATE common.compliance_records r SET expiry_date = '2026-01-01' FROM common.compliance_types t WHERE t.id = r.type_id AND t.code = 'PUBLIC_LIABILITY' AND r.supplier_id = $1", [a]);
    const result = await h.app.get(ComplianceExpiryJob).run();
    expect(result.expired).toBeGreaterThanOrEqual(1);
    expect((await sup('GET', `/suppliers/${a}`)).json().complianceStatus).toBe('non_compliant');
    expect((await sup('GET', `/suppliers/${b}`, undefined, 1)).json().complianceStatus).toBe('compliant');
  });
});
