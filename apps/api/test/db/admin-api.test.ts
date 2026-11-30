/**
 * SEC-19: tenant administration API (members, role assignments, deactivate/reactivate, role catalogue, tenant
 * settings, audit log). Before it there was no way to list members, change or revoke a role, or deactivate a member
 * through the API (AUD-01 C-F8). Tenant A -> A allowed, A -> B and B -> A denied for each.
 */
import { type MockInstance, afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { KeycloakAdmin } from '../../src/auth/keycloak-admin';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let logout: MockInstance<KeycloakAdmin['logoutUser']>;

async function membershipOf(userId: string, tenant = 0) {
  const r = await asTenant(h.db, h.tenants[tenant]!, 'SELECT id FROM platform.memberships WHERE user_id = $1', [userId]);
  return r.rows[0]!.id as string;
}
const scheme = (name: string, registrationNo: string) => ({ name, registrationNo, jurisdiction: 'AU-QLD', address: { line1: '1 Test St', suburb: 'Brisbane', state: 'QLD', postcode: '4000', country: 'AU' }, levyFrequency: 'quarterly', firstDueDate: '2026-07-01' });

beforeAll(async () => {
  h = await startHarness({ tenants: 3 });
  logout = vi.spyOn(h.app.get(KeycloakAdmin), 'logoutUser').mockResolvedValue(true);
});
afterAll(async () => h?.close());

describe('SEC-19: members', () => {
  it('a tenant admin lists its own members with roles; another tenant\'s members never appear (A->A, B->A denied)', async () => {
    const adminA = await h.identity([{ role: 'tenant_admin' }]);
    const memberA = await h.identity([{ role: 'strata_manager' }]);
    const memberB = await h.identity([{ role: 'strata_manager' }], 1);
    const listA = await h.call('GET', '/identity/members?limit=100', { token: adminA.token });
    expect(listA.statusCode).toBe(200);
    const idsA = listA.json().data.map((m: { userId: string }) => m.userId);
    expect(idsA).toEqual(expect.arrayContaining([adminA.userId, memberA.userId]));
    expect(idsA).not.toContain(memberB.userId);
    const row = listA.json().data.find((m: { userId: string }) => m.userId === memberA.userId);
    expect(row.roles).toEqual([expect.objectContaining({ role: 'strata_manager', scopeType: 'tenant', scopeId: null })]);

    const adminB = await h.identity([{ role: 'tenant_admin' }], 1);
    const listB = await h.call('GET', '/identity/members?limit=100', { token: adminB.token, tenant: 1 });
    expect(listB.json().data.map((m: { userId: string }) => m.userId)).not.toContain(memberA.userId);
  });

  it('pages with a cursor and filters by q', async () => {
    const admin = await h.identity([{ role: 'tenant_admin' }]);
    const first = await h.call('GET', '/identity/members?limit=1', { token: admin.token });
    expect(first.statusCode).toBe(200);
    expect(first.json().data).toHaveLength(1);
    expect(first.json().hasMore).toBe(true);
    const second = await h.call('GET', `/identity/members?limit=1&cursor=${encodeURIComponent(first.json().nextCursor)}`, { token: admin.token });
    expect(second.json().data[0].membershipId).not.toBe(first.json().data[0].membershipId);
    const email = (await h.db.query('SELECT email FROM platform.users WHERE id = $1', [admin.userId])).rows[0].email as string;
    const byQ = await h.call('GET', `/identity/members?q=${encodeURIComponent(email)}`, { token: admin.token });
    expect(byQ.json().data.map((m: { userId: string }) => m.userId)).toEqual([admin.userId]);
  });

  it('non-admins are refused (403)', async () => {
    const mgr = await h.identity([{ role: 'strata_manager' }]);
    expect((await h.call('GET', '/identity/members', { token: mgr.token })).statusCode).toBe(403);
    expect((await h.call('GET', '/roles', { token: mgr.token })).statusCode).toBe(403);
  });
});

describe('SEC-19: replacing roles', () => {
  it('replaces the set, scoped to a record of this tenant, and the new roles apply on the next request', async () => {
    const admin = await h.identity([{ role: 'tenant_admin' }]);
    const user = await h.identity([{ role: 'strata_manager' }]);
    const s = await h.call('POST', '/strata/schemes', { role: 'strata_manager', body: scheme('Admin API A', 'CTS 91001') });
    expect(s.statusCode).toBe(201);
    expect((await h.call('GET', '/me', { token: user.token })).json().roles).toEqual([expect.objectContaining({ role: 'strata_manager', scopeType: 'tenant' })]);
    const mid = await membershipOf(user.userId);
    const res = await h.call('PUT', `/identity/members/${mid}/roles`, { token: admin.token, body: { roles: [{ role: 'strata_manager', scopeType: 'scheme', scopeId: s.json().id }, { role: 'auditor' }] } });
    expect(res.statusCode).toBe(200);
    expect(res.json().roles).toEqual(expect.arrayContaining([expect.objectContaining({ role: 'strata_manager', scopeType: 'scheme', scopeId: s.json().id, scopeName: 'Admin API A' }), expect.objectContaining({ role: 'auditor', scopeType: 'tenant' })]));
    const me = (await h.call('GET', '/me', { token: user.token })).json();
    expect(me.roles.map((r: { role: string; scopeType: string }) => `${r.role}:${r.scopeType}`).sort()).toEqual(['auditor:tenant', 'strata_manager:scheme']);
    const audit = await h.call('GET', `/audit-events?entityType=membership&entityId=${mid}`, { token: admin.token });
    expect(audit.json().data[0]).toMatchObject({ action: 'identity.member.roles_replaced', actorId: admin.userId });
  });

  it('refuses platform roles (422), scope ids of another tenant (422) and a tenant scope with an id (422)', async () => {
    const admin = await h.identity([{ role: 'tenant_admin' }]);
    const user = await h.identity([{ role: 'owner' }]);
    const mid = await membershipOf(user.userId);
    const other = await h.call('POST', '/strata/schemes', { role: 'strata_manager', tenant: 1, body: scheme('Admin API B', 'CTS 91002') });
    expect(other.statusCode).toBe(201);
    const put = (roles: unknown[]) => h.call('PUT', `/identity/members/${mid}/roles`, { token: admin.token, body: { roles } });
    expect((await put([{ role: 'platform_admin' }])).statusCode).toBe(422);
    const cross = await put([{ role: 'strata_manager', scopeType: 'scheme', scopeId: other.json().id }]);
    expect(cross.statusCode).toBe(422);
    expect(cross.json().errors).toEqual([expect.objectContaining({ path: '/roles/0/scopeId', code: 'NOT_FOUND' })]);
    expect((await put([{ role: 'strata_manager', scopeType: 'tenant', scopeId: other.json().id }])).statusCode).toBe(422);
    expect((await put([{ role: 'strata_manager', scopeType: 'scheme' }])).statusCode).toBe(422);
  });

  it('another tenant\'s membership is 404 (A->B denied); you cannot change your own roles (403)', async () => {
    const adminA = await h.identity([{ role: 'tenant_admin' }]);
    const userB = await h.identity([{ role: 'owner' }], 1);
    const midB = await membershipOf(userB.userId, 1);
    expect((await h.call('PUT', `/identity/members/${midB}/roles`, { token: adminA.token, body: { roles: [{ role: 'auditor' }] } })).statusCode).toBe(404);
    expect((await h.call('GET', `/identity/members/${midB}`, { token: adminA.token })).statusCode).toBe(404);
    expect((await h.call('POST', `/identity/members/${midB}/deactivate`, { token: adminA.token })).statusCode).toBe(404);
    const self = await membershipOf(adminA.userId);
    expect((await h.call('PUT', `/identity/members/${self}/roles`, { token: adminA.token, body: { roles: [{ role: 'auditor' }] } })).statusCode).toBe(403);
  });

  it('the tenant always keeps an active tenant-wide tenant_admin (409 LAST_TENANT_ADMIN)', async () => {
    // Tenant 2 has exactly two admins. A's own admin row is then removed directly, while A's roles are still cached
    // (the race this guard exists for): demoting or deactivating B would leave no active admin.
    const a = await h.identity([{ role: 'tenant_admin' }], 2);
    const b = await h.identity([{ role: 'tenant_admin' }], 2);
    expect((await h.call('GET', '/identity/members', { token: a.token, tenant: 2 })).statusCode).toBe(200); // caches A
    const midA = await membershipOf(a.userId, 2);
    const midB = await membershipOf(b.userId, 2);
    await asTenant(h.db, h.tenants[2]!, "DELETE FROM platform.role_assignments WHERE membership_id = $1 AND role = 'tenant_admin'", [midA]);
    const demote = await h.call('PUT', `/identity/members/${midB}/roles`, { token: a.token, tenant: 2, body: { roles: [{ role: 'auditor' }] } });
    expect(demote.statusCode).toBe(409);
    expect(demote.json().code).toBe('LAST_TENANT_ADMIN');
    expect((await h.call('POST', `/identity/members/${midB}/deactivate`, { token: a.token, tenant: 2 })).statusCode).toBe(409);
  });
});

describe('SEC-19: deactivate and reactivate', () => {
  it('deactivation revokes sessions, refuses the user at once, and reactivation restores access; not yourself', async () => {
    const admin = await h.identity([{ role: 'tenant_admin' }]);
    const user = await h.identity([{ role: 'strata_manager' }]);
    expect((await h.call('GET', '/me', { token: user.token })).statusCode).toBe(200);
    const mid = await membershipOf(user.userId);
    logout.mockClear();
    const off = await h.call('POST', `/identity/members/${mid}/deactivate`, { token: admin.token });
    expect(off.statusCode).toBe(200);
    expect(off.json().status).toBe('deactivated');
    expect(logout).toHaveBeenCalledTimes(1);
    expect((await h.call('GET', '/me', { token: user.token })).statusCode).toBe(401);
    const audit = await asTenant(h.db, h.tenants[0]!, "SELECT metadata FROM platform.sessions_audit WHERE user_id = $1 AND action = 'logout' ORDER BY created_at DESC LIMIT 1", [user.userId]);
    expect(audit.rows[0].metadata).toMatchObject({ reason: 'membership_deactivated', by: admin.userId });
    const on = await h.call('POST', `/identity/members/${mid}/reactivate`, { token: admin.token });
    expect(on.json().status).toBe('active');
    expect((await h.call('GET', '/me', { token: user.token })).statusCode).toBe(200);
    expect((await h.call('POST', `/identity/members/${await membershipOf(admin.userId)}/deactivate`, { token: admin.token })).statusCode).toBe(403);
  });

  it('accepting a new invite does not reactivate a deactivated membership (409 MEMBERSHIP_DEACTIVATED)', async () => {
    const admin = await h.identity([{ role: 'tenant_admin' }]);
    const user = await h.identity([{ role: 'owner' }]);
    const mid = await membershipOf(user.userId);
    expect((await h.call('POST', `/identity/members/${mid}/deactivate`, { token: admin.token })).statusCode).toBe(200);
    const u = (await h.db.query('SELECT email, name FROM platform.users WHERE id = $1', [user.userId])).rows[0];
    const inv = await h.call('POST', '/identity/invites', { token: admin.token, body: { email: u.email, name: u.name, roles: [{ role: 'owner' }] } });
    expect(inv.statusCode).toBe(201);
    const acc = await h.call('POST', '/identity/invites/accept', { body: { token: inv.json().token } });
    expect(acc.statusCode).toBe(409);
    expect(acc.json().code).toBe('MEMBERSHIP_DEACTIVATED');
  });
});

describe('SEC-19: role catalogue, tenant settings, audit log', () => {
  it('lists tenant roles with permissions and never platform_admin', async () => {
    const admin = await h.identity([{ role: 'tenant_admin' }]);
    const r = await h.call('GET', '/roles', { token: admin.token });
    expect(r.statusCode).toBe(200);
    const roles = r.json().data.map((x: { role: string }) => x.role);
    expect(roles).toContain('strata_manager');
    expect(roles).not.toContain('platform_admin');
    expect(r.json().data.find((x: { role: string }) => x.role === 'tenant_admin').permissions).toEqual(expect.arrayContaining([expect.objectContaining({ key: 'platform.user.manage', access: 'full' })]));
  });

  it('reads and changes only its own tenant\'s settings; read-only fields and bad values are refused (422)', async () => {
    const adminA = await h.identity([{ role: 'tenant_admin' }]);
    const adminB = await h.identity([{ role: 'tenant_admin' }], 1);
    const before = (await h.call('GET', '/tenant/settings', { token: adminB.token, tenant: 1 })).json();
    const patch = await h.call('PATCH', '/tenant/settings', { token: adminA.token, body: { name: 'Renamed A', timezone: 'Australia/Sydney', branding: { primaryColour: '#1F3A5F' } } });
    expect(patch.statusCode).toBe(200);
    expect(patch.json()).toMatchObject({ id: h.tenants[0], name: 'Renamed A', timezone: 'Australia/Sydney', branding: { primaryColour: '#1F3A5F', logoDocumentId: null } });
    expect((await h.call('GET', '/tenant/settings', { token: adminB.token, tenant: 1 })).json()).toEqual(before);
    expect((await h.call('PATCH', '/tenant/settings', { token: adminA.token, body: { currency: 'USD' } })).statusCode).toBe(422);
    expect((await h.call('PATCH', '/tenant/settings', { token: adminA.token, body: { timezone: 'Mars/Olympus' } })).statusCode).toBe(422);
    expect((await h.call('PATCH', '/tenant/settings', { token: adminA.token, body: { branding: { primaryColour: 'red' } } })).statusCode).toBe(422);
    const mgr = await h.identity([{ role: 'strata_manager' }]);
    expect((await h.call('GET', '/tenant/settings', { token: mgr.token })).statusCode).toBe(403);
  });

  it('the audit log shows this tenant\'s events only, filtered and dated; auditors read it, owners do not', async () => {
    const adminA = await h.identity([{ role: 'tenant_admin' }]);
    await h.call('PATCH', '/tenant/settings', { token: adminA.token, body: { locale: 'en-AU' } });
    const a = await h.call('GET', '/audit-events?entityType=tenant&limit=5', { token: adminA.token });
    expect(a.statusCode).toBe(200);
    expect(a.json().data[0]).toMatchObject({ action: 'tenant.settings.updated', entityType: 'tenant', entityId: h.tenants[0], actorType: 'user' });
    const adminB = await h.identity([{ role: 'tenant_admin' }], 1);
    const b = await h.call('GET', `/audit-events?entityType=tenant&entityId=${h.tenants[0]}`, { token: adminB.token, tenant: 1 });
    expect(b.statusCode).toBe(200);
    expect(b.json().data).toEqual([]);
    const auditor = await h.identity([{ role: 'auditor' }]);
    expect((await h.call('GET', '/audit-events?limit=1', { token: auditor.token })).statusCode).toBe(200);
    const owner = await h.identity([{ role: 'owner' }]);
    expect((await h.call('GET', '/audit-events', { token: owner.token })).statusCode).toBe(403);
    expect((await h.call('GET', '/audit-events?from=2026-12-01T00:00:00Z&to=2026-11-01T00:00:00Z', { token: adminA.token })).statusCode).toBe(422);
    const future = await h.call('GET', '/audit-events?from=2999-01-01T00:00:00Z', { token: adminA.token });
    expect(future.json().data).toEqual([]);
  });
});
