/**
 * PERF-03 (VX-023): Levy run for a 1,000-lot scheme completes in < 30 seconds.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let schemeId: string;

beforeAll(async () => {
  h = await startHarness({ tenants: 1 });
  const t0 = h.tenants[0]!;

  const schRes = await h.call('POST', '/strata/schemes', {
    role: 'strata_manager',
    body: { name: 'Mega Tower 1000', registrationNo: 'SP-1000', jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' },
  });
  expect(schRes.statusCode).toBe(201);
  schemeId = schRes.json().id;

  // Bulk insert 1,000 lots directly for speed in setup
  await asTenant(
    h.db,
    t0,
    `INSERT INTO strata.lots (id, tenant_id, scheme_id, lot_number, unit_label, entitlement, crn)
     SELECT gen_random_uuid(), $1, $2, g::text, ('Unit ' || g), 10, ('1000' || lpad(g::text, 4, '0') || '0')
     FROM generate_series(1, 1000) AS g`,
    [t0, schemeId],
  );

  const budgetRes = await h.call('POST', `/strata/schemes/${schemeId}/budgets`, {
    role: 'strata_manager',
    body: { fiscalYear: 2027, lines: [{ fund: 'admin', accountCode: '5100', amountCents: 1_000_000 }] },
  });
  expect(budgetRes.statusCode).toBe(201);
  const budgetId = budgetRes.json().id;
  expect((await h.call('POST', `/strata/budgets/${budgetId}/propose`, { role: 'strata_manager' })).statusCode).toBe(200);
  expect((await h.call('POST', `/strata/budgets/${budgetId}/approve`, { role: 'strata_manager' })).statusCode).toBe(200);
});

afterAll(async () => {
  if (h?.tenants[0]) {
    await asTenant(h.db, h.tenants[0], `UPDATE platform.tenants SET status = 'suspended' WHERE id = $1`, [h.tenants[0]]);
  }
  await h?.close();
});

describe('PERF-03: 1,000-lot levy run', () => {
  it('issues 1,000 levy charges and 1,000 notices in under 30 seconds', async () => {
    const start = Date.now();
    const res = await h.call('POST', `/strata/schemes/${schemeId}/levy-runs`, {
      role: 'strata_manager',
      body: { periodDueDate: '2026-07-01' },
    });
    const elapsedMs = Date.now() - start;
    expect(res.statusCode).toBe(201);
    expect(res.json().notices.length).toBe(1000);
    expect(elapsedMs).toBeLessThan(30_000);
  }, 45_000);
});
