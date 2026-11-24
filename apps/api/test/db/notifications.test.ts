/**
 * VX-009 acceptance (docs/12-testing/NOTIFICATION_AND_WEBHOOK_TESTS.md):
 *  NOT-02 preferred SMS fails → email fallback (3 attempts each) · NOT-03 statutory notice ignores marketing opt-out ·
 *  NOT-05 assignment notifies the technician (event → consumer, once even if delivered twice) ·
 *  NOT-10 the SSE stream reports a new unread notification within 2 s · inbox is the caller's own, per tenant ·
 *  minimal tasks API (own vs full).
 * Channels are spied: no real email/SMS leaves the test (the SMTP client has its own protocol test).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { TenantTransaction } from '../../src/core/database';
import { toEnvelope } from '../../src/events/relay';
import { ChannelSenders } from '../../src/platform/notifications/channels';
import { NotificationsConsumer } from '../../src/platform/notifications/notifications.consumer';
import { NotificationsService } from '../../src/platform/notifications/notifications.service';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let senders: ChannelSenders;
let service: NotificationsService;
let tenantTx: TenantTransaction;
const run = <T>(fn: () => Promise<T>, tenant = 0) => tenantTx.run(fn, { tenantId: h.tenants[tenant] });

async function contact(prefs: { channelOrder?: string[]; optOuts?: string[] }, extra: { userId?: string } = {}) {
  const id = randomUUID();
  const t = h.tenants[0]!;
  await asTenant(h.db, t, "INSERT INTO platform.contacts (id, tenant_id, kind, first_name, email, phone, user_id) VALUES ($1, $2, 'person', 'Olive', $3, '+61400000001', $4)", [id, t, `olive-${id.slice(0, 6)}@example.test`, extra.userId ?? null]);
  await asTenant(h.db, t, 'INSERT INTO platform.contact_preferences (contact_id, tenant_id, channel_order, opt_outs) VALUES ($1, $2, $3, $4)', [id, t, prefs.channelOrder ?? ['email', 'in_app'], prefs.optOuts ?? []]);
  return id;
}

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  senders = h.app.get(ChannelSenders);
  service = h.app.get(NotificationsService);
  tenantTx = h.app.get(TenantTransaction);
});
afterAll(async () => h?.close());

describe('delivery rules', () => {
  it('NOT-02: a contact preferring SMS gets SMS; when SMS fails (3 attempts) email is the fallback', async () => {
    const sms = vi.spyOn(senders, 'sms').mockResolvedValue({ providerId: 'sms_ok' });
    const email = vi.spyOn(senders, 'email').mockResolvedValue({ providerId: 'mail_ok' });
    const c = await contact({ channelOrder: ['sms', 'email'] });
    const ok = await run(() => service.notify({ contactId: c, templateKey: 'generic', data: { title: 'Hello', body: 'World' } }));
    expect(ok.map((r) => `${r.channel}:${r.status}`)).toEqual(['sms:sent']);
    expect(email).not.toHaveBeenCalled();

    sms.mockReset().mockRejectedValue(new Error('SMS provider returned 502'));
    const fallback = await run(() => service.notify({ contactId: c, templateKey: 'generic', data: { title: 'Hello', body: 'Again' } }));
    expect(fallback).toMatchObject([
      { channel: 'sms', status: 'failed', attempts: 3 },
      { channel: 'email', status: 'sent', attempts: 1 },
    ]);
    expect(sms).toHaveBeenCalledTimes(3);
    expect(email).toHaveBeenCalledWith(expect.objectContaining({ subject: 'Hello', text: 'Again' }));
    vi.restoreAllMocks();
  });

  it('NOT-03: a statutory notice is sent even when the contact opted out of marketing; marketing is not', async () => {
    const email = vi.spyOn(senders, 'email').mockResolvedValue({ providerId: 'mail_ok' });
    const c = await contact({ optOuts: ['marketing'] });
    expect(await run(() => service.notify({ contactId: c, templateKey: 'generic', category: 'marketing', data: { title: 'Newsletter', body: '…' } }))).toEqual([]);
    const statutory = await run(() => service.notify({ contactId: c, templateKey: 'statutory.notice', category: 'statutory', data: { title: 'AGM notice', body: 'The AGM is on 1 Dec.' } }));
    expect(statutory.map((r) => `${r.channel}:${r.status}`)).toEqual(['email:sent']);
    expect(email).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });
});

describe('in-app inbox', () => {
  it('lists only the caller’s notifications, counts unread, marks read; others get 404', async () => {
    vi.spyOn(senders, 'email').mockResolvedValue({ providerId: 'mail_ok' });
    const alice = await h.identity([{ role: 'fm_coordinator' }]);
    const bob = await h.identity([{ role: 'fm_coordinator' }]);
    await run(() => service.notify({ userId: alice.userId, templateKey: 'fm.workorder.completed', data: { number: 'WO-000042' } }));
    const inbox = (await h.call('GET', '/notifications', { token: alice.token })).json();
    expect(inbox.unread).toBe(1);
    expect(inbox.data[0]).toMatchObject({ channel: 'in_app', title: 'WO-000042 completed', read: false });
    expect((await h.call('GET', '/notifications', { token: bob.token })).json().data).toEqual([]);
    expect((await h.call('POST', `/notifications/${inbox.data[0].id}/read`, { token: bob.token })).statusCode).toBe(404);
    expect((await h.call('POST', `/notifications/${inbox.data[0].id}/read`, { token: alice.token })).json().read).toBe(true);
    expect((await h.call('GET', '/notifications/unread-count', { token: alice.token })).json().unread).toBe(0);
    expect((await h.call('GET', '/notifications')).statusCode).toBe(200); // any signed-in user (own inbox)
    expect((await h.app.inject({ method: 'GET', url: '/api/v1/notifications' })).statusCode).toBe(401);
    vi.restoreAllMocks();
  });

  it('NOT-10: the SSE stream reports a new unread notification within 2 s, and only the caller’s own', async () => {
    const user = await h.identity([{ role: 'technician' }]);
    const other = await h.identity([{ role: 'technician' }]);
    await h.app.listen(0, '127.0.0.1');
    const address = (await h.app.getUrl()).replace('[::1]', '127.0.0.1');
    const ctrl = new AbortController();
    const res = await fetch(`${address}/api/v1/notifications/stream`, { headers: { authorization: `Bearer ${user.token}` }, signal: ctrl.signal });
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const reader = res.body!.getReader();
    const events: number[] = [];
    const pump = (async () => {
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read().catch(() => ({ value: undefined, done: true }));
        if (done) return;
        buf += new TextDecoder().decode(value);
        for (const m of buf.matchAll(/event: unread\ndata: (\{[^\n]*\})\n\n/g)) events.push(JSON.parse(m[1]!).unread);
        buf = buf.slice(buf.lastIndexOf('\n\n') + 2);
      }
    })();
    await vi.waitFor(() => expect(events).toEqual([0]), { timeout: 3000 });
    await run(() => service.notify({ userId: other.userId, templateKey: 'generic', data: { title: 'not yours', body: '' } }));
    const sentAt = Date.now();
    await run(() => service.notify({ userId: user.userId, templateKey: 'generic', data: { title: 'yours', body: '' } }));
    await vi.waitFor(() => expect(events).toEqual([0, 1]), { timeout: 2000, interval: 50 });
    expect(Date.now() - sentAt).toBeLessThan(2000);
    ctrl.abort();
    await pump;
  });
});

describe('event routing', () => {
  it('NOT-05: assigning a work order notifies the technician once, even if the event is delivered twice', async () => {
    vi.spyOn(senders, 'email').mockResolvedValue({ providerId: 'mail_ok' });
    const tech = await h.identity([{ role: 'technician' }]);
    const t = h.tenants[0]!;
    const technicianId = randomUUID();
    await asTenant(h.db, t, "INSERT INTO fm.technicians (id, tenant_id, user_id, trades, hourly_rate_cents) VALUES ($1, $2, $3, ARRAY['plumbing'], 9000)", [technicianId, t, tech.userId]);
    const property = (await h.call('POST', '/fm/properties', { role: 'fm_manager', body: { name: 'Notify Site' } })).json().id;
    const wo = (await h.call('POST', '/fm/work-orders', { role: 'fm_coordinator', body: { propertyId: property, priority: 'P2', category: 'plumbing', description: 'Burst pipe' } })).json();
    expect((await h.call('POST', `/fm/work-orders/${wo.id}/assign`, { role: 'fm_coordinator', body: { technicianId } })).statusCode).toBe(200);
    const row = (await asTenant(h.db, t, "SELECT * FROM platform.outbox_events WHERE type = 'fm.workorder.assigned' AND payload->>'workOrderId' = $1", [wo.id])).rows[0];
    expect(row).toBeDefined();
    const consumer = h.app.get(NotificationsConsumer);
    expect(await consumer.process(toEnvelope(row))).toBe(true);
    expect(await consumer.process(toEnvelope(row))).toBe(false);
    const inbox = (await h.call('GET', '/notifications', { token: tech.token })).json();
    expect(inbox.data).toHaveLength(1);
    expect(inbox.data[0].title).toBe(`New job ${wo.number}`);
    expect(inbox.data[0].body).toContain('Burst pipe');
    vi.restoreAllMocks();
  });
});

describe('tasks (minimal API)', () => {
  it('managers create and assign; a technician sees and completes only their own tasks', async () => {
    const tech = await h.identity([{ role: 'technician' }]);
    const created = await h.call('POST', '/tasks', { role: 'fm_coordinator', body: { title: 'Call owner about access', assigneeUserId: tech.userId, priority: 'high' } });
    expect(created.statusCode).toBe(201);
    const other = (await h.call('POST', '/tasks', { role: 'fm_coordinator', body: { title: 'Someone else’s task' } })).json();
    const mine = (await h.call('GET', '/tasks', { token: tech.token })).json().data.map((t: { id: string }) => t.id);
    expect(mine).toEqual([created.json().id]);
    expect((await h.call('PATCH', `/tasks/${other.id}`, { token: tech.token, body: { status: 'done' } })).statusCode).toBe(404);
    const done = (await h.call('PATCH', `/tasks/${created.json().id}`, { token: tech.token, body: { status: 'done' } })).json();
    expect(done.status).toBe('done');
    expect(done.completedAt).not.toBeNull();
    expect((await h.call('GET', '/tasks', { role: 'fm_coordinator', tenant: 1 })).json().data).toEqual([]);
  });
});
