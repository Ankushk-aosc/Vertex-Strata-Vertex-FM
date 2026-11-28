/**
 * BRD SF-14 follow-up (approvals engine): invoices and works quotes above the committee threshold route to the scheme's
 * committee (approver_scope { roles: ['committee_member'], scopeType: 'scheme', scopeId }). RBAC.md grants
 * strata.invoice.approve to committee members as "scheme, routed". The engine let any tenant-wide assignment cover every
 * scope, so a committee member with the default tenant-wide role was an approver for every scheme in the tenant:
 * it listed, opened, approved and was notified about other schemes' committee approvals.
 * Now a tenant-wide committee_member assignment covers a scheme's request only when the user holds a current committee
 * membership of that scheme (through their contact), in deciding, in the visible list and in the notification.
 * Scheme-scoped committee members and staff are unchanged (approvals.test.ts RBAC-N16). Tenant isolation A → B, B → A.
 * The other-scheme cases failed on the earlier code.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApprovalsService, type ApproverScope } from '../../src/common/approvals/approvals.service';
import { TenantTransaction } from '../../src/core/database';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let approvals: ApprovalsService;
let tenantTx: TenantTransaction;
let schemeA: string;
let schemeB: string;
let member: { userId: string; token: string; contactId: string };

const q = (text: string, params: unknown[], tenant = 0) => asTenant(h.db, h.tenants[tenant]!, text, params);
const committeeOf = (schemeId: string): ApproverScope => ({ roles: ['committee_member'], scopeType: 'scheme', scopeId: schemeId });
const request = (scope: ApproverScope, title: string, tenant = 0) =>
  tenantTx.run(() => approvals.request({ subjectType: 'supplier_invoice', subjectId: randomUUID(), amountCents: 600_000, title, approverScope: scope }), { tenantId: h.tenants[tenant] });
const decide = (token: string, id: string) => h.call('POST', `/approvals/${id}/decision`, { token, body: { decision: 'approve' } });
const visible = async (token: string, mine = false) => (await h.call('GET', `/approvals?status=pending${mine ? '&mine=true' : ''}`, { token })).json().data.map((x: { id: string }) => x.id) as string[];
const notified = async (approvalId: string, tenant = 0) =>
  (await q("SELECT payload FROM platform.outbox_events WHERE type = 'approval.requested' AND payload->>'approvalId' = $1", [approvalId], tenant)).rows[0].payload.approverUserIds as string[];

/** A tenant-wide committee member (the default assignment) linked to a new contact. */
async function tenantWideMember(first: string, tenant = 0) {
  const c = await h.call('POST', '/contacts', { role: 'strata_manager', tenant, body: { kind: 'person', firstName: first, lastName: 'Committee' } });
  expect(c.statusCode, c.body).toBe(201);
  const u = await h.identity([{ role: 'committee_member' }], tenant);
  await q('UPDATE platform.contacts SET user_id = $1 WHERE id = $2', [u.userId, c.json().id], tenant);
  return { ...u, contactId: c.json().id as string };
}
const sitOn = (contactId: string, schemeId: string, tenant = 0, validTo: string | null = null) =>
  q('INSERT INTO strata.committee_memberships (id, tenant_id, scheme_id, contact_id, position, valid_from, valid_to) VALUES ($1, $2, $3, $4, $5, $6, $7)', [randomUUID(), h.tenants[tenant], schemeId, contactId, 'treasurer', '2020-01-01', validTo], tenant);

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  approvals = h.app.get(ApprovalsService);
  tenantTx = h.app.get(TenantTransaction);
  const mk = async (name: string, tenant = 0) => {
    const res = await h.call('POST', '/strata/schemes', { role: 'tenant_admin', tenant, body: { name, registrationNo: `SP-${Math.floor(10000 + Math.random() * 89999)}`, jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-07-01' } });
    expect(res.statusCode, res.body).toBe(201);
    return res.json().id as string;
  };
  schemeA = await mk('Committee A');
  schemeB = await mk('Committee B');
  member = await tenantWideMember('Cara');
  await sitOn(member.contactId, schemeA);
});
afterAll(async () => h?.close());

describe('SF-14 follow-up: committee approvals stay within the committee', () => {
  it("a tenant-wide committee member decides its committee's scheme but not another scheme's request", async () => {
    const mine = await request(committeeOf(schemeA), 'A roof');
    const theirs = await request(committeeOf(schemeB), 'B pool');
    expect((await h.call('GET', `/approvals/${theirs.id}`, { token: member.token })).statusCode).toBe(404);
    expect((await decide(member.token, theirs.id)).statusCode).toBe(404);
    expect((await q('SELECT status FROM common.approval_requests WHERE id = $1', [theirs.id])).rows[0].status).toBe('pending');
    const ok = await decide(member.token, mine.id);
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json().status).toBe('approved');
  });

  it("it lists and is notified about its committee's requests only", async () => {
    const mine = await request(committeeOf(schemeA), 'A lift');
    const theirs = await request(committeeOf(schemeB), 'B gate');
    for (const list of [await visible(member.token), await visible(member.token, true)]) {
      expect(list).toContain(mine.id);
      expect(list).not.toContain(theirs.id);
    }
    expect(await notified(mine.id)).toContain(member.userId);
    expect(await notified(theirs.id)).not.toContain(member.userId);
  });

  it('a tenant-wide committee member on no committee, or whose membership has ended, is an approver for nothing', async () => {
    const none = await tenantWideMember('Nell');
    const ended = await tenantWideMember('Ed');
    await sitOn(ended.contactId, schemeA, 0, '2021-01-01');
    const a = await request(committeeOf(schemeA), 'A paint');
    for (const who of [none, ended]) {
      expect(await visible(who.token)).not.toContain(a.id);
      expect((await decide(who.token, a.id)).statusCode).toBe(404);
      expect(await notified(a.id)).not.toContain(who.userId);
    }
  });

  it('scheme-scoped committee members and staff are unchanged', async () => {
    const scoped = await h.identity([{ role: 'committee_member', scopeType: 'scheme', scopeId: schemeB }]);
    const b = await request(committeeOf(schemeB), 'B fence');
    expect(await notified(b.id)).toContain(scoped.userId);
    expect((await decide(scoped.token, b.id)).json().status).toBe('approved');
    const manager = await h.identity([{ role: 'strata_manager' }]);
    const m = await request({ roles: ['strata_manager'], scopeType: 'scheme', scopeId: schemeB }, 'B small');
    expect((await decide(manager.token, m.id)).json().status).toBe('approved');
  });

  it('tenants never reach each other', async () => {
    const schemeOther = (await h.call('POST', '/strata/schemes', { role: 'tenant_admin', tenant: 1, body: { name: 'Other', registrationNo: 'SP-55555', jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-07-01' } })).json().id as string;
    const other = await request(committeeOf(schemeOther), 'Other tenant', 1);
    expect((await h.call('GET', `/approvals/${other.id}`, { token: member.token })).statusCode).toBe(404); // A → B
    const memberB = await tenantWideMember('Bea', 1);
    await sitOn(memberB.contactId, schemeOther, 1);
    const a = await request(committeeOf(schemeA), 'A only');
    expect((await h.call('GET', `/approvals/${a.id}`, { token: memberB.token })).statusCode).toBe(404); // B → A
    expect((await decide(memberB.token, other.id)).json().status).toBe('approved'); // B → B
  });
});
