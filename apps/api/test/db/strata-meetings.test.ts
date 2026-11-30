/**
 * BACKEND_AUDIT M3 (Strata Meetings & Voting, F-ST-10) against real Postgres. Voting rules are the D-05 defaults
 * (MEETINGS_AND_VOTING.md, BR-ST-18/19), not signed off:
 *  - draft → notice (needs a motion and the notice period) → open (needs quorum: present + proxies ≥ 25 %) → closed
 *    (tally: ordinary > 50 % of votes cast, special ≥ 75 %, entitlement weighting) → minutes_published;
 *  - the primary owner on the record date votes for a lot, or its proxy when one is lodged (then the owner cannot);
 *    a vote can be changed until close (last wins); voting is refused outside an open motion;
 *  - secret ballot: the audit records that a vote was cast, not its choice; a voter sees only their own choices;
 *  - staff record votes on a lot's behalf (channel staff);
 *  - scheme scope and tenant isolation (A → A allowed, A → B and B → A 404; forced RLS at the database).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Harness, startHarness } from '../support/api-harness';
import { asTenant } from '../support/test-issuer';

let h: Harness;
let t0: string;
const mgr = (method: 'GET' | 'POST', url: string, body?: unknown, tenant = 0) => h.call(method, url, { role: 'strata_manager', body, tenant });
const q = (text: string, params: unknown[] = []) => asTenant(h.db, t0, text, params);
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

interface Voter {
  token: string;
  contactId: string;
}
/** A person whose contact is linked to a login, so RBAC "own" resolves (as in isolation.test.ts). */
async function person(first: string, role = 'owner'): Promise<Voter> {
  const user = await h.identity([{ role }]);
  const contactId = (await mgr('POST', '/contacts', { kind: 'person', firstName: first, lastName: 'Voter' })).json().id as string;
  await q('UPDATE platform.contacts SET user_id = $1 WHERE id = $2', [user.userId, contactId]);
  return { token: user.token, contactId };
}

async function schemeWithLots(name: string, entitlements: number[]) {
  const s = (await mgr('POST', '/strata/schemes', { name, registrationNo: `SP-${Math.floor(10000 + Math.random() * 89999)}`, jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' })).json().id as string;
  const lots: string[] = [];
  for (const [i, e] of entitlements.entries()) lots.push((await mgr('POST', `/strata/schemes/${s}/lots`, { lotNumber: String(i + 1), entitlement: e })).json().id);
  return { schemeId: s, lots };
}
const own = (lotId: string, contactId: string) => mgr('POST', `/strata/lots/${lotId}/ownerships`, { contactId, validFrom: '2020-01-01' });
const meeting = async (schemeId: string, body: Record<string, unknown> = {}) => {
  const res = await mgr('POST', `/strata/schemes/${schemeId}/meetings`, { type: 'agm', scheduledAt: inDays(30), mode: 'hybrid', location: 'Community room', ...body });
  expect(res.statusCode, res.body).toBe(201);
  return res.json();
};
const motion = (meetingId: string, body: Record<string, unknown>) => mgr('POST', `/strata/meetings/${meetingId}/motions`, { title: 'Adopt the budget', resolutionType: 'ordinary', ...body });
const move = (meetingId: string, to: string) => mgr('POST', `/strata/meetings/${meetingId}/transitions`, { to });
const vote = (v: Voter, motionId: string, lotId: string, choice: string) => h.call('POST', `/strata/motions/${motionId}/votes`, { token: v.token, body: { lotId, choice } });

beforeAll(async () => {
  h = await startHarness({ tenants: 2 });
  t0 = h.tenants[0]!;
});
afterAll(async () => h?.close());

describe('Strata Meetings & Voting (M3)', () => {
  it('runs notice → open (quorum) → votes by owners and a proxy → close with BR-ST-19 tallies → minutes', async () => {
    const { schemeId, lots } = await schemeWithLots('Meetings One', [10, 20, 30, 40]);
    const [o1, o2, o3, o4] = [await person('Olive'), await person('Oscar'), await person('Opal'), await person('Otto')];
    const proxyHolder = await person('Penny');
    for (const [i, o] of [o1, o2, o3, o4].entries()) expect((await own(lots[i]!, o.contactId)).statusCode).toBe(201);

    const m = await meeting(schemeId);
    expect(m).toMatchObject({ status: 'draft', type: 'agm', quorumPct: 25, motions: [], quorum: { representedLots: 0, totalLots: 4, met: false } });
    const m1 = (await motion(m.id, { title: 'Adopt the budget', resolutionType: 'ordinary' })).json();
    const m2 = (await motion(m.id, { title: 'Repaint the building', resolutionType: 'special', weighting: 'entitlement' })).json();
    expect([m1.number, m2.number]).toEqual([1, 2]);

    // a proxy for lot 2 is lodged before the meeting opens
    expect((await mgr('POST', `/strata/meetings/${m.id}/proxies`, { grantorLotId: lots[1], proxyContactId: proxyHolder.contactId })).statusCode).toBe(201);
    expect((await mgr('POST', `/strata/meetings/${m.id}/proxies`, { grantorLotId: lots[1], proxyContactId: o3.contactId })).statusCode).toBe(409);
    const noticed = (await move(m.id, 'notice_issued')).json();
    expect(noticed).toMatchObject({ status: 'notice_issued', recordDate: m.scheduledAt.slice(0, 10) });
    expect(noticed.noticeSentAt).not.toBeNull();
    // motions are fixed once notice is issued; voting is not open yet
    expect((await motion(m.id, { title: 'Late item' })).statusCode).toBe(409);
    expect((await vote(o1, m1.id, lots[0]!, 'for')).statusCode).toBe(409);

    // lot 1 present + lot 2 by proxy = 2 of 4 lots ≥ 25 %
    expect((await mgr('POST', `/strata/meetings/${m.id}/attendance`, { lotIds: [lots[0]] })).json().quorum).toMatchObject({ representedLots: 2, met: true });
    expect((await move(m.id, 'open')).json().motions.map((x: { status: string }) => x.status)).toEqual(['open', 'open']);

    // the proxy holds lot 2's vote, so its owner cannot vote for it
    const blocked = await vote(o2, m1.id, lots[1]!, 'against');
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json().code).toBe('PROXY_HOLDS_VOTE');
    expect((await vote(proxyHolder, m1.id, lots[1]!, 'for')).json()).toMatchObject({ viaProxy: true, weight: 1, channel: 'online' });
    // an owner cannot vote for someone else's lot
    const notMine = await vote(o1, m1.id, lots[2]!, 'for');
    expect([notMine.statusCode, notMine.json().code]).toEqual([403, 'NOT_ELIGIBLE']); // VALIDATION.md (QA-D17)
    expect((await vote(o1, m1.id, lots[0]!, 'against')).statusCode).toBe(200);
    expect((await vote(o1, m1.id, lots[0]!, 'for')).json()).toMatchObject({ changed: true, choice: 'for' }); // last vote wins
    expect((await vote(o3, m1.id, lots[2]!, 'against')).statusCode).toBe(200);
    // motion 2, entitlement-weighted special: for 10 + 20 + 40 = 70 vs against 30 → 70 % < 75 % → lost
    for (const [v, lot, c] of [[o1, 0, 'for'], [proxyHolder, 1, 'for'], [o3, 2, 'against'], [o4, 3, 'for']] as const) expect((await vote(v, m2.id, lots[lot]!, c)).statusCode).toBe(200);
    expect((await h.call('GET', `/strata/meetings/${m.id}/ballot`, { token: o1.token })).json()).toMatchObject({ lots: [{ lotId: lots[0], viaProxy: false }], motions: [{ myVotes: [{ lotId: lots[0], choice: 'for' }] }, { myVotes: [{ choice: 'for' }] }] });
    expect((await h.call('GET', '/strata/my-meetings', { token: proxyHolder.token })).json().data.map((x: { id: string }) => x.id)).toEqual([m.id]);

    const closed = (await move(m.id, 'closed')).json();
    expect(closed.motions[0]).toMatchObject({ status: 'carried', result: { for: 2, against: 1, abstain: 0, votesCast: 3, outcome: 'carried', lotsVoted: 3 } });
    expect(closed.motions[1]).toMatchObject({ status: 'lost', result: { for: 70, against: 30, votesCast: 100, outcome: 'lost', weighting: 'entitlement' } });
    expect((await vote(o4, m1.id, lots[3]!, 'for')).statusCode).toBe(409);
    expect((await move(m.id, 'minutes_published')).json().status).toBe('minutes_published');
    expect((await move(m.id, 'open')).statusCode).toBe(409);
    expect((await q("SELECT count(*)::int AS n FROM platform.audit_events WHERE entity_id = $1 AND action = 'strata.vote.change'", [(await q('SELECT id FROM strata.votes WHERE motion_id = $1 AND lot_id = $2', [m1.id, lots[0]])).rows[0].id])).rows[0].n).toBe(1);
  });

  it('refuses notice without motions or inside the notice period, and opening without quorum', async () => {
    const { schemeId, lots } = await schemeWithLots('Meetings Two', [1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    const soon = await meeting(schemeId, { type: 'committee', scheduledAt: inDays(3) });
    const none = await move(soon.id, 'notice_issued');
    expect(none.statusCode).toBe(422);
    expect(none.json().errors[0].code).toBe('NO_MOTIONS');
    await motion(soon.id, { resolutionType: 'committee' });
    const early = await move(soon.id, 'notice_issued');
    expect(early.statusCode).toBe(422);
    expect(early.json().errors[0]).toMatchObject({ code: 'NOTICE_PERIOD', message: expect.stringContaining('7 days') });
    // a scheme can set its own notice period
    await q(`UPDATE strata.schemes SET settings = jsonb_set(coalesce(settings, '{}'), '{meetings}', '{"noticeDays": {"committee": 2}}') WHERE id = $1`, [schemeId]);
    expect((await move(soon.id, 'notice_issued')).statusCode).toBe(200);

    await mgr('POST', `/strata/meetings/${soon.id}/attendance`, { lotIds: [lots[0], lots[1]] });
    const noQuorum = await move(soon.id, 'open');
    expect(noQuorum.statusCode).toBe(422);
    expect(noQuorum.json()).toMatchObject({ code: 'QUORUM_NOT_MET', quorum: { representedLots: 2, totalLots: 10, met: false } });
    await mgr('POST', `/strata/meetings/${soon.id}/attendance`, { lotIds: [lots[2]] });
    expect((await move(soon.id, 'open')).json().status).toBe('open');
    expect((await move(soon.id, 'cancelled')).statusCode).toBe(409);
  });

  it('secret ballot: the audit has no choice and voters see only their own; staff record votes for a lot', async () => {
    const { schemeId, lots } = await schemeWithLots('Meetings Three', [1, 1]);
    const [a, b] = [await person('Ada'), await person('Bea')];
    await own(lots[0]!, a.contactId);
    await own(lots[1]!, b.contactId);
    const m = await meeting(schemeId);
    const secret = (await motion(m.id, { title: 'Elect the chair', secretBallot: true })).json();
    await move(m.id, 'notice_issued');
    await mgr('POST', `/strata/meetings/${m.id}/attendance`, { lotIds: lots });
    await move(m.id, 'open');

    const cast = await vote(a, secret.id, lots[0]!, 'against');
    expect(cast.statusCode).toBe(200);
    const voteId = (await q('SELECT id FROM strata.votes WHERE motion_id = $1 AND lot_id = $2', [secret.id, lots[0]])).rows[0].id;
    const audit = (await q("SELECT after::text AS a FROM platform.audit_events WHERE entity_id = $1 AND action = 'strata.vote.cast'", [voteId])).rows[0].a as string;
    expect(audit).not.toContain('against');
    expect(audit).not.toContain('choice');

    // staff record lot 2's vote (onsite): channel staff, voter = its owner
    const recorded = await mgr('POST', `/strata/motions/${secret.id}/recorded-votes`, { lotId: lots[1], choice: 'for' });
    expect(recorded.json()).toMatchObject({ channel: 'staff', viaProxy: false });
    expect((await q('SELECT voter_contact_id FROM strata.votes WHERE motion_id = $1 AND lot_id = $2', [secret.id, lots[1]])).rows[0].voter_contact_id).toBe(b.contactId);

    // each voter sees only their own lot's choice; staff see counts, not choices, while open
    const ballotB = (await h.call('GET', `/strata/meetings/${m.id}/ballot`, { token: b.token })).json();
    expect(ballotB.motions[0].myVotes).toEqual([{ lotId: lots[1], choice: 'for' }]);
    expect(JSON.stringify(ballotB)).not.toContain('against');
    const staffView = (await mgr('GET', `/strata/meetings/${m.id}`)).json();
    expect(staffView.motions[0]).toMatchObject({ votesRecorded: 2, result: null });
    expect(JSON.stringify(staffView)).not.toContain('against');
  });

  it('scheme scope and tenant isolation hold for staff and voters', async () => {
    const { schemeId, lots } = await schemeWithLots('Meetings Four', [1]);
    const other = await schemeWithLots('Meetings Five', [1]);
    const owner = await person('Iris');
    await own(lots[0]!, owner.contactId);
    const outsider = await person('Ivan');
    await own(other.lots[0]!, outsider.contactId);
    const m = await meeting(schemeId);
    const mo = (await motion(m.id, {})).json();
    await move(m.id, 'notice_issued');
    await mgr('POST', `/strata/meetings/${m.id}/attendance`, { lotIds: lots });
    await move(m.id, 'open');

    // an owner with no vote at this meeting gets 404, not 403 (no enumeration)
    expect((await vote(outsider, mo.id, lots[0]!, 'for')).statusCode).toBe(404);
    expect((await h.call('GET', `/strata/meetings/${m.id}/ballot`, { token: outsider.token })).statusCode).toBe(404);
    // an owner cannot use the staff routes
    expect((await h.call('GET', `/strata/meetings/${m.id}`, { token: owner.token })).statusCode).toBe(403);
    // a manager scoped to another scheme does not reach it
    const scoped = await h.identity([{ role: 'strata_manager', scopeType: 'scheme', scopeId: other.schemeId }]);
    expect((await h.call('GET', `/strata/meetings/${m.id}`, { token: scoped.token })).statusCode).toBe(404);
    expect((await h.call('POST', `/strata/motions/${mo.id}/recorded-votes`, { token: scoped.token, body: { lotId: lots[0], choice: 'for' } })).statusCode).toBe(404);
    // tenant B → A: 404
    expect((await mgr('GET', `/strata/meetings/${m.id}`, undefined, 1)).statusCode).toBe(404);
    expect((await h.call('POST', `/strata/motions/${mo.id}/recorded-votes`, { role: 'strata_manager', tenant: 1, body: { lotId: lots[0], choice: 'for' } })).statusCode).toBe(404);
    // tenant A → B: 404, and RLS hides B's rows from A's session
    const sB = (await h.call('POST', '/strata/schemes', { role: 'strata_manager', tenant: 1, body: { name: 'B Meetings', registrationNo: 'SP-777', jurisdiction: 'AU-QLD', address: {}, levyFrequency: 'quarterly', firstDueDate: '2026-01-01' } })).json().id;
    const mB = (await h.call('POST', `/strata/schemes/${sB}/meetings`, { role: 'strata_manager', tenant: 1, body: { type: 'agm', scheduledAt: inDays(30), mode: 'online' } })).json();
    expect((await mgr('GET', `/strata/meetings/${mB.id}`)).statusCode).toBe(404);
    expect((await q('SELECT count(*)::int AS n FROM strata.meetings WHERE id = $1', [mB.id])).rows[0].n).toBe(0);
    // A → A works
    expect((await vote(owner, mo.id, lots[0]!, 'for')).statusCode).toBe(200);
  });
});
