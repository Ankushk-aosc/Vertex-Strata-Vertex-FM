/**
 * VX-012 acceptance: nightly invariants job INV-01..05 (docs/06-database/DATA_GOVERNANCE.md).
 * Verifies all 5 invariants pass on clean seeded/transactional data and detect violations when injected.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { InvariantsJob } from '../../src/events/invariants.job';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let t0: string;
let schemeId: string;
let lotId: string;
let supplierId: string;
let propertyId: string;
let invariants: InvariantsJob;

beforeAll(async () => {
  h = await startHarness({ tenants: 1 });
  t0 = h.tenants[0]!;
  invariants = h.app.get(InvariantsJob);

  // 1. Strata scheme, lot, approved budget, levy run (INV-01, INV-02, INV-03)
  const schRes = await h.call('POST', '/strata/schemes', {
    role: 'strata_manager',
    body: {
      name: 'Invariants Tower',
      // Must contain a digit (payment reference); 6 random hex characters are all letters about 0.3 % of the time.
      registrationNo: `INV-1${randomUUID().slice(0, 6)}`,
      jurisdiction: 'AU-QLD',
      address: {},
      levyFrequency: 'quarterly',
      firstDueDate: '2026-07-01',
    },
  });
  expect(schRes.statusCode).toBe(201);
  schemeId = schRes.json().id;

  const lotRes = await h.call('POST', `/strata/schemes/${schemeId}/lots`, { role: 'strata_manager', body: { lotNumber: '1', entitlement: 100 } });
  expect(lotRes.statusCode).toBe(201);
  lotId = lotRes.json().id;

  const budgetRes = await h.call('POST', `/strata/schemes/${schemeId}/budgets`, {
    role: 'strata_manager',
    body: { fiscalYear: 2027, lines: [{ fund: 'admin', accountCode: '5100', amountCents: 400_000 }] },
  });
  expect(budgetRes.statusCode).toBe(201);
  const budgetId = budgetRes.json().id;
  expect((await h.call('POST', `/strata/budgets/${budgetId}/propose`, { role: 'strata_manager' })).statusCode).toBe(200);
  expect((await h.call('POST', `/strata/budgets/${budgetId}/approve`, { role: 'strata_manager' })).statusCode).toBe(200);
  expect((await h.call('POST', `/strata/schemes/${schemeId}/levy-runs`, { role: 'strata_manager', body: { periodDueDate: '2026-07-01' } })).statusCode).toBe(201);

  // 2. FM property & valid closed work order with completed_at (INV-04)
  const propRes = await h.call('POST', '/fm/properties', { role: 'fm_manager', body: { name: 'INV Site', address: {} } });
  expect(propRes.statusCode).toBe(201);
  propertyId = propRes.json().id;
  await asTenant(
    h.db,
    t0,
    `INSERT INTO fm.work_orders (id, tenant_id, property_id, number, type, priority, category, description, status, completed_at)
     VALUES (gen_random_uuid(), $1, $2, 'WO-INV-OK', 'reactive', 'P3', 'general', 'Check door', 'closed', now())`,
    [t0, propertyId],
  );

  // 3. Supplier with compliance status (INV-05)
  const supRes = await h.call('POST', '/suppliers', { role: 'fm_manager', body: { name: 'INV Trade Co', trades: ['plumbing'] } });
  expect(supRes.statusCode).toBe(201);
  supplierId = supRes.json().id;
});

afterAll(async () => h?.close());

describe('INV-01..05 nightly invariants job (VX-012)', () => {
  it('passes all 5 invariants on clean transactional data', async () => {
    const report = await invariants.runForTenant(t0);
    expect(report.checks).toEqual([
      { id: 'INV-01', ok: true, violations: 0 },
      { id: 'INV-02', ok: true, violations: 0 },
      { id: 'INV-03', ok: true, violations: 0 },
      { id: 'INV-04', ok: true, violations: 0 },
      { id: 'INV-05', ok: true, violations: 0 },
    ]);
    expect(report.ok).toBe(true);
  });

  it('detects violations in INV-01, INV-04, and INV-05 when data is corrupted', async () => {
    // Inject INV-01 drift: charge outstanding without matching ledger posting
    await asTenant(
      h.db,
      t0,
      `INSERT INTO strata.charges (id, tenant_id, scheme_id, lot_id, type, description, amount_cents, outstanding_cents, due_date, status)
       VALUES (gen_random_uuid(), $1, $2, $3, 'sundry', 'Unposted charge', 5000, 5000, '2026-07-01', 'issued')`,
      [t0, schemeId, lotId],
    );
    // Inject INV-04 violation: closed WO without completed_at
    await asTenant(
      h.db,
      t0,
      `INSERT INTO fm.work_orders (id, tenant_id, property_id, number, type, priority, category, description, status, completed_at)
       VALUES (gen_random_uuid(), $1, $2, 'WO-BAD-01', 'reactive', 'P3', 'general', 'Bad WO', 'closed', NULL)`,
      [t0, propertyId],
    );
    // Inject INV-05 violation: stale compliance_status
    await asTenant(h.db, t0, `UPDATE common.suppliers SET compliance_status = 'compliant' WHERE id = $1`, [supplierId]);

    const report = await invariants.runForTenant(t0);
    expect(report.ok).toBe(false);
    const byId = Object.fromEntries(report.checks.map((c) => [c.id, c]));
    expect(byId['INV-01']?.ok).toBe(false);
    expect(byId['INV-01']?.violations).toBe(1);
    expect(byId['INV-02']?.ok).toBe(true);
    expect(byId['INV-03']?.ok).toBe(true);
    expect(byId['INV-04']?.ok).toBe(false);
    expect(byId['INV-04']?.violations).toBe(1);
    expect(byId['INV-05']?.ok).toBe(false);
    expect(byId['INV-05']?.violations).toBe(1);
  });
});
