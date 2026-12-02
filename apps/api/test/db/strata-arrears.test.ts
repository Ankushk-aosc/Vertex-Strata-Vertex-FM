/**
 * VX-025 acceptance criteria against real Postgres, the ledger and the notification dispatcher:
 *  - FT-ST-12: at 14, 35 and 60 days overdue a lot reaches L1, L2 and L3, each with a notice (L2 also a call task).
 *  - FT-ST-13: the monthly penalty is principal × rate × days / 365, half-up; posted DR 1200 / CR 4100; once per month.
 *  - FT-ST-15: a lot on hold gets no escalation and no penalty (BR-ST-11).
 *  - FT-ST-14: an L3 case is referred to the mock collections provider; its signed status webhooks update the referral.
 * Plus: a configured fee is a sundry charge posted DR 1210 / CR 4200; scheme-scoped staff cannot reach other schemes.
 *  - FIX-09: hold/release only from open/on_hold (a referred case cannot be released and re-referred); a payment plan
 *    breaks on a missed instalment (escalation resumes) and completes when paid; one active plan per lot.
 */
import { createHmac, randomUUID } from 'node:crypto';
import { type IncomingMessage, type Server, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { localDate } from '@vertex/domain-kit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ArrearsEscalationJob } from '../../src/strata/arrears/arrears.service';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let t0: string;
let today: string;
let collections: Server;
const referralsReceived: Array<Record<string, unknown>> = [];

const addDays = (isoDate: string, n: number) => new Date(Date.parse(`${isoDate}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const mgr = (method: 'GET' | 'POST' | 'PUT', url: string, body?: unknown) => h.call(method, url, { role: 'strata_manager', body, headers: method === 'POST' ? { 'idempotency-key': randomUUID() } : undefined });
const q = (text: string, params: unknown[] = []) => asTenant(h.db, t0, text, params);

/** A scheme with one lot owned by a contact with an email address. */
async function schemeWithOwner(name: string) {
  const scheme = (await mgr('POST', '/strata/schemes', { name, registrationNo: `SP-${Math.floor(10000 + Math.random() * 89999)}`, jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' })).json();
  const lot = (await mgr('POST', `/strata/schemes/${scheme.id}/lots`, { lotNumber: '1', unitLabel: 'Unit 1', entitlement: 100 })).json();
  const contact = (await h.call('POST', '/contacts', { role: 'tenant_admin', body: { kind: 'person', firstName: 'Olive', lastName: 'Owner', email: `olive-${randomUUID().slice(0, 6)}@example.test` } })).json();
  expect((await mgr('POST', `/strata/lots/${lot.id}/ownerships`, { contactId: contact.id, validFrom: '2025-01-01' })).statusCode).toBe(201);
  const fund = (await mgr('GET', `/strata/schemes/${scheme.id}/funds`)).json().data.find((f: { type: string }) => f.type === 'admin');
  return { schemeId: scheme.id as string, lotId: lot.id as string, contactId: contact.id as string, fundId: fund.id as string };
}

async function levy(s: { schemeId: string; lotId: string; fundId: string }, dueDate: string, cents: number) {
  const id = randomUUID();
  await q("INSERT INTO strata.charges (id, tenant_id, scheme_id, lot_id, type, fund_id, description, amount_cents, outstanding_cents, due_date, status) VALUES ($1, $2, $3, $4, 'levy', $5, 'Levy', $6, $6, $7, 'issued')", [id, t0, s.schemeId, s.lotId, s.fundId, cents, dueDate]);
  return id;
}
const caseOf = async (lotId: string) => (await q('SELECT * FROM strata.arrears_cases WHERE lot_id = $1', [lotId])).rows[0];
const evaluate = (schemeId: string) => mgr('POST', `/strata/schemes/${schemeId}/arrears/evaluate`);

beforeAll(async () => {
  collections = createServer((req: IncomingMessage, res: ServerResponse) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      referralsReceived.push(JSON.parse(raw));
      res.writeHead(201, { 'content-type': 'application/json' }).end(JSON.stringify({ id: `ref_${referralsReceived.length}`, status: 'sent' }));
    });
  });
  await new Promise<void>((r) => collections.listen(0, '127.0.0.1', () => r()));
  process.env.COLLECTIONS_PROVIDER_URL = `http://127.0.0.1:${(collections.address() as AddressInfo).port}/collections`;
  h = await startHarness({ tenants: 2 });
  t0 = h.tenants[0]!;
  const tz = (await h.db.query('SELECT timezone FROM platform.tenants WHERE id = $1', [t0])).rows[0].timezone as string;
  today = localDate(new Date(), tz);
});
afterAll(async () => {
  delete process.env.COLLECTIONS_PROVIDER_URL;
  collections?.close();
  await h?.close();
});

describe('FT-ST-12: arrears levels with notices', () => {
  it('reaches L1 at 14, L2 at 35 and L3 at 60 days overdue, each with a notice; L2 adds a call task', async () => {
    const s = await schemeWithOwner('Level Towers');
    const charge = await levy(s, addDays(today, -13), 60_000);

    expect((await evaluate(s.schemeId)).json()).toMatchObject({ escalated: 0 }); // 13 days: nothing yet
    expect(await caseOf(s.lotId)).toBeUndefined();

    const steps: Array<[number, number, string]> = [[14, 1, 'arrears.l1'], [35, 2, 'arrears.l2'], [60, 3, 'arrears.l3']];
    for (const [days, level, template] of steps) {
      await q('UPDATE strata.charges SET due_date = $2 WHERE id = $1', [charge, addDays(today, -days)]);
      expect((await evaluate(s.schemeId)).json()).toMatchObject({ escalated: 1 });
      const c = await caseOf(s.lotId);
      expect({ level: Number(c.level), status: c.status, balance: Number(c.balance_cents) }).toEqual({ level, status: 'open', balance: 60_000 });
      const action = (await q('SELECT * FROM strata.arrears_actions WHERE case_id = $1 AND level = $2', [c.id, level])).rows;
      expect(action).toHaveLength(1);
      expect(action[0].notification_id).not.toBeNull();
      const notices = (await q('SELECT template_key, payload FROM strata.arrears_actions a JOIN platform.notifications n ON n.id = a.notification_id WHERE a.id = $1', [action[0].id])).rows;
      expect(notices[0].template_key).toBe(template);
      expect(notices[0].payload).toBeTruthy();
      const sentToOwner = (await q('SELECT count(*)::int AS n FROM platform.notifications WHERE recipient_contact_id = $1 AND template_key = $2', [s.contactId, template])).rows[0].n;
      expect(sentToOwner).toBeGreaterThanOrEqual(1);
    }
    // Re-running at the same level sends nothing new.
    expect((await evaluate(s.schemeId)).json()).toMatchObject({ escalated: 0 });
    const tasks = (await q("SELECT title FROM platform.tasks WHERE entity_type = 'arrears_case' AND entity_id = $1", [(await caseOf(s.lotId)).id])).rows;
    expect(tasks).toHaveLength(1);
    expect(tasks[0].title).toMatch(/L2/);
    expect((await q("SELECT count(*)::int AS n FROM strata.charges WHERE lot_id = $1 AND type <> 'levy'", [s.lotId])).rows[0].n).toBe(0); // no default fee

    // Paying everything resolves the case at level 0.
    await q("UPDATE strata.charges SET outstanding_cents = 0, status = 'paid' WHERE id = $1", [charge]);
    expect((await evaluate(s.schemeId)).json()).toMatchObject({ resolved: 1 });
    expect({ level: Number((await caseOf(s.lotId)).level), status: (await caseOf(s.lotId)).status }).toEqual({ level: 0, status: 'resolved' });
  });

  it('posts a configured level fee as a sundry charge, DR 1210 / CR 4200, and keeps the trial balance balanced', async () => {
    const s = await schemeWithOwner('Fee Court');
    const policy = await mgr('PUT', `/strata/schemes/${s.schemeId}/arrears-policy`, { levels: [{ level: 1, daysOverdue: 14, minBalanceCents: 1_000, feeCents: 2_500, templateKey: 'arrears.l1' }] });
    expect(policy.statusCode).toBe(200);
    await levy(s, addDays(today, -20), 30_000);
    await evaluate(s.schemeId);
    const fee = (await q("SELECT * FROM strata.charges WHERE lot_id = $1 AND type = 'sundry'", [s.lotId])).rows;
    expect(fee).toHaveLength(1);
    expect(Number(fee[0].amount_cents)).toBe(2_500);
    const lines = (await q("SELECT a.code, l.debit_cents::int AS dr, l.credit_cents::int AS cr FROM strata.ledger_lines l JOIN strata.gl_accounts a ON a.id = l.account_id WHERE l.charge_id = $1 ORDER BY a.code", [fee[0].id])).rows;
    expect(lines).toEqual([{ code: '1210', dr: 2_500, cr: 0 }, { code: '4200', dr: 0, cr: 2_500 }]);
    const tb = (await h.call('GET', `/strata/schemes/${s.schemeId}/trial-balance`, { role: 'strata_accountant' })).json();
    expect(tb.balanced).toBe(true);
    // A policy whose levels are out of order is refused.
    expect((await mgr('PUT', `/strata/schemes/${s.schemeId}/arrears-policy`, { levels: [{ level: 1, daysOverdue: 30, feeCents: 0, templateKey: 'a' }, { level: 2, daysOverdue: 20, feeCents: 0, templateKey: 'b' }] })).statusCode).toBe(422);
  });
});

describe('FT-ST-13: monthly penalty', () => {
  it('charges principal × 10 % × days / 365 (half-up) for the previous month, posts DR 1200 / CR 4100, and never twice', async () => {
    const s = await schemeWithOwner('Penalty Place');
    const prevStart = `${addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7)}-01`;
    const prevEnd = addDays(`${today.slice(0, 7)}-01`, -1);
    const due = addDays(prevStart, 9); // the 10th of last month
    const levyId = await levy(s, due, 100_000);

    const job = h.app.get(ArrearsEscalationJob);
    await job.run();
    const days = (Date.parse(prevEnd) - Date.parse(due)) / 86_400_000; // due + 1 … month end, inclusive
    const expected = Number((100_000n * 1_000n * BigInt(days) * 2n + 10_000n * 365n) / (10_000n * 365n * 2n)); // half-up
    const penalties = (await q("SELECT * FROM strata.charges WHERE penalty_of = $1", [levyId])).rows;
    expect(penalties).toHaveLength(1);
    expect(Number(penalties[0].amount_cents)).toBe(expected);
    expect(penalties[0].type).toBe('penalty');
    expect(String(penalties[0].penalty_period instanceof Date ? penalties[0].penalty_period.toISOString() : penalties[0].penalty_period).slice(0, 10)).toBe(prevStart);
    const lines = (await q("SELECT a.code, l.debit_cents::int AS dr, l.credit_cents::int AS cr FROM strata.ledger_lines l JOIN strata.gl_accounts a ON a.id = l.account_id WHERE l.charge_id = $1 ORDER BY a.code", [penalties[0].id])).rows;
    expect(lines).toEqual([{ code: '1200', dr: expected, cr: 0 }, { code: '4100', dr: 0, cr: expected }]);

    await job.run(); // the job runs daily: the same month is not charged again
    expect((await q("SELECT count(*)::int AS n FROM strata.charges WHERE penalty_of = $1", [levyId])).rows[0].n).toBe(1);
    expect((await h.call('GET', `/strata/schemes/${s.schemeId}/trial-balance`, { role: 'strata_accountant' })).json().balanced).toBe(true);
  });
});

describe('FT-ST-15: hold blocks escalation and penalty', () => {
  it('a held case is not escalated and its levies get no penalty; after release it escalates', async () => {
    const s = await schemeWithOwner('Dispute Lane');
    const levyId = await levy(s, addDays(today, -20), 60_000);
    await evaluate(s.schemeId);
    const c = await caseOf(s.lotId);
    expect(Number(c.level)).toBe(1);
    expect((await mgr('POST', `/strata/arrears-cases/${c.id}/hold`, { reason: 'Owner disputes the levy' })).statusCode).toBe(201);

    await q('UPDATE strata.charges SET due_date = $2 WHERE id = $1', [levyId, addDays(today, -75)]); // would be L3, and penalty-bearing
    expect((await evaluate(s.schemeId)).json()).toMatchObject({ escalated: 0 });
    await h.app.get(ArrearsEscalationJob).run();
    expect(Number((await caseOf(s.lotId)).level)).toBe(1);
    expect((await caseOf(s.lotId)).status).toBe('on_hold');
    expect((await q("SELECT count(*)::int AS n FROM strata.charges WHERE penalty_of = $1", [levyId])).rows[0].n).toBe(0);
    expect((await q('SELECT count(*)::int AS n FROM strata.arrears_actions WHERE case_id = $1', [c.id])).rows[0].n).toBe(1);

    expect((await mgr('POST', `/strata/arrears-cases/${c.id}/release`)).statusCode).toBe(201);
    expect((await evaluate(s.schemeId)).json()).toMatchObject({ escalated: 1 });
    expect(Number((await caseOf(s.lotId)).level)).toBe(3);
  });
});

describe('FT-ST-14: referral to collections with status webhooks', () => {
  const sign = (body: string, ts: number) => `v1=${createHmac('sha256', 'dev-only-mock-collections-secret').update(`${ts}.${body}`).digest('hex')}`;
  const webhook = (payload: unknown) => {
    const body = JSON.stringify(payload);
    const ts = Math.floor(Date.now() / 1000);
    return h.app.inject({ method: 'POST', url: '/api/v1/integrations/collections/mock/webhook', headers: { 'content-type': 'application/json', 'x-signature-timestamp': String(ts), 'x-signature': sign(body, ts) }, payload: body });
  };

  it('refers only an L3 case, and provider webhooks move the referral through its statuses', async () => {
    const s = await schemeWithOwner('Recovery Rise');
    const levyId = await levy(s, addDays(today, -40), 80_000);
    await evaluate(s.schemeId);
    const c = await caseOf(s.lotId);
    expect(Number(c.level)).toBe(2);
    expect((await mgr('POST', `/strata/arrears-cases/${c.id}/refer`)).statusCode).toBe(409); // L2 is not eligible

    await q('UPDATE strata.charges SET due_date = $2 WHERE id = $1', [levyId, addDays(today, -61)]);
    await evaluate(s.schemeId);
    const referred = await mgr('POST', `/strata/arrears-cases/${c.id}/refer`);
    expect(referred.statusCode).toBe(201);
    const externalId = referred.json().externalId as string;
    expect(referralsReceived.at(-1)).toMatchObject({ reference: c.id, amountCents: 80_000, metadata: { tenantId: t0, caseId: c.id } });
    expect((await caseOf(s.lotId)).status).toBe('referred');
    expect((await mgr('POST', `/strata/arrears-cases/${c.id}/refer`)).statusCode).toBe(409); // already referred
    // FIX-09: a referred case cannot be released back to open (and so referred a second time), nor held.
    for (const action of ['release', 'hold']) {
      const r = await mgr('POST', `/strata/arrears-cases/${c.id}/${action}`, {});
      expect(r.statusCode).toBe(409);
      expect(r.json().code).toBe('INVALID_STATE');
    }
    expect((await caseOf(s.lotId)).status).toBe('referred');
    expect(referralsReceived.filter((r) => r.reference === c.id)).toHaveLength(1);

    for (const [i, to] of ['acknowledged', 'in_progress', 'settled'].entries()) {
      const res = await webhook({ id: `evt_${randomUUID().slice(0, 8)}_${i}`, type: 'referral.status_changed', created: new Date().toISOString(), data: { referralId: externalId, reference: c.id, to, metadata: { tenantId: t0 } } });
      expect(res.statusCode).toBe(204);
      expect((await q('SELECT status FROM strata.debt_referrals WHERE external_id = $1', [externalId])).rows[0].status).toBe(to);
    }
    const events = (await q("SELECT status FROM platform.integration_events WHERE provider = 'collections:mock' AND type = 'referral.status_changed'")).rows;
    expect(events.length).toBeGreaterThanOrEqual(3);
    expect(events.every((e: { status: string }) => e.status === 'processed')).toBe(true);

    // A bad signature is refused and changes nothing.
    const body = JSON.stringify({ id: 'evt_forged', type: 'referral.status_changed', data: { referralId: externalId, to: 'withdrawn', metadata: { tenantId: t0 } } });
    const forged = await h.app.inject({ method: 'POST', url: '/api/v1/integrations/collections/mock/webhook', headers: { 'content-type': 'application/json', 'x-signature-timestamp': String(Math.floor(Date.now() / 1000)), 'x-signature': 'v1=00' }, payload: body });
    expect(forged.statusCode).toBe(401);
    expect((await q('SELECT status FROM strata.debt_referrals WHERE external_id = $1', [externalId])).rows[0].status).toBe('settled');
  });
});

describe('FIX-09: hold and release guards', () => {
  it('holds only an open case and releases only a held one', async () => {
    const s = await schemeWithOwner('Guard Grove');
    await levy(s, addDays(today, -20), 50_000);
    await evaluate(s.schemeId);
    const c = await caseOf(s.lotId);
    expect((await mgr('POST', `/strata/arrears-cases/${c.id}/release`)).statusCode).toBe(409); // open: nothing to release
    expect((await mgr('POST', `/strata/arrears-cases/${c.id}/hold`, {})).statusCode).toBe(201);
    expect((await mgr('POST', `/strata/arrears-cases/${c.id}/hold`, {})).statusCode).toBe(409); // already held
    expect((await mgr('POST', `/strata/arrears-cases/${c.id}/release`)).json().status).toBe('open');
    await q("UPDATE strata.arrears_cases SET status = 'resolved' WHERE id = $1", [c.id]);
    expect((await mgr('POST', `/strata/arrears-cases/${c.id}/hold`, {})).statusCode).toBe(409);
  });
});

describe('FIX-09: payment plans end', () => {
  const plan = (lotId: string, instalments: Array<{ dueDate: string; amountCents: number }>) => mgr('POST', `/strata/lots/${lotId}/payment-plans`, { instalments });
  const pay = (s: { schemeId: string; lotId: string }, cents: number) => h.call('POST', '/strata/payments', { role: 'strata_accountant', headers: { 'idempotency-key': randomUUID() }, body: { schemeId: s.schemeId, lotId: s.lotId, amount: { amountCents: cents }, receivedAt: today } });
  const planRow = async (id: string) => (await q('SELECT status, end_reason, ended_at FROM strata.payment_plans WHERE id = $1', [id])).rows[0];

  it('refuses a second active plan, a past instalment and instalments out of order', async () => {
    const s = await schemeWithOwner('Plan Rules');
    const ok = await plan(s.lotId, [{ dueDate: addDays(today, 7), amountCents: 1_000 }]);
    expect(ok.statusCode, ok.body).toBe(201);
    const second = await plan(s.lotId, [{ dueDate: addDays(today, 7), amountCents: 1_000 }]);
    expect([second.statusCode, second.json().code]).toEqual([409, 'PLAN_ALREADY_ACTIVE']);
    await q("UPDATE strata.payment_plans SET status = 'cancelled' WHERE id = $1", [ok.json().id]);
    expect((await plan(s.lotId, [{ dueDate: addDays(today, -1), amountCents: 1_000 }])).json().errors[0].code).toBe('IN_THE_PAST');
    expect((await plan(s.lotId, [{ dueDate: addDays(today, 9), amountCents: 1_000 }, { dueDate: addDays(today, 8), amountCents: 1_000 }])).json().errors[0].code).toBe('NOT_IN_ORDER');
  });

  it('a missed instalment breaks the plan and escalation resumes; a paid instalment keeps it active', async () => {
    const s = await schemeWithOwner('Plan Breaks');
    const levyId = await levy(s, addDays(today, -20), 60_000);
    await evaluate(s.schemeId);
    expect(Number((await caseOf(s.lotId)).level)).toBe(1);
    const created = await plan(s.lotId, [{ dueDate: addDays(today, 10), amountCents: 30_000 }, { dueDate: addDays(today, 40), amountCents: 30_000 }]);
    const id = created.json().id as string;

    // While the plan is kept the lot is not escalated, even at 40 days.
    await q('UPDATE strata.charges SET due_date = $2 WHERE id = $1', [levyId, addDays(today, -40)]);
    expect((await evaluate(s.schemeId)).json()).toMatchObject({ escalated: 0 });
    expect((await planRow(id)).status).toBe('active');

    // The first instalment falls due and is paid: still active.
    expect((await pay(s, 30_000)).statusCode).toBe(201);
    await q('UPDATE strata.payment_plans SET instalments = $2 WHERE id = $1', [id, JSON.stringify([{ dueDate: addDays(today, -1), amountCents: 30_000 }, { dueDate: addDays(today, 30), amountCents: 30_000 }])]);
    expect((await evaluate(s.schemeId)).json()).toMatchObject({ escalated: 0 });
    expect((await planRow(id)).status).toBe('active');

    // The second falls due unpaid: broken, and the lot escalates to L2 on the same run.
    await q('UPDATE strata.payment_plans SET instalments = $2 WHERE id = $1', [id, JSON.stringify([{ dueDate: addDays(today, -31), amountCents: 30_000 }, { dueDate: addDays(today, -1), amountCents: 30_000 }])]);
    expect((await evaluate(s.schemeId)).json()).toMatchObject({ escalated: 1 });
    const row = await planRow(id);
    expect(row.status).toBe('broken');
    expect(row.end_reason).toContain('missed');
    expect(row.ended_at).not.toBeNull();
    expect(Number((await caseOf(s.lotId)).level)).toBe(2);
    expect((await q("SELECT count(*)::int AS n FROM platform.audit_events WHERE entity_id = $1 AND action = 'strata.payment_plan.broken'", [id])).rows[0].n).toBe(1);
    // A new plan can now be agreed.
    expect((await plan(s.lotId, [{ dueDate: addDays(today, 14), amountCents: 30_000 }])).statusCode).toBe(201);
  });

  it('completes when the lot pays what it owes, and the nightly job does not touch it again', async () => {
    const s = await schemeWithOwner('Plan Completes');
    await levy(s, addDays(today, -20), 40_000);
    const id = (await plan(s.lotId, [{ dueDate: addDays(today, 10), amountCents: 20_000 }, { dueDate: addDays(today, 40), amountCents: 20_000 }])).json().id as string;
    expect((await pay(s, 40_000)).statusCode).toBe(201);
    await h.app.get(ArrearsEscalationJob).run();
    expect((await planRow(id)).status).toBe('completed');
    await h.app.get(ArrearsEscalationJob).run();
    expect((await q("SELECT count(*)::int AS n FROM platform.audit_events WHERE entity_id = $1 AND action LIKE 'strata.payment_plan.%'", [id])).rows[0].n).toBe(2); // created, completed
  });
});

describe('scheme scope and tenant isolation', () => {
  it('a manager scoped to another scheme, or another tenant, cannot read or act on these cases', async () => {
    const s = await schemeWithOwner('Scoped Heights');
    await levy(s, addDays(today, -20), 20_000);
    await evaluate(s.schemeId);
    const c = await caseOf(s.lotId);
    const other = (await mgr('POST', '/strata/schemes', { name: 'Elsewhere', registrationNo: `SP-${Math.floor(10000 + Math.random() * 89999)}`, jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' })).json();
    const scoped = await h.identity([{ role: 'strata_manager', scopeType: 'scheme', scopeId: other.id }]);
    const as = (method: 'GET' | 'POST', url: string, body?: unknown) => h.call(method, url, { token: scoped.token, body, headers: method === 'POST' ? { 'idempotency-key': randomUUID() } : undefined });
    expect((await as('GET', `/strata/schemes/${s.schemeId}/arrears-cases`)).statusCode).toBe(404);
    expect((await as('POST', `/strata/schemes/${s.schemeId}/arrears/evaluate`)).statusCode).toBe(404);
    expect((await as('POST', `/strata/arrears-cases/${c.id}/hold`, {})).statusCode).toBe(404);
    expect((await as('POST', `/strata/arrears-cases/${c.id}/refer`)).statusCode).toBe(404);
    expect((await as('POST', `/strata/lots/${s.lotId}/payment-plans`, { instalments: [{ dueDate: addDays(today, 7), amountCents: 100 }] })).statusCode).toBe(404);
    expect((await as('GET', `/strata/schemes/${other.id}/arrears-cases`)).statusCode).toBe(200); // their own scheme works
    expect((await h.call('POST', `/strata/arrears-cases/${c.id}/hold`, { role: 'strata_manager', tenant: 1, body: {} })).statusCode).toBe(404);
  });
});
