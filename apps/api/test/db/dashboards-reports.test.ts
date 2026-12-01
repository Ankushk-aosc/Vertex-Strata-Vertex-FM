/**
 * DB/HTTP integration tests for VX-070 (Aged Debtors & Strata dashboard KPIs),
 * VX-046 (FM Ops Centre & analytics), and VX-023 (Levy notice PDF).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let schemeId: string;
let lotId: string;
let noticeId: string;
let propertyId: string;

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  const t0 = h.tenants[0]!;

  // Seed Strata scheme, lot, budget, levy run (with notice)
  const schRes = await h.call('POST', '/strata/schemes', {
    role: 'strata_manager',
    body: { name: 'Oceanview Strata', registrationNo: 'SP-7788', jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' },
  });
  expect(schRes.statusCode).toBe(201);
  schemeId = schRes.json().id;

  const lotRes = await h.call('POST', `/strata/schemes/${schemeId}/lots`, {
    role: 'strata_manager',
    body: { lotNumber: '1', unitLabel: 'Unit 1', entitlement: 100 },
  });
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

  const runRes = await h.call('POST', `/strata/schemes/${schemeId}/levy-runs`, {
    role: 'strata_manager',
    body: { periodDueDate: '2026-07-01' },
  });
  expect(runRes.statusCode).toBe(201);
  noticeId = runRes.json().notices[0].id;

  // Insert an overdue charge (25 days past due) so Aged Debtors & KPIs have non-zero overdue amounts
  await asTenant(
    h.db,
    t0,
    `INSERT INTO strata.charges (id, tenant_id, scheme_id, lot_id, type, description, amount_cents, outstanding_cents, due_date, status)
     VALUES (gen_random_uuid(), $1, $2, $3, 'levy', 'Overdue Levy', 75000, 75000, (CURRENT_DATE - 25), 'overdue')`,
    [t0, schemeId, lotId],
  );

  // Seed FM property & work order
  const propRes = await h.call('POST', '/fm/properties', {
    role: 'fm_manager',
    body: { name: 'Oceanview Tower', address: { line1: '5 Beach Rd', suburb: 'Brisbane', state: 'QLD', postcode: '4000' } },
  });
  expect(propRes.statusCode).toBe(201);
  propertyId = propRes.json().id;

  const woRes = await h.call('POST', '/fm/work-orders', {
    role: 'fm_coordinator',
    body: { propertyId, priority: 'P2', category: 'electrical', description: 'Lobby lighting fault' },
  });
  expect(woRes.statusCode).toBe(201);
});

afterAll(async () => h?.close());

describe('VX-070 Aged Debtors & Strata Dashboard KPIs', () => {
  it('returns Aged Debtors in JSON, CSV, and PDF and enforces RBAC + tenant isolation', async () => {
    const jsonRes = await h.call('GET', `/strata/reports/aged-debtors?schemeId=${schemeId}&format=json`, { role: 'strata_manager' });
    expect(jsonRes.statusCode).toBe(200);
    expect(jsonRes.json().levyRows.length).toBeGreaterThanOrEqual(1);
    expect(jsonRes.json().grandTotal.days1to30).toBeGreaterThanOrEqual(75000);
    expect(jsonRes.json().note).toBe('This report is gross of GST');

    const csvRes = await h.call('GET', `/strata/reports/aged-debtors?schemeId=${schemeId}&format=csv`, { role: 'strata_manager' });
    expect(csvRes.statusCode).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.body).toContain('Levy,"","",1,Unit 1'); // group, building, floor, lot, unit

    const pdfRes = await h.call('GET', `/strata/reports/aged-debtors?schemeId=${schemeId}&format=pdf`, { role: 'strata_manager' });
    expect(pdfRes.statusCode).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.body.startsWith('%PDF-1.4')).toBe(true);

    // RBAC & cross-tenant 404
    expect((await h.call('GET', `/strata/reports/aged-debtors?schemeId=${schemeId}`, { role: 'owner' })).statusCode).toBe(403);
    expect((await h.call('GET', `/strata/reports/aged-debtors?schemeId=${schemeId}`, { role: 'strata_manager', tenant: 1 })).statusCode).toBe(404);
  });

  it('computes Strata dashboard KPIs and top schemes by arrears', async () => {
    const dashRes = await h.call('GET', `/strata/dashboard?schemeId=${schemeId}`, { role: 'strata_manager' });
    expect(dashRes.statusCode).toBe(200);
    expect(dashRes.json().kpis.arrearsTotalCents).toBeGreaterThanOrEqual(75000);
    expect(dashRes.json().kpis.totalLots).toBe(1);
    expect(dashRes.json().topSchemesByArrears[0].schemeId).toBe(schemeId);

    expect((await h.call('GET', `/strata/dashboard?schemeId=${schemeId}`, { role: 'strata_manager', tenant: 1 })).statusCode).toBe(404);
    expect((await h.call('GET', '/strata/dashboard', { role: 'owner' })).statusCode).toBe(403);
  });

  it('FE-06: dashboard panels come from the scheme data (owners, health, schemes, monthly series)', async () => {
    const d = (await h.call('GET', `/strata/dashboard?schemeId=${schemeId}`, { role: 'strata_manager' })).json();
    expect(d.kpis.totalSchemes).toBe(1);
    expect(d.kpis.totalOwners).toBe(0);
    const row = d.schemes.find((x: { schemeId: string }) => x.schemeId === schemeId);
    // the only lot has an overdue charge: 100 % of lots in arrears is critical
    expect(row).toMatchObject({ totalLots: 1, lotsInArrears: 1, health: 'critical' });
    expect(row.arrearsCents).toBeGreaterThanOrEqual(75000);
    expect(d.health).toEqual({ healthy: 0, attention: 0, critical: 1 });
    expect(d.monthly).toHaveLength(24);
    expect(d.monthly[23].month).toBe(d.asAt.slice(0, 7));
    expect(d.monthly.reduce((s: number, m: { chargedCents: number }) => s + m.chargedCents, 0)).toBeGreaterThanOrEqual(75000);
    // tenant B never sees tenant A's scheme in its dashboard
    const other = (await h.call('GET', '/strata/dashboard', { role: 'strata_manager', tenant: 1 })).json();
    expect(other.schemes.some((x: { schemeId: string }) => x.schemeId === schemeId)).toBe(false);
  });
});

describe('VX-046 FM Ops Centre & Analytics', () => {
  it('returns live Ops Centre aggregates and FM analytics KPIs with RBAC', async () => {
    const opsRes = await h.call('GET', `/fm/ops-centre?propertyId=${propertyId}`, { role: 'fm_manager' });
    expect(opsRes.statusCode).toBe(200);
    expect(opsRes.json().openTotal).toBeGreaterThanOrEqual(1);
    expect(opsRes.json().unassignedCount).toBeGreaterThanOrEqual(1);

    const anaRes = await h.call('GET', `/fm/analytics?propertyId=${propertyId}`, { role: 'fm_manager' });
    expect(anaRes.statusCode).toBe(200);
    expect(anaRes.json().kpis.totalWorkOrders).toBeGreaterThanOrEqual(1);
    expect(anaRes.json().costByProperty[0].propertyId).toBe(propertyId);

    // Technician cannot read FM analytics (fm.analytics.read)
    expect((await h.call('GET', '/fm/analytics', { role: 'technician' })).statusCode).toBe(403);
  });

  it('FE-06: FM dashboard figures in reach, with tenant isolation', async () => {
    const res = await h.call('GET', '/fm/dashboard', { role: 'fm_manager' });
    expect(res.statusCode).toBe(200);
    const d = res.json();
    expect(d.kpis.properties).toBeGreaterThanOrEqual(1);
    expect(d.kpis.openWorkOrders).toBeGreaterThanOrEqual(1);
    expect(d.kpis.assets).not.toBeNull();
    expect(d.monthly).toHaveLength(12);
    expect(d.monthly[11].month).toBe(d.asAt.slice(0, 7));
    expect(d.monthly[11].created).toBeGreaterThanOrEqual(1);
    expect(d.properties.find((p: { propertyId: string }) => p.propertyId === propertyId)?.openWorkOrders).toBeGreaterThanOrEqual(1);
    expect(d.recentWorkOrders.length).toBeGreaterThanOrEqual(1);
    const other = (await h.call('GET', '/fm/dashboard', { role: 'fm_manager', tenant: 1 })).json();
    expect(other.properties.some((p: { propertyId: string }) => p.propertyId === propertyId)).toBe(false);
    expect(other.recentWorkOrders.some((w: { id: string }) => d.recentWorkOrders.some((x: { id: string }) => x.id === w.id))).toBe(false);
    expect((await h.call('GET', '/fm/dashboard', { role: 'owner' })).statusCode).toBe(403);
  });
});

describe('VX-023 Levy Notice PDF', () => {
  it('renders a valid PDF for a levy notice and enforces RBAC + tenant isolation', async () => {
    const pdfRes = await h.call('GET', `/strata/levy-notices/${noticeId}/pdf`, { role: 'strata_manager' });
    expect(pdfRes.statusCode).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.body.startsWith('%PDF-1.4')).toBe(true);

    expect((await h.call('GET', `/strata/levy-notices/${noticeId}/pdf`, { role: 'owner' })).statusCode).toBe(403);
    expect((await h.call('GET', `/strata/levy-notices/${noticeId}/pdf`, { role: 'strata_manager', tenant: 1 })).statusCode).toBe(404);
  });
});
