/**
 * BACKEND_AUDIT M4 (Strata Comms & Wall, WF-12, BR-ST-21) against real Postgres and the notifications service
 * (channels are spied: no real email or SMS leaves the test):
 *  - a campaign's audience is resolved from live data (owners, occupiers, committee; ownership type; de-duplicated by
 *    contact); merge fields render per recipient; unknown merge fields are refused;
 *  - BR-ST-21: no send before a test send to self; an edit clears the test; a campaign sends once;
 *  - opt-outs are respected for operational campaigns and ignored for statutory ones (BR-SH-04); channels honoured;
 *  - walls: members post and report; three different reports hide a post; members never see hidden posts; the strata
 *    manager moderates (hide / pin); the committee wall is committee-only; non-members get 404;
 *  - scheme scope and tenant isolation (A → A allowed, A → B and B → A 404; forced RLS at the database).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ChannelSenders } from '../../src/platform/notifications/channels';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let t0: string;
let senders: ChannelSenders;
const mgr = (method: 'GET' | 'POST' | 'PATCH', url: string, body?: unknown, tenant = 0) => h.call(method, url, { role: 'strata_manager', body, tenant });
const q = (text: string, params: unknown[] = []) => asTenant(h.db, t0, text, params);

async function scheme(name: string) {
  const s = (await mgr('POST', '/strata/schemes', { name, registrationNo: `SP-${Math.floor(10000 + Math.random() * 89999)}`, jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' })).json().id as string;
  const lot = async (n: string, unitLabel?: string) => (await mgr('POST', `/strata/schemes/${s}/lots`, { lotNumber: n, entitlement: 1, ...(unitLabel ? { unitLabel } : {}) })).json().id as string;
  return { schemeId: s, lot };
}
/** A contact with an email (and optionally a linked login, preferences). */
async function person(first: string, opts: { login?: string; optOuts?: string[] } = {}) {
  const contactId = (await mgr('POST', '/contacts', { kind: 'person', firstName: first, lastName: 'Member', email: `${first.toLowerCase()}-${randomUUID().slice(0, 6)}@example.test` })).json().id as string;
  if (opts.optOuts) await q('INSERT INTO platform.contact_preferences (contact_id, tenant_id, channel_order, opt_outs) VALUES ($1, $2, $3, $4)', [contactId, t0, ['email', 'in_app'], opts.optOuts]);
  let token: string | undefined;
  if (opts.login) {
    const u = await h.identity([{ role: opts.login }]);
    await q('UPDATE platform.contacts SET user_id = $1 WHERE id = $2', [u.userId, contactId]);
    token = u.token;
  }
  return { contactId, token: token! };
}
const own = (lotId: string, contactId: string, ownershipType = 'owner_occupier') => mgr('POST', `/strata/lots/${lotId}/ownerships`, { contactId, validFrom: '2020-01-01', ownershipType });
const committee = (schemeId: string, contactId: string) => q('INSERT INTO strata.committee_memberships (id, tenant_id, scheme_id, contact_id, position, valid_from) VALUES ($1, $2, $3, $4, $5, $6)', [randomUUID(), t0, schemeId, contactId, 'secretary', '2020-01-01']);

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  t0 = h.tenants[0]!;
  senders = h.app.get(ChannelSenders);
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => h?.close());

describe('Strata Comms campaigns (M4)', () => {
  it('resolves the audience live, renders merge fields per recipient, and needs a test send first (BR-ST-21)', async () => {
    const email = vi.spyOn(senders, 'email').mockResolvedValue({ providerId: 'mail_ok' });
    const { schemeId, lot } = await scheme('Comms One');
    const [l1, l2, l3] = [await lot('1', 'Unit 1'), await lot('2'), await lot('3')];
    const olive = await person('Olive');
    const ivan = await person('Ivan');
    const otto = await person('Otto');
    await own(l1, olive.contactId);
    await own(l3, olive.contactId); // two lots, one message
    await own(l2, ivan.contactId, 'investor');
    expect((await mgr('POST', `/strata/lots/${l3}/occupancies`, { contactId: otto.contactId, validFrom: '2020-01-01' })).statusCode).toBe(201);
    const charge = await h.call('POST', '/strata/charges', { role: 'strata_manager', headers: { 'idempotency-key': `chg-${randomUUID()}` }, body: { schemeId, lotId: l1, description: 'Key replacement', amount: { amountCents: 12_050 }, dueDate: '2026-12-01' } });
    expect(charge.statusCode, charge.body).toBe(201);

    const bad = await mgr('POST', '/strata/campaigns', { name: 'x', subject: 'Hi {{owner.email}}', body: 'b', audience: { schemeIds: [schemeId], roles: ['owner'] } });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().errors[0]).toMatchObject({ path: '/subject', code: 'UNKNOWN_MERGE_FIELD' });

    const created = await mgr('POST', '/strata/campaigns', {
      name: 'Lift works',
      subject: 'Lift works at {{scheme.name}}',
      body: 'Dear {{owner.first_name}},\n\n{{lot.label}} owes {{balance.total}}.',
      channels: ['email'],
      audience: { schemeIds: [schemeId], roles: ['owner', 'occupier'] },
    });
    expect(created.statusCode, created.body).toBe(201);
    const c = created.json();
    expect(c).toMatchObject({ status: 'draft', category: 'operational', testedAt: null });

    const preview = (await mgr('GET', `/strata/campaigns/${c.id}/preview`)).json();
    expect(preview.count).toBe(3); // Olive once (two lots), Ivan, Otto
    expect(preview.rendered).toEqual({ subject: 'Lift works at Comms One', body: 'Dear Olive,\n\nUnit 1 owes $120.50.' });

    // no send before a test
    const early = await mgr('POST', `/strata/campaigns/${c.id}/send`);
    expect(early.statusCode).toBe(409);
    expect(early.json().code).toBe('TEST_SEND_REQUIRED');
    const tested = await mgr('POST', `/strata/campaigns/${c.id}/test`);
    expect(tested.statusCode, tested.body).toBe(200);
    // the test goes to the caller only (their login's email and inbox), rendered for the first recipient, marked [TEST]
    expect(email).toHaveBeenCalledTimes(1);
    expect(email.mock.calls[0]![0]).toMatchObject({ subject: '[TEST] Lift works at Comms One', text: 'Dear Olive,\n\nUnit 1 owes $120.50.' });
    expect(email.mock.calls[0]![0].to).not.toContain('olive');
    expect((await q("SELECT count(*)::int AS n FROM platform.notifications WHERE template_key = 'strata.campaign' AND payload->'data'->>'test' = 'true' AND recipient_contact_id IS NOT DISTINCT FROM NULL")).rows[0].n).toBeGreaterThan(0);
    email.mockClear();

    // an edit clears the test; the audience is re-resolved at send (BR-ST-21)
    expect((await mgr('PATCH', `/strata/campaigns/${c.id}`, { audience: { schemeIds: [schemeId], roles: ['owner'], ownershipTypes: ['owner_occupier'] } })).json().testedAt).toBeNull();
    expect((await mgr('POST', `/strata/campaigns/${c.id}/send`)).json().code).toBe('TEST_SEND_REQUIRED');
    await mgr('POST', `/strata/campaigns/${c.id}/test`);
    email.mockClear();
    const sent = await mgr('POST', `/strata/campaigns/${c.id}/send`);
    expect(sent.statusCode, sent.body).toBe(200);
    expect(sent.json()).toMatchObject({ status: 'sent', delivery: { sent: 1, failed: 0, optedOut: 0, recipients: [{ contactId: olive.contactId, status: 'sent', channels: ['email'] }] } });
    expect(email).toHaveBeenCalledTimes(1);
    expect(email.mock.calls[0]![0]).toMatchObject({ subject: 'Lift works at Comms One', text: 'Dear Olive,\n\nUnit 1 owes $120.50.' });
    expect((await mgr('POST', `/strata/campaigns/${c.id}/send`)).json().code).toBe('ALREADY_SENT');
    expect((await mgr('PATCH', `/strata/campaigns/${c.id}`, { name: 'Changed' })).statusCode).toBe(409);
    expect((await q("SELECT count(*)::int AS n FROM platform.audit_events WHERE entity_id = $1 AND action = 'strata.campaign.sent'", [c.id])).rows[0].n).toBe(1);
  });

  it('respects opt-outs for operational campaigns, not for statutory ones; committee audiences', async () => {
    const email = vi.spyOn(senders, 'email').mockResolvedValue({ providerId: 'mail_ok' });
    const { schemeId, lot } = await scheme('Comms Two');
    const quiet = await person('Quinn', { optOuts: ['operational'] });
    await own(await lot('1'), quiet.contactId);
    const sec = await person('Sam');
    await committee(schemeId, sec.contactId);

    const op = (await mgr('POST', '/strata/campaigns', { name: 'Newsletter', subject: 'News', body: 'Hello', channels: ['email'], audience: { schemeIds: [schemeId], roles: ['owner', 'committee'] } })).json();
    await mgr('POST', `/strata/campaigns/${op.id}/test`);
    const opSent = (await mgr('POST', `/strata/campaigns/${op.id}/send`)).json();
    expect(opSent.delivery).toMatchObject({ sent: 1, optedOut: 1 });
    expect(opSent.delivery.recipients.find((r: { contactId: string }) => r.contactId === quiet.contactId).status).toBe('opted_out');

    const stat = (await mgr('POST', '/strata/campaigns', { name: 'AGM notice', subject: 'Notice of AGM', body: 'The AGM is on…', category: 'statutory', channels: ['email'], audience: { schemeIds: [schemeId], roles: ['owner'] } })).json();
    await mgr('POST', `/strata/campaigns/${stat.id}/test`);
    email.mockClear();
    expect((await mgr('POST', `/strata/campaigns/${stat.id}/send`)).json().delivery).toMatchObject({ sent: 1, optedOut: 0 });
    expect(email).toHaveBeenCalledTimes(1);

    const empty = (await mgr('POST', '/strata/campaigns', { name: 'Nobody', subject: 's', body: 'b', audience: { schemeIds: [schemeId], roles: ['occupier'] } })).json();
    const t = await mgr('POST', `/strata/campaigns/${empty.id}/test`);
    expect(t.statusCode).toBe(422);
    expect(t.json().errors[0].code).toBe('EMPTY_AUDIENCE');
  });

  it('scheme scope and tenant isolation', async () => {
    const { schemeId } = await scheme('Comms Three');
    const other = await scheme('Comms Four');
    const c = (await mgr('POST', '/strata/campaigns', { name: 'Scoped', subject: 's', body: 'b', audience: { schemeIds: [schemeId], roles: ['owner'] } })).json();
    const scoped = await h.identity([{ role: 'strata_manager', scopeType: 'scheme', scopeId: other.schemeId }]);
    expect((await h.call('GET', `/strata/campaigns/${c.id}`, { token: scoped.token })).statusCode).toBe(404);
    expect((await h.call('GET', '/strata/campaigns', { token: scoped.token })).json().data.map((x: { id: string }) => x.id)).not.toContain(c.id);
    expect((await h.call('POST', '/strata/campaigns', { token: scoped.token, body: { name: 'x', subject: 's', body: 'b', audience: { schemeIds: [schemeId], roles: ['owner'] } } })).statusCode).toBe(404);
    // an owner cannot use campaigns at all
    const owner = await person('Owen', { login: 'owner' });
    expect((await h.call('GET', '/strata/campaigns', { token: owner.token })).statusCode).toBe(403);
    // tenant B → A 404; A → B 404; RLS hides B's rows from A
    expect((await mgr('GET', `/strata/campaigns/${c.id}`, undefined, 1)).statusCode).toBe(404);
    const sB = (await mgr('POST', '/strata/schemes', { name: 'B Comms', registrationNo: 'SP-881', jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' }, 1)).json().id;
    const cB = (await mgr('POST', '/strata/campaigns', { name: 'B', subject: 's', body: 'b', audience: { schemeIds: [sB], roles: ['owner'] } }, 1)).json();
    expect((await mgr('GET', `/strata/campaigns/${cB.id}`)).statusCode).toBe(404);
    expect((await q('SELECT count(*)::int AS n FROM strata.campaigns WHERE id = $1', [cB.id])).rows[0].n).toBe(0);
  });
});

describe('Strata walls (M4)', () => {
  it('members post and report; three reports hide a post; the manager moderates; the committee wall is committee-only', async () => {
    const { schemeId, lot } = await scheme('Wall One');
    const [l1, l2, l3, l4] = [await lot('1'), await lot('2'), await lot('3'), await lot('4')];
    const a = await person('Ann', { login: 'owner' });
    const b = await person('Bob', { login: 'owner' });
    const cc = await person('Cat', { login: 'occupier' });
    const d = await person('Dan', { login: 'committee_member' });
    await own(l1, a.contactId);
    await own(l2, b.contactId);
    await mgr('POST', `/strata/lots/${l3}/occupancies`, { contactId: cc.contactId, validFrom: '2020-01-01' });
    await own(l4, d.contactId);
    await committee(schemeId, d.contactId);
    const as = (who: { token: string }, method: 'GET' | 'POST', url: string, body?: unknown) => h.call(method, url, { token: who.token, body });

    const post = await as(a, 'POST', `/strata/schemes/${schemeId}/wall`, { body: 'Bin night moved to Tuesday' });
    expect(post.statusCode, post.body).toBe(201);
    expect(post.json()).toMatchObject({ wall: 'community', authorName: 'Ann Member', pinned: false });
    expect(post.json()).not.toHaveProperty('hidden'); // moderation detail is the manager's only
    const id = post.json().id;

    expect((await as(a, 'POST', `/strata/wall-posts/${id}/report`, {})).statusCode).toBe(422); // own post
    expect((await as(b, 'POST', `/strata/wall-posts/${id}/report`, { reason: 'spam' })).json()).toMatchObject({ reports: 1, hidden: false });
    expect((await as(b, 'POST', `/strata/wall-posts/${id}/report`, {})).json()).toMatchObject({ reports: 1, alreadyReported: true }); // once per member
    expect((await as(cc, 'POST', `/strata/wall-posts/${id}/report`, {})).json()).toMatchObject({ reports: 2, hidden: false });
    expect((await as(d, 'POST', `/strata/wall-posts/${id}/report`, {})).json()).toMatchObject({ reports: 3, hidden: true });
    expect((await as(b, 'GET', `/strata/schemes/${schemeId}/wall`)).json().data).toEqual([]);
    const modView = (await mgr('GET', `/strata/schemes/${schemeId}/wall`)).json();
    expect(modView).toMatchObject({ moderator: true, data: [{ id, hidden: true, reportCount: 3 }] });

    // only the manager moderates
    expect((await as(b, 'POST', `/strata/wall-posts/${id}/moderate`, { hidden: false })).statusCode).toBe(403);
    expect((await mgr('POST', `/strata/wall-posts/${id}/moderate`, { hidden: false, pinned: true })).json()).toMatchObject({ hidden: false, pinned: true });
    expect((await as(b, 'GET', `/strata/schemes/${schemeId}/wall`)).json().data[0]).toMatchObject({ id, pinned: true });

    // committee wall: committee members only
    expect((await as(d, 'POST', `/strata/schemes/${schemeId}/wall`, { wall: 'committee', body: 'Quotes are in' })).statusCode).toBe(201);
    expect((await h.call('GET', `/strata/schemes/${schemeId}/wall?wall=committee`, { token: a.token })).statusCode).toBe(404);
    expect((await h.call('GET', `/strata/schemes/${schemeId}/wall?wall=committee`, { token: d.token })).json().data).toHaveLength(1);
    // a manager without a linked contact cannot post
    expect((await mgr('POST', `/strata/schemes/${schemeId}/wall`, { body: 'Notice' })).json().errors[0].code).toBe('NO_CONTACT');
  });

  it('non-members and other tenants get 404', async () => {
    const { schemeId, lot } = await scheme('Wall Two');
    const member = await person('Mia', { login: 'owner' });
    await own(await lot('1'), member.contactId);
    const posted = await h.call('POST', `/strata/schemes/${schemeId}/wall`, { token: member.token, body: { body: 'Hello' } });
    expect(posted.statusCode, posted.body).toBe(201);
    const id = posted.json().id;
    const outsider = await person('Oli', { login: 'owner' });
    expect((await h.call('GET', `/strata/schemes/${schemeId}/wall`, { token: outsider.token })).statusCode).toBe(404);
    expect((await h.call('POST', `/strata/wall-posts/${id}/report`, { token: outsider.token, body: {} })).statusCode).toBe(404);
    expect((await h.call('POST', `/strata/wall-posts/${id}/moderate`, { token: outsider.token, body: { hidden: true } })).statusCode).toBe(404);
    expect((await mgr('GET', `/strata/schemes/${schemeId}/wall`, undefined, 1)).statusCode).toBe(404);
    expect((await mgr('POST', `/strata/wall-posts/${id}/moderate`, { hidden: true }, 1)).statusCode).toBe(404);
    expect((await q('SELECT count(*)::int AS n FROM strata.wall_posts WHERE id = $1', [id])).rows[0].n).toBe(1);
  });
});
