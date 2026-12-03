// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInvite, fetchAuditEvents, fetchInvites, fetchMembers, replaceMemberRoles, roleText, setMemberActive, settingsDiff, updateTenantSettings, withTenantRoles, type RoleAssignment, type TenantSettings } from './adminApi';

const ok = (body: unknown, status = 200) => () => Promise.resolve(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
afterEach(() => vi.restoreAllMocks());

describe('tenant administration API', () => {
  it('lists members with search and status, leaving blanks out', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(ok({ data: [], nextCursor: null, hasMore: false }));
    await fetchMembers({ q: '  ann ', status: 'active' });
    await fetchMembers({ q: '   ' });
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/identity/members?limit=100&q=ann&status=active');
    expect(f.mock.calls[1][0]).toBe('http://api.test/api/v1/identity/members?limit=100');
  });

  it('replaces roles with only the keys the API schema allows', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(ok({}));
    await replaceMemberRoles('m1', [
      { id: 'x', role: 'strata_manager', scopeType: 'tenant', scopeId: null, scopeName: null, approvalLimitCents: null },
      { role: 'committee_member', scopeType: 'scheme', scopeId: 's1', approvalLimitCents: 5000 },
    ]);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('http://api.test/api/v1/identity/members/m1/roles');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(String(init?.body))).toEqual({ roles: [{ role: 'strata_manager', scopeType: 'tenant' }, { role: 'committee_member', scopeType: 'scheme', scopeId: 's1', approvalLimitCents: 5000 }] });
  });

  it('deactivates and reactivates through their own routes', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(ok({}));
    await setMemberActive('m1', false);
    await setMemberActive('m1', true);
    expect(f.mock.calls.map((c) => [c[0], c[1]?.method])).toEqual([
      ['http://api.test/api/v1/identity/members/m1/deactivate', 'POST'],
      ['http://api.test/api/v1/identity/members/m1/reactivate', 'POST'],
    ]);
  });

  it('invites with tenant-wide roles and reads the invite list', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation((input) =>
      Promise.resolve(String(input).endsWith('/identity/invites') && f.mock.calls.length > 1 ? new Response(JSON.stringify({ items: [{ id: 'i1' }] })) : new Response(JSON.stringify({ id: 'i1' }), { status: 201 }))
    );
    await createInvite({ email: ' a@b.test ', name: ' Ann ', roles: ['auditor'] });
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({ email: 'a@b.test', name: 'Ann', roles: [{ role: 'auditor', scopeType: 'tenant' }] });
    expect(await fetchInvites()).toEqual([{ id: 'i1' }]);
  });

  it('surfaces the API refusal (e.g. the last tenant admin) as an error', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(ok({ code: 'LAST_TENANT_ADMIN', detail: 'The organisation must keep at least one active tenant administrator' }, 409));
    await expect(setMemberActive('m1', false)).rejects.toMatchObject({ status: 409, message: 'The organisation must keep at least one active tenant administrator' });
  });

  it('patches only the settings that changed', async () => {
    const s: TenantSettings = { id: 't', name: 'Acme', slug: 'acme', products: null, currency: 'AUD', timezone: 'Australia/Sydney', locale: 'en-AU', jurisdiction: 'NSW', status: 'active', branding: { primaryColour: null, logoDocumentId: null }, sso: { configured: false }, updatedAt: '' };
    expect(settingsDiff(s, { name: 'Acme', timezone: 'Australia/Sydney', locale: 'en-AU', primaryColour: '' })).toEqual({});
    expect(settingsDiff(s, { name: ' Acme 2 ', timezone: 'Australia/Sydney', locale: 'en-AU', primaryColour: '#112233' })).toEqual({ name: 'Acme 2', branding: { primaryColour: '#112233' } });
    expect(settingsDiff({ ...s, branding: { primaryColour: '#112233', logoDocumentId: null } }, { name: 'Acme', timezone: 'Australia/Sydney', locale: 'en-AU', primaryColour: '' })).toEqual({ branding: { primaryColour: null } });
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(ok(s));
    await updateTenantSettings({ locale: 'en-NZ' });
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/tenant/settings');
    expect(f.mock.calls[0][1]?.method).toBe('PATCH');
  });

  it('pages the audit log with an action filter', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(ok({ data: [], nextCursor: null, hasMore: false }));
    await fetchAuditEvents({ action: 'tenant.settings.updated', cursor: 'c1' });
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/audit-events?limit=50&action=tenant.settings.updated&cursor=c1');
  });

  it('keeps scoped roles when the tenant-wide set is replaced, and names roles for the screen', () => {
    const current: RoleAssignment[] = [
      { role: 'owner', scopeType: 'lot', scopeId: 'l1', scopeName: '3', approvalLimitCents: null },
      { role: 'strata_manager', scopeType: 'tenant', scopeId: null, approvalLimitCents: 100 },
    ];
    expect(withTenantRoles(current, ['strata_manager', 'auditor'])).toEqual([
      { role: 'strata_manager', scopeType: 'tenant', scopeId: null, approvalLimitCents: 100 },
      { role: 'auditor', scopeType: 'tenant', scopeId: null, approvalLimitCents: null },
      { role: 'owner', scopeType: 'lot', scopeId: 'l1', scopeName: '3', approvalLimitCents: null },
    ]);
    expect(roleText(current[0], { owner: 'Owner' })).toBe('Owner (lot: 3)');
    expect(roleText(current[1])).toBe('strata manager');
  });
});
