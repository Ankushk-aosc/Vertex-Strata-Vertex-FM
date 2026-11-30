/**
 * One of every main entity in a harness tenant (scheme, lots, contact, ownership, FM register, asset, supplier, request,
 * work order and approval, budget through levy run, bank account, AI conversation, plans, document). Used by the
 * tenant-isolation tests and the response-contract coverage test. Ids land in `into`, keyed by kind.
 */
import { randomUUID } from 'node:crypto';
import type { Harness } from './api-harness';
import { asTenant } from './test-issuer';

export async function seedFixtures(h: Harness, tenant: number, into: Record<string, string>, label: string) {
  const c = (method: 'POST' | 'PUT', url: string, body: unknown, role = 'tenant_admin') => h.call(method, url, { role, tenant, body });
  const ok = async (p: ReturnType<typeof c>) => {
    const r = await p;
    if (r.statusCode >= 300) throw new Error(`${r.statusCode} ${r.body}`);
    return r.json();
  };
  into.scheme = (await ok(c('POST', '/strata/schemes', { name: `${label} Harbour View`, registrationNo: 'CTS 50123', jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-07-01' }))).id;
  into.lot = (await ok(c('POST', `/strata/schemes/${into.scheme}/lots`, { lotNumber: '1', entitlement: 10 }))).id;
  into.lot2 = (await ok(c('POST', `/strata/schemes/${into.scheme}/lots`, { lotNumber: '2', entitlement: 10 }))).id;
  into.contact = (await ok(c('POST', '/contacts', { kind: 'person', firstName: label, lastName: 'Owner' }))).id;
  into.ownership = (await ok(c('POST', `/strata/lots/${into.lot}/ownerships`, { contactId: into.contact, validFrom: '2020-01-01' }))).id;
  into.region = (await ok(c('POST', '/fm/regions', { name: `${label} Metro` }))).id;
  into.client = (await ok(c('POST', '/fm/clients', { name: `${label} Acme` }))).id;
  into.property = (await ok(c('POST', '/fm/properties', { name: `${label} Site`, regionId: into.region, clientId: into.client }))).id;
  into.location = (await ok(c('POST', `/fm/properties/${into.property}/locations`, { name: 'Building', type: 'building' }))).id;
  into.assetType = (await ok(c('POST', '/fm/asset-types', { name: `${label} Pump`, category: 'Hydraulics', defaultUsefulLifeYears: 15 }, 'fm_manager'))).id;
  into.asset = (await ok(c('POST', '/fm/assets', { propertyId: into.property, assetTypeId: into.assetType, code: `${label}-A1`, name: 'Pump' }, 'fm_manager'))).id;
  into.supplier = (await ok(c('POST', '/suppliers', { name: `${label} Electrical`, trades: ['electrical'] }))).id;
  into.request = (await ok(c('POST', '/fm/service-requests', { propertyId: into.property, category: 'plumbing', description: `${label} leak` }, 'fm_coordinator'))).id;
  into.workOrder = (await ok(c('POST', '/fm/work-orders', { propertyId: into.property, priority: 'P3', category: 'plumbing', description: `${label} job`, nte: { amountCents: 10_000 } }, 'fm_coordinator'))).id;
  into.approval = (await ok(c('POST', `/fm/work-orders/${into.workOrder}/approval-requests`, { costEstimate: { amountCents: 20_000 } }, 'fm_coordinator'))).approval.id;
  into.budget = (await ok(c('POST', `/strata/schemes/${into.scheme}/budgets`, { fiscalYear: 2027, lines: [{ fund: 'admin', accountCode: '5100', amountCents: 400_000 }] }, 'strata_manager'))).id;
  await ok(c('POST', `/strata/budgets/${into.budget}/propose`, {}, 'strata_manager'));
  await ok(c('POST', `/strata/budgets/${into.budget}/approve`, {}, 'strata_manager'));
  const levyRunRes = await ok(c('POST', `/strata/schemes/${into.scheme}/levy-runs`, { periodDueDate: '2026-07-01' }, 'strata_manager'));
  into.levyRun = levyRunRes.id;
  into.levyNotice = levyRunRes.notices[0].id;
  into.bankAccount = (await h.call('GET', `/strata/schemes/${into.scheme}/bank-accounts`, { role: 'strata_accountant', tenant })).json().data[0].id;
  into.conversation = (await ok(c('POST', '/ai/conversations', { product: 'strata' }, 'strata_manager'))).id;
  into.assetPlan = (await ok(c('POST', '/fm/asset-plans', { name: `${label} 10yr`, startYear: 2026, propertyId: into.property }, 'fm_manager'))).id;
  into.maintenancePlan = (await ok(c('POST', '/fm/maintenance-plans', { name: `${label} Monthly Pump`, targetType: 'asset', targetId: into.asset, propertyId: into.property, rrule: 'FREQ=MONTHLY;INTERVAL=1' }, 'fm_manager'))).id;
  into.document = (await ok(c('POST', '/documents', { title: `${label} by-laws`, kind: 'by_law', mime: 'application/pdf', sizeBytes: 10, sha256: 'a'.repeat(64), links: [{ entityType: 'scheme', entityId: into.scheme }] }))).document.id;
  // Strata Works (M2): a quote request with an awarded quote, so its works order exists. The supplier's computed
  // compliance is set directly (compliance review is VX-042's), as in strata-invoices.test.ts.
  await asTenant(h.db, h.tenants[tenant]!, "UPDATE common.suppliers SET compliance_status = 'compliant' WHERE id = $1", [into.supplier]);
  into.quoteRequest = (await ok(c('POST', `/strata/schemes/${into.scheme}/quote-requests`, { title: `${label} gate repair`, scope: 'Repair the front gate', supplierIds: [into.supplier] }, 'strata_manager'))).id;
  const quoteId = (await ok(c('POST', `/strata/quote-requests/${into.quoteRequest}/quotes`, { supplierId: into.supplier, amountCents: 40_000 }, 'strata_manager'))).id;
  into.strataWorkOrder = (await ok(c('POST', `/strata/quotes/${quoteId}/accept`, {}, 'strata_manager'))).workOrder.id;
  // Strata Meetings (M3): a draft AGM with one motion.
  into.meeting = (await ok(c('POST', `/strata/schemes/${into.scheme}/meetings`, { type: 'agm', scheduledAt: new Date(Date.now() + 30 * 86_400_000).toISOString(), mode: 'onsite' }, 'strata_manager'))).id;
  into.motion = (await ok(c('POST', `/strata/meetings/${into.meeting}/motions`, { title: `${label} budget`, resolutionType: 'ordinary' }, 'strata_manager'))).id;
  // Strata Comms (M4): a draft campaign to the scheme's owners.
  into.campaign = (await ok(c('POST', '/strata/campaigns', { name: `${label} newsletter`, subject: 'News for {{scheme.name}}', body: 'Hello {{owner.first_name}}', audience: { schemeIds: [into.scheme], roles: ['owner'] } }, 'strata_manager'))).id;
  // Strata insurance & compliance register (M5).
  into.insurancePolicy = (await ok(c('POST', `/strata/schemes/${into.scheme}/insurance-policies`, { insurer: `${label} Insurer`, policyNo: `${label}-POL-1`, type: 'Building', startDate: '2026-07-01', endDate: '2027-06-30' }, 'strata_manager'))).id;
  into.complianceItem = (await ok(c('POST', `/strata/schemes/${into.scheme}/compliance-items`, { type: 'Annual fire safety statement', dueDate: '2027-03-31' }, 'strata_manager'))).id;
  // Payment batches (M7): an approved invoice of the compliant supplier, in a draft batch.
  const call = async (method: 'GET' | 'POST' | 'PUT', url: string, role: string, body?: unknown, headers?: Record<string, string>) => {
    const r = await h.call(method, url, { role, tenant, body, headers });
    if (r.statusCode >= 300) throw new Error(`${method} ${url} ${r.statusCode} ${r.body}`);
    return r.json();
  };
  await call('PUT', `/suppliers/${into.supplier}/bank-details`, 'fm_manager', { bsb: '064-000', accountNo: '12345678', accountName: `${label} Electrical` });
  const adminFund = (await call('GET', `/strata/schemes/${into.scheme}/funds`, 'strata_manager')).data.find((f: { type: string }) => f.type === 'admin').id;
  const repairs = (await call('GET', `/strata/schemes/${into.scheme}/gl-accounts`, 'strata_accountant')).data.find((a: { code: string }) => a.code === '5200').id;
  const invoice = (await call('POST', `/strata/schemes/${into.scheme}/invoices`, 'strata_accountant', { supplierId: into.supplier, invoiceNo: `${label}-INV-1`, invoiceDate: '2026-11-20', amountCents: 150_000 })).id;
  await call('POST', `/strata/invoices/${invoice}/code`, 'strata_accountant', { fundId: adminFund, accountId: repairs });
  const approvalId = (await call('POST', `/strata/invoices/${invoice}/submit`, 'strata_accountant')).approvalId;
  await call('POST', `/approvals/${approvalId}/decision`, 'strata_manager', { decision: 'approve' });
  into.paymentBatch = (await call('POST', '/strata/payment-batches', 'strata_accountant', { invoiceIds: [invoice] }, { 'idempotency-key': `fixture-batch-${label}-${tenant}` })).id;
  // FM technicians (M9): a technician-role user with a profile in the fixture region.
  const techUser = await h.identity([{ role: 'technician' }], tenant);
  into.technician = (await call('POST', '/fm/technicians', 'fm_coordinator', { userId: techUser.userId, trades: ['plumbing'], hourlyRateCents: 9_000, regionId: into.region })).id;
  // API-01: an SLA policy (no create API; same targets as DEFAULT_SLA_MATRIX, so due dates in other tests do not move),
  // a manual receipt and a reconciliation, so the new lists have a row of each kind per tenant.
  into.slaPolicy = randomUUID();
  const defaults = [
    { priority: 'P1', response_minutes: 60, completion_minutes: 240, clock: '24x7' },
    { priority: 'P2', response_minutes: 240, completion_minutes: 1440, clock: 'business' },
    { priority: 'P3', response_minutes: 540, completion_minutes: 2700, clock: 'business' },
    { priority: 'P4', response_minutes: 2700, completion_minutes: 10800, clock: 'business' },
  ];
  await asTenant(h.db, h.tenants[tenant]!, 'INSERT INTO fm.sla_policies (id, tenant_id, name, targets) VALUES ($1, $2, $3, $4::jsonb)', [into.slaPolicy, h.tenants[tenant], `${label} Fixture SLA`, JSON.stringify(defaults)]);
  into.payment = (await call('POST', '/strata/payments', 'strata_accountant', { schemeId: into.scheme, lotId: into.lot, amount: { amountCents: 12_345 }, method: 'manual' }, { 'idempotency-key': `fixture-receipt-${label}-${tenant}` })).id;
  into.reconciliation = (await call('POST', `/strata/bank-accounts/${into.bankAccount}/reconciliations`, 'strata_accountant', { period: '2026-07' })).id;
}
