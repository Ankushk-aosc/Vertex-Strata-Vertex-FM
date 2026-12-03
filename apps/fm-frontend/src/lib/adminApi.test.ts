// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { auditCsv, changedFields, createInvite, deactivateMember, fetchAiUsage, fetchAuditEvents, fetchMembers, inviteRoles, inviteState, replaceMemberRoles, roleInputsOf, usdText } from './adminApi';
import { ApiProblemError } from './apiClient';

beforeEach(() => {
  window.__VERTEX_CONFIG__ = { apiBaseUrl: 'http://api.test/api/v1' };
});
afterEach(() => vi.restoreAllMocks());
const reply = (body: unknown, status = 200) => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(body), { status }));

describe('tenant admin API (members, roles, invites, audit, AI usage)', () => {
  it('lists members with a search and status filter', async () => {
    const f = reply({ data: [], nextCursor: null });
    await fetchMembers({ q: 'ann', status: 'active' });
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/identity/members?limit=100&q=ann&status=active');
  });

  it('replaces roles with PUT and keeps only the fields the API accepts', async () => {
    const f = reply({ membershipId: 'm1' });
    const roles = roleInputsOf([
      { id: 'x', role: 'fm_manager', scopeType: 'tenant', scopeId: null, scopeName: null, approvalLimitCents: null },
      { id: 'y', role: 'fm_client', scopeType: 'client', scopeId: 'c1', scopeName: 'Acme', approvalLimitCents: 5000 },
    ]);
    await replaceMemberRoles('m1', roles);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('http://api.test/api/v1/identity/members/m1/roles');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(String(init?.body))).toEqual({ roles: [{ role: 'fm_manager', scopeType: 'tenant' }, { role: 'fm_client', scopeType: 'client', scopeId: 'c1', approvalLimitCents: 5000 }] });
  });

  it('turns a refused role change into a problem error', async () => {
    reply({ detail: 'You cannot change the roles of yourself' }, 403);
    await expect(replaceMemberRoles('m1', [])).rejects.toMatchObject({ status: 403, detail: 'You cannot change the roles of yourself' });
    await expect(replaceMemberRoles('m1', [])).rejects.toBeInstanceOf(ApiProblemError);
  });

  it('deactivates and invites', async () => {
    const f = reply({});
    await deactivateMember('m2');
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/identity/members/m2/deactivate');
    await createInvite({ email: 'a@b.test', name: 'A', roles: [{ role: 'technician', scopeType: 'tenant' }] });
    expect(JSON.parse(String(f.mock.calls[1][1]?.body))).toEqual({ email: 'a@b.test', name: 'A', roles: [{ role: 'technician', scopeType: 'tenant' }] });
  });

  it('reads invite roles stored as JSON text and works out the state', () => {
    const base = { id: 'i', email: 'e', name: 'n', createdAt: '2026-01-01T00:00:00Z' };
    expect(inviteRoles({ ...base, roles: '[{"role":"auditor","scopeType":"tenant"}]', expiresAt: '2026-01-02T00:00:00Z', acceptedAt: null })).toEqual([{ role: 'auditor', scopeType: 'tenant' }]);
    const now = Date.parse('2026-01-03T00:00:00Z');
    expect(inviteState({ ...base, roles: [], expiresAt: '2026-01-02T00:00:00Z', acceptedAt: null }, now)).toBe('expired');
    expect(inviteState({ ...base, roles: [], expiresAt: '2026-01-02T00:00:00Z', acceptedAt: '2026-01-01T05:00:00Z' }, now)).toBe('accepted');
  });

  it('filters audit events by action and describes changes', async () => {
    const f = reply({ data: [], nextCursor: null });
    await fetchAuditEvents({ action: 'identity.invite.create' });
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/audit-events?limit=100&action=identity.invite.create');
    expect(changedFields({ status: 'active', name: 'A' }, { status: 'deactivated', name: 'A' })).toBe('status: active → deactivated');
    const csv = auditCsv([{ id: '1', occurredAt: 't', actorType: 'user', actorId: 'u', actorEmail: 'a@b', action: 'x "y"', entityType: null, entityId: null, before: null, after: null, traceId: null }]);
    expect(csv.split('\r\n')[1]).toBe('"1","t","user","a@b","x ""y""","","",""');
  });

  it('reads AI usage and formats micro-dollars', async () => {
    reply({ items: [{ month: '2026-11-01', inputTokens: 10, outputTokens: 5, costMicroUsd: 1_234_567 }] });
    expect(await fetchAiUsage()).toHaveLength(1);
    expect(usdText(1_234_567)).toContain('1.23');
  });
});
