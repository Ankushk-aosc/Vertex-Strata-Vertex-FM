/**
 * DB/HTTP integration tests for Model Sections 1–6 additions (VX-011, VX-025, VX-026, VX-044, VX-047, VX-066).
 * Verifies real Postgres + RLS, RBAC, tenant isolation, validation, state transitions, and persistence.
 */
import { randomUUID } from 'node:crypto';
import { type IncomingMessage, type Server, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { addDays, localDate } from '@vertex/domain-kit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AiGateway, MessagesApiProvider } from '../../src/ai/ai.gateway';
import { ArrearsEscalationJob } from '../../src/strata/arrears/arrears.service';
import { PpmGeneratorJob } from '../../src/fm/ppm/ppm.service';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let schemeId: string;
let lotId: string;
let fundId: string;
let accountId: string;
let supplierId: string;
let propertyId: string;
let assetId: string;
let fakeLlmServer: Server;
let fakeLlmUrl: string;

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });

  // Seed Strata scheme, lot, fund, GL account, and supplier in tenant 0
  const schRes = await h.call('POST', '/strata/schemes', {
    role: 'strata_manager',
    body: {
      name: 'Harbourview Towers',
      registrationNo: 'SP-9012',
      jurisdiction: 'AU-QLD',
      address: {},
      levyFrequency: 'quarterly',
      firstDueDate: '2026-01-01',
    },
  });
  expect(schRes.statusCode).toBe(201);
  schemeId = schRes.json().id;

  const lotRes = await h.call('POST', `/strata/schemes/${schemeId}/lots`, {
    role: 'strata_manager',
    body: { lotNumber: '1', unitLabel: 'Unit 101', entitlement: 100 },
  });
  expect(lotRes.statusCode).toBe(201);
  lotId = lotRes.json().id;

  const fundsRes = await h.call('GET', `/strata/schemes/${schemeId}/funds`, { role: 'strata_manager' });
  fundId = fundsRes.json().data[0].id;

  const glRes = await h.call('GET', `/strata/schemes/${schemeId}/gl-accounts`, { role: 'strata_accountant' });
  expect(glRes.statusCode).toBe(200);
  accountId = glRes.json().data.find((a: { code: string }) => a.code === '5200').id; // invoices code to a 5xxx expense account

  const supRes = await h.call('POST', '/suppliers', {
    role: 'fm_manager',
    body: { name: 'Apex Plumbing Pty Ltd', trades: ['plumbing'], email: 'apexplumb@example.com' },
  });
  expect(supRes.statusCode).toBe(201);
  supplierId = supRes.json().id;

  // Seed FM property, asset type, and asset in tenant 0
  const propRes = await h.call('POST', '/fm/properties', {
    role: 'fm_manager',
    body: { name: 'Harbourview Commercial', address: { line1: '10 Quay St', suburb: 'Brisbane', state: 'QLD', postcode: '4000' } },
  });
  expect(propRes.statusCode).toBe(201);
  propertyId = propRes.json().id;

  const typeRes = await h.call('POST', '/fm/asset-types', {
    role: 'fm_manager',
    body: { name: 'Chiller', category: 'HVAC', defaultUsefulLifeYears: 12 },
  });
  expect(typeRes.statusCode).toBe(201);
  const assetTypeId = typeRes.json().id;

  const assetRes = await h.call('POST', '/fm/assets', {
    role: 'fm_manager',
    body: {
      propertyId,
      assetTypeId,
      name: 'Main Chiller Plant',
      code: 'CHILL-01',
      installDate: '2016-01-01',
      usefulLifeYears: 12,
      condition: 3,
      criticality: 4,
      replacementCost: { amountCents: 1_000_000, currency: 'AUD' },
    },
  });
  expect(assetRes.statusCode).toBe(201);
  assetId = assetRes.json().id;

  // Fake LLM server for AI usage test
  fakeLlmServer = createServer((_req: IncomingMessage, res: ServerResponse) => {
    res.writeHead(200, { 'content-type': 'application/json' }).end(
      JSON.stringify({ model: 'test-model', content: [{ type: 'text', text: 'Summary ready.' }], usage: { input_tokens: 15, output_tokens: 8 } }),
    );
  });
  await new Promise<void>((r) => fakeLlmServer.listen(0, '127.0.0.1', () => r()));
  fakeLlmUrl = `http://127.0.0.1:${(fakeLlmServer.address() as AddressInfo).port}`;
});

afterAll(async () => {
  fakeLlmServer?.close();
  await h?.close();
});

describe('VX-011 Global Search', () => {
  it('reindexes tenant entities, returns scope-filtered hits, and isolates other tenants', async () => {
    const reindex = await h.call('POST', '/search/reindex', { role: 'tenant_admin' });
    expect(reindex.statusCode).toBe(201);
    expect(reindex.json().indexed).toBeGreaterThanOrEqual(4);

    const hit = await h.call('GET', '/search?q=Harbourview', { role: 'strata_manager' });
    expect(hit.statusCode).toBe(200);
    expect(hit.json().items.some((i: { entityId: string }) => i.entityId === schemeId)).toBe(true);

    // Tenant 1 cannot see Tenant 0's entities
    const otherTenant = await h.call('GET', '/search?q=Harbourview', { role: 'strata_manager', tenant: 1 });
    expect(otherTenant.statusCode).toBe(200);
    expect(otherTenant.json().items).toEqual([]);

    // Scoped user for a different scheme cannot see schemeId
    const scopedUser = await h.identity([{ role: 'committee_member', scopeType: 'scheme', scopeId: randomUUID() }], 0);
    const scopedRes = await h.call('GET', '/search?q=Harbourview', { token: scopedUser.token });
    expect(scopedRes.statusCode).toBe(200);
    expect(scopedRes.json().items.some((i: { entityId: string }) => i.entityId === schemeId)).toBe(false);

    // Unauthenticated & validation
    expect((await h.app.inject({ method: 'GET', url: '/api/v1/search?q=Harbourview' })).statusCode).toBe(401);
    expect((await h.call('GET', '/search?q=', { role: 'strata_manager' })).statusCode).toBe(422);
    // QA-D14: q is 2..100 characters (OPENAPI).
    expect((await h.call('GET', '/search?q=a', { role: 'strata_manager' })).statusCode).toBe(422);
    expect((await h.call('GET', `/search?q=${'b'.repeat(101)}`, { role: 'strata_manager' })).statusCode).toBe(422);
    expect((await h.call('GET', `/search?q=${'b'.repeat(100)}`, { role: 'strata_manager' })).statusCode).toBe(200);
  });
});

describe('VX-025 Strata Arrears Engine', () => {
  // Full acceptance criteria (levels, notices, penalty, hold, referral) are in strata-arrears.test.ts.
  it('evaluates an overdue charge to L1 (30 days, BR-ST-08: L1 from 14), supports hold/release & payment plans, and enforces RBAC', async () => {
    const t0 = h.tenants[0]!;
    // Insert an overdue charge (30 days past due) directly for lotId
    await asTenant(
      h.db,
      t0,
      `INSERT INTO strata.charges (id, tenant_id, scheme_id, lot_id, type, description, amount_cents, outstanding_cents, due_date, status)
       VALUES (gen_random_uuid(), $1, $2, $3, 'levy', 'Q1 Levy', 50000, 50000, (CURRENT_DATE - 30), 'overdue')`,
      [t0, schemeId, lotId],
    );

    const evalRes = await h.call('POST', `/strata/schemes/${schemeId}/arrears/evaluate`, { role: 'strata_manager' });
    expect(evalRes.statusCode).toBe(201);
    expect(evalRes.json().escalated).toBeGreaterThanOrEqual(1);

    const listRes = await h.call('GET', `/strata/schemes/${schemeId}/arrears-cases`, { role: 'strata_manager' });
    expect(listRes.statusCode).toBe(200);
    const c = listRes.json().items.find((x: { lotId: string }) => x.lotId === lotId);
    expect(c).toBeDefined();
    expect(c.level).toBe(1);
    expect(c.status).toBe('open');

    // Hold -> cannot refer (409) -> release
    const holdRes = await h.call('POST', `/strata/arrears-cases/${c.id}/hold`, { role: 'strata_manager', body: { reason: 'Owner dispute' } });
    expect(holdRes.statusCode).toBe(201);
    expect(holdRes.json().status).toBe('on_hold');

    const referWhileHeld = await h.call('POST', `/strata/arrears-cases/${c.id}/refer`, { role: 'strata_manager', headers: { 'idempotency-key': randomUUID() } });
    expect(referWhileHeld.statusCode).toBe(409);

    const releaseRes = await h.call('POST', `/strata/arrears-cases/${c.id}/release`, { role: 'strata_manager' });
    expect(releaseRes.statusCode).toBe(201);
    expect(releaseRes.json().status).toBe('open');

    // Payment plan: instalments may not be due before today in the tenant's zone, so derive the date from today.
    const tz = (await h.db.query('SELECT timezone FROM platform.tenants WHERE id = $1', [h.tenants[0]])).rows[0].timezone as string;
    const planRes = await h.call('POST', `/strata/lots/${lotId}/payment-plans`, {
      role: 'strata_manager',
      body: { instalments: [{ dueDate: addDays(localDate(new Date(), tz), 30), amountCents: 25000 }] },
    });
    expect(planRes.statusCode).toBe(201);
    expect(planRes.json().status).toBe('active');

    // RBAC & tenant isolation
    expect((await h.call('POST', `/strata/schemes/${schemeId}/arrears/evaluate`, { role: 'owner' })).statusCode).toBe(403);
    expect((await h.call('GET', `/strata/schemes/${schemeId}/arrears-cases`, { role: 'strata_manager', tenant: 1 })).statusCode).toBe(404);

    // Worker job idempotency check
    const job = h.app.get(ArrearsEscalationJob);
    const jobRes = await job.run();
    expect(jobRes.schemesEvaluated).toBeGreaterThanOrEqual(1);
  });
});

describe('VX-026 Strata Supplier Invoices & Approvals', () => {
  it('creates, codes, submits for approval, and transitions to approved via ApprovalsService', async () => {
    const createRes = await h.call('POST', `/strata/schemes/${schemeId}/invoices`, {
      role: 'strata_accountant',
      body: { supplierId, invoiceNo: 'INV-1001', invoiceDate: '2026-11-20', amountCents: 120_000, gstCents: 10_909 },
    });
    expect(createRes.statusCode).toBe(201);
    const invId = createRes.json().id;
    expect(createRes.json().status).toBe('received');

    // Cannot submit before coding
    expect((await h.call('POST', `/strata/invoices/${invId}/submit`, { role: 'strata_accountant' })).statusCode).toBe(409);

    const codeRes = await h.call('POST', `/strata/invoices/${invId}/code`, {
      role: 'strata_accountant',
      body: { fundId, accountId },
    });
    expect(codeRes.statusCode).toBe(201);
    expect(codeRes.json().status).toBe('coded');

    const submitRes = await h.call('POST', `/strata/invoices/${invId}/submit`, { role: 'strata_accountant' });
    expect(submitRes.statusCode).toBe(201);
    expect(submitRes.json().status).toBe('pending_approval');
    const approvalId = submitRes.json().approvalId;

    const decideRes = await h.call('POST', `/approvals/${approvalId}/decision`, {
      role: 'strata_manager',
      body: { decision: 'approve', comment: 'Verified against work' },
    });
    expect(decideRes.statusCode).toBe(200);

    const listRes = await h.call('GET', `/strata/schemes/${schemeId}/invoices`, { role: 'strata_accountant' });
    const inv = listRes.json().items.find((x: { id: string }) => x.id === invId);
    expect(inv.status).toBe('approved');

    // RBAC
    expect((await h.call('GET', `/strata/schemes/${schemeId}/invoices`, { role: 'owner' })).statusCode).toBe(403);
  });
});

describe('VX-044 FM PPM & 52-Week Planner', () => {
  it('creates a plan, generates 52-week schedules & planned WO, and runs PpmGeneratorJob', async () => {
    // Invalid RRULE -> 422
    const bad = await h.call('POST', '/fm/maintenance-plans', {
      role: 'fm_manager',
      body: { name: 'Bad', targetType: 'asset', targetId: assetId, propertyId, rrule: 'FREQ=HOURLY' },
    });
    expect(bad.statusCode).toBe(422);

    const createRes = await h.call('POST', '/fm/maintenance-plans', {
      role: 'fm_manager',
      body: {
        name: 'Monthly Chiller Service',
        targetType: 'asset',
        targetId: assetId,
        propertyId,
        rrule: 'FREQ=MONTHLY;INTERVAL=1',
        leadDays: 35,
        isStatutory: true,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const planId = createRes.json().id;

    const genRes = await h.call('POST', `/fm/maintenance-plans/${planId}/generate`, { role: 'fm_manager' });
    expect(genRes.statusCode).toBe(201);
    expect(genRes.json().schedulesCreated).toBeGreaterThanOrEqual(1);
    expect(genRes.json().workOrdersCreated).toBeGreaterThanOrEqual(1);

    const plannerRes = await h.call('GET', `/fm/planner/52-week?propertyId=${propertyId}`, { role: 'fm_manager' });
    expect(plannerRes.statusCode).toBe(200);
    expect(plannerRes.json().items.length).toBeGreaterThanOrEqual(1);

    // Worker job runs cleanly
    const job = h.app.get(PpmGeneratorJob);
    const jobRes = await job.run();
    expect(jobRes.plansProcessed).toBeGreaterThanOrEqual(1);

    // RBAC
    expect((await h.call('GET', '/fm/planner/52-week', { role: 'technician' })).statusCode).toBe(403);
  });
});

describe('VX-047 FM 10-Year Asset Lifecycle', () => {
  it('creates, publishes, and exports a 10-year CAPEX plan as CSV', async () => {
    const createRes = await h.call('POST', '/fm/asset-plans', {
      role: 'fm_manager',
      body: { name: '10-Year Capex', startYear: 2026, propertyId, escalationPct: 3 },
    });
    expect(createRes.statusCode).toBe(201);
    const planId = createRes.json().id;
    expect(createRes.json().status).toBe('draft');
    expect(createRes.json().yearlyCapex.length).toBe(10);
    expect(createRes.json().lines.length).toBeGreaterThanOrEqual(1);

    const pubRes = await h.call('POST', `/fm/asset-plans/${planId}/publish`, { role: 'fm_manager' });
    expect(pubRes.statusCode).toBe(201);
    expect(pubRes.json().status).toBe('published');

    // Second publish -> 409
    expect((await h.call('POST', `/fm/asset-plans/${planId}/publish`, { role: 'fm_manager' })).statusCode).toBe(409);

    const csvRes = await h.call('GET', `/fm/asset-plans/${planId}/export`, { role: 'fm_manager' });
    expect(csvRes.statusCode).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.body).toContain('CHILL-01');
  });
});

describe('VX-066 AI Read Tools, Action Proposals & Usage', () => {
  it('runs RBAC-checked read tool, confirms proposal to create a task, and tracks usage', async () => {
    const ai = h.app.get(AiGateway);
    ai.providers = [new MessagesApiProvider('mock', fakeLlmUrl, 'test-model', undefined, 2000)];

    const convoRes = await h.call('POST', '/ai/conversations', { role: 'strata_manager', body: { product: 'strata' } });
    const convoId = convoRes.json().id;

    // Read tool
    const toolRes = await h.call('POST', `/ai/conversations/${convoId}/tools`, {
      role: 'strata_manager',
      body: { tool: 'strata_scheme_summary', args: {} },
    });
    expect(toolRes.statusCode).toBe(201);
    expect(toolRes.json().summary.schemeCount).toBeGreaterThanOrEqual(1);

    // strata_manager lacks fm.workorder.read -> 403
    const forbiddenTool = await h.call('POST', `/ai/conversations/${convoId}/tools`, {
      role: 'strata_manager',
      body: { tool: 'fm_work_order_summary', args: {} },
    });
    expect(forbiddenTool.statusCode).toBe(403);

    // Action proposal + confirm (ADR-011)
    const propRes = await h.call('POST', `/ai/conversations/${convoId}/proposals`, {
      role: 'strata_manager',
      body: { action: 'create_task', args: { title: 'Follow up Unit 101 arrears' } },
    });
    expect(propRes.statusCode).toBe(201);
    const propId = propRes.json().id;

    const confirmRes = await h.call('POST', `/ai/proposals/${propId}/confirm`, { role: 'strata_manager' });
    expect(confirmRes.statusCode).toBe(201);
    expect(confirmRes.json().status).toBe('executed');
    expect(confirmRes.json().result.taskId).toBeDefined();

    // Re-confirm -> 409
    expect((await h.call('POST', `/ai/proposals/${propId}/confirm`, { role: 'strata_manager' })).statusCode).toBe(409);

    // Usage tracking
    const msgRes = await h.call('POST', `/ai/conversations/${convoId}/messages`, { role: 'strata_manager', body: { content: 'Hello' } });
    expect(msgRes.statusCode).toBe(201);
    const usageRes = await h.call('GET', '/ai/usage', { role: 'tenant_admin' });
    expect(usageRes.statusCode).toBe(200);
    expect(usageRes.json().items.length).toBeGreaterThanOrEqual(1);
    expect(usageRes.json().items[0].inputTokens).toBeGreaterThanOrEqual(15);
  });
});
