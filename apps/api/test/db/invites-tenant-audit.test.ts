/**
 * BACKEND_AUDIT B13: invites are emailed by the worker, once, with a link whose token is derived (never stored).
 * BACKEND_AUDIT B14: a tenant change and its audit entry commit together; if the audit write fails, nothing changes.
 */
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { type MockInstance, afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { inviteToken, inviteTokenHash } from '../../src/auth/invite-token';
import { loadConfig } from '../../src/config';
import { AuditService } from '../../src/events/audit.service';
import { ChannelSenders } from '../../src/platform/notifications/channels';
import { InviteEmailConsumer } from '../../src/platform/notifications/invite-email.consumer';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let email: MockInstance<ChannelSenders['email']>;
const masterKey = () => loadConfig().LOCAL_MASTER_KEY;

beforeAll(async () => {
  h = await startHarness({ tenants: 1 });
  email = vi.spyOn(h.app.get(ChannelSenders), 'email').mockResolvedValue({ providerId: 'mail_ok' });
});
afterAll(async () => {
  vi.restoreAllMocks();
  await h?.close();
});

async function createInvite(emailAddress: string) {
  const res = await h.call('POST', '/identity/invites', { role: 'tenant_admin', body: { email: emailAddress, name: 'Pat Invitee', roles: [{ role: 'strata_manager', scopeType: 'tenant' }] } });
  expect(res.statusCode).toBe(201);
  return res.json() as { id: string; token: string; expiresAt: string };
}

async function inviteEvent(inviteId: string) {
  const ev = (await asTenant(h.db, h.tenants[0]!, "SELECT id, payload FROM platform.outbox_events WHERE type = 'identity.invite.created' AND payload->>'inviteId' = $1", [inviteId])).rows[0];
  expect(ev).toBeTruthy();
  return { id: ev.id, type: 'identity.invite.created', version: 1, tenant_id: h.tenants[0]!, occurred_at: new Date().toISOString(), subject: null, data: ev.payload, trace_id: null };
}

describe('BACKEND_AUDIT B13: invite emails', () => {
  it('the token is derived from the invite id; the database keeps only its hash; the event carries no token', async () => {
    const inv = await createInvite('derived@example.test');
    expect(inv.token).toBe(inviteToken(masterKey(), inv.id));
    const row = (await asTenant(h.db, h.tenants[0]!, 'SELECT token_hash FROM platform.user_invites WHERE id = $1', [inv.id])).rows[0];
    expect(row.token_hash).toBe(inviteTokenHash(inv.token));
    const ev = await inviteEvent(inv.id);
    expect(JSON.stringify(ev.data)).not.toContain(inv.token);
  });

  it('the worker emails the invited address once, with a working accept link, and audits the send without the token', async () => {
    email.mockClear();
    const inv = await createInvite('pat@example.test');
    const consumer = h.app.get(InviteEmailConsumer);
    const envelope = await inviteEvent(inv.id);
    expect(await consumer.process(envelope)).toBe(true);
    expect(await consumer.process(envelope)).toBe(false); // duplicate delivery: no second email

    expect(email).toHaveBeenCalledTimes(1);
    const msg = email.mock.calls[0]![0];
    expect(msg.to).toBe('pat@example.test');
    expect(msg.subject).toMatch(/You're invited to .+ on Vertex/);
    const link = /https?:\/\/\S+\/invite\/accept\?token=(\S+)/.exec(msg.text);
    expect(link).toBeTruthy();
    expect(decodeURIComponent(link![1]!)).toBe(inv.token);

    const audit = (await asTenant(h.db, h.tenants[0]!, "SELECT after FROM platform.audit_events WHERE action = 'identity.invite.sent' AND entity_id = $1", [inv.id])).rows;
    expect(audit).toHaveLength(1);
    expect(audit[0].after).toMatchObject({ email: 'pat@example.test', channel: 'email', providerId: 'mail_ok' });
    expect(JSON.stringify(audit[0].after)).not.toContain(inv.token);

    // The emailed link's token accepts the invite.
    const accepted = await h.call('POST', '/identity/invites/accept', { body: { token: decodeURIComponent(link![1]!) } });
    expect(accepted.statusCode).toBe(200);
  });

  it('does not email an invite that was already accepted', async () => {
    email.mockClear();
    const inv = await createInvite('early@example.test');
    expect((await h.call('POST', '/identity/invites/accept', { body: { token: inv.token } })).statusCode).toBe(200);
    expect(await h.app.get(InviteEmailConsumer).process(await inviteEvent(inv.id))).toBe(true);
    expect(email).not.toHaveBeenCalled();
  });

  it('a failed send leaves no processed mark, so the event is retried', async () => {
    email.mockClear();
    const inv = await createInvite('retry@example.test');
    const envelope = await inviteEvent(inv.id);
    email.mockRejectedValueOnce(new Error('SMTP 421 try later'));
    await expect(h.app.get(InviteEmailConsumer).process(envelope)).rejects.toThrow(/421/);
    expect(await h.app.get(InviteEmailConsumer).process(envelope)).toBe(true);
    expect(email).toHaveBeenCalledTimes(2);
  });
});

describe('BACKEND_AUDIT B14: tenant changes and their audit entries commit together', () => {
  it('when the audit write fails, the tenant update and transition are rolled back', async () => {
    const tid = h.tenants[0]!;
    const before = (await h.db.query('SELECT timezone, status FROM platform.tenants WHERE id = $1', [tid])).rows[0];
    const audit = vi.spyOn((h.app as NestFastifyApplication).get(AuditService), 'record').mockRejectedValue(new Error('audit store unavailable'));
    try {
      const upd = await h.call('PATCH', `/platform/tenants/${tid}`, { role: 'platform_admin', body: { timezone: before.timezone === 'Australia/Perth' ? 'Australia/Darwin' : 'Australia/Perth' } });
      expect(upd.statusCode).toBe(500);
      const tr = await h.call('POST', `/platform/tenants/${tid}/transitions`, { role: 'platform_admin', body: { to: 'suspended' } });
      expect(tr.statusCode).toBe(500);
    } finally {
      audit.mockRestore();
    }
    const after = (await h.db.query('SELECT timezone, status FROM platform.tenants WHERE id = $1', [tid])).rows[0];
    expect(after).toEqual(before);

    // With the audit store working, the same update commits with exactly one audit entry.
    const ok = await h.call('PATCH', `/platform/tenants/${tid}`, { role: 'platform_admin', body: { timezone: 'Australia/Perth' } });
    expect(ok.statusCode).toBe(200);
    const entries = (await asTenant(h.db, tid, "SELECT count(*)::int AS n FROM platform.audit_events WHERE action = 'platform.tenant.update' AND entity_id = $1", [tid])).rows[0].n;
    expect(entries).toBe(1);
  });
});
