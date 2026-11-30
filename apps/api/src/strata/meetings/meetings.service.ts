/**
 * Strata Meetings & Voting (BACKEND_AUDIT M3; F-ST-10; docs/03-strata/MEETINGS_AND_VOTING.md). Rules are in
 * meetings.rules.ts; every voting number is the documented default for D-05 (U-24) — default used, not signed off.
 *
 * Staff (strata.meeting.manage, scheme scope):
 * - create a meeting (AGM / EGM / committee), add motions while it is a draft, lodge proxies before it opens, record
 *   the lots present, and move it draft → notice_issued → open → closed → minutes_published (or cancel before it opens).
 * - Issuing notice needs at least one motion and the notice period (21 days AGM/EGM, 7 committee; scheme
 *   settings.meetings.noticeDays). The record date defaults to the meeting date.
 * - Opening needs quorum: lots present or represented by proxy ≥ quorum % of the scheme's lots. It opens every motion.
 * - Closing tallies every open motion (BR-ST-19) and stores the result: carried or lost.
 * - Staff may record a vote on a lot's behalf (channel `staff`, e.g. onsite); the voter is the lot's proxy if one was
 *   lodged, otherwise its first nominated owner on the record date.
 * Voters (strata.vote.cast, owners and committee members, "O(lot)"):
 * - the first nominated (primary) owner of a lot on the record date, or the proxy holder for that lot; when a proxy is
 *   lodged only the proxy votes for the lot. One vote per lot per motion; it can be changed until the motion closes
 *   (last vote wins). Weight is 1 per lot, or the lot entitlement when the motion is entitlement-weighted (BR-ST-18).
 * - Secret ballot: the audit records that a vote was cast, never its choice, and no API returns per-lot choices of a
 *   secret motion (only the voter's own current choice is shown back to them).
 * Not built: the optional unfinancial-lot exclusion (BR-ST-18 jurisdiction flag), notice emails, agenda/minutes PDFs
 * and inbound results from external voting providers.
 */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { scopeOf, scopeWhere } from '../../auth/rbac/scope';
import { CLOCK, type Clock } from '../../core/clock';
import { TenantTransaction } from '../../core/database';
import { AppError, Errors } from '../../core/errors';
import { type Tx, currentContext } from '../../core/request-context';
import { ChangeRecorder } from '../../events/outbox.service';
import { type Choice, DEFAULT_NOTICE_DAYS, type MeetingStatus, type MeetingType, type ResolutionType, canMove, noticePeriodMet, quorumMet, tally } from './meetings.rules';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

const iso = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : d == null ? null : String(d));
const isoTime = (d: unknown) => (d instanceof Date ? d.toISOString() : d == null ? null : String(d));

export interface MeetingInput {
  type: MeetingType;
  scheduledAt: string;
  mode: 'online' | 'onsite' | 'hybrid';
  location?: string;
  videoLink?: string;
  recordDate?: string;
  quorumPct?: number;
}
export interface MotionInput {
  title: string;
  body?: string;
  resolutionType: ResolutionType;
  weighting?: 'per_lot' | 'entitlement';
  secretBallot?: boolean;
}

@Injectable()
export class MeetingsService {
  constructor(
    private readonly tenantTx: TenantTransaction,
    private readonly changes: ChangeRecorder,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private get tx(): Tx {
    return this.tenantTx.current();
  }

  private get tenantId(): string {
    return this.tenantTx.currentTenantId();
  }

  private get actorId(): string | undefined {
    return currentContext()?.principal?.actorId;
  }

  private record(action: string, entityType: string, id: string, after: unknown, data: Record<string, unknown>, before?: unknown) {
    return this.changes.record(this.tx, { action, entityType, entityId: id, before, after }, { type: action, subject: { type: entityType, id }, data });
  }

  // ------------------------------------------------------------------------------------------------------ reach

  /** The scheme if staff reach it for strata.meeting.manage; 404 otherwise. */
  private async scheme(schemeId: string) {
    const scope = scopeOf(currentContext()?.principal, 'strata.meeting.manage');
    const s = await this.tx
      .selectFrom('strata.schemes')
      .selectAll()
      .where('id', '=', schemeId)
      .where('deleted_at', 'is', null)
      .where((eb) => scopeWhere(eb, { ...scope, lotIds: [], ownLotsOf: undefined }, { scheme: 'id' }))
      .executeTakeFirst();
    if (!s) throw Errors.notFound('Scheme not found');
    return s as Row;
  }

  private async meeting(id: string) {
    const m = await this.tx.selectFrom('strata.meetings').selectAll().where('id', '=', id).executeTakeFirst();
    if (!m) throw Errors.notFound('Meeting not found');
    const scheme = await this.scheme(m.scheme_id as string).catch(() => {
      throw Errors.notFound('Meeting not found');
    });
    return { meeting: m as Row, scheme };
  }

  // -------------------------------------------------------------------------------------------------------- DTOs

  private meetingDto(m: Row) {
    return {
      id: m.id,
      schemeId: m.scheme_id,
      type: m.type,
      scheduledAt: isoTime(m.scheduled_at),
      mode: m.mode,
      location: m.location ?? null,
      videoLink: m.video_link ?? null,
      recordDate: iso(m.record_date),
      quorumPct: Number(m.quorum_pct),
      status: m.status,
      noticeSentAt: isoTime(m.notice_sent_at),
      openedAt: isoTime(m.opened_at),
      closedAt: isoTime(m.closed_at),
      createdAt: isoTime(m.created_at),
    };
  }

  private motionDto(m: Row, votesCast: number) {
    return {
      id: m.id,
      meetingId: m.meeting_id,
      number: Number(m.number),
      title: m.title,
      body: m.body ?? null,
      resolutionType: m.resolution_type,
      weighting: m.weighting,
      secretBallot: Boolean(m.secret_ballot),
      status: m.status,
      votesRecorded: votesCast,
      result: (m.result as Row | null) ?? null,
    };
  }

  private async lotsOf(schemeId: string) {
    return this.tx.selectFrom('strata.lots').select(['id', 'lot_number', 'entitlement']).where('scheme_id', '=', schemeId).where('deleted_at', 'is', null).execute();
  }

  private async quorum(meeting: Row) {
    const totalLots = (await this.lotsOf(meeting.scheme_id as string)).length;
    const represented = await sql<{ n: number }>`
      SELECT count(*)::int AS n FROM (
        SELECT lot_id FROM strata.meeting_attendance WHERE meeting_id = ${meeting.id}
        UNION SELECT grantor_lot_id FROM strata.proxies WHERE meeting_id = ${meeting.id}
      ) r`.execute(this.tx);
    const n = Number(represented.rows[0]?.n ?? 0);
    return { representedLots: n, totalLots, quorumPct: Number(meeting.quorum_pct), met: quorumMet(n, totalLots, Number(meeting.quorum_pct)) };
  }

  private async detail(meeting: Row) {
    const motions = await this.tx.selectFrom('strata.motions').selectAll().where('meeting_id', '=', meeting.id).orderBy('number').execute();
    const counts = motions.length
      ? await this.tx.selectFrom('strata.votes').select(['motion_id', sql<number>`count(*)::int`.as('n')]).where('motion_id', 'in', motions.map((m) => m.id as string)).groupBy('motion_id').execute()
      : [];
    const countOf = new Map(counts.map((c) => [c.motion_id as string, Number(c.n)]));
    const proxies = await this.tx
      .selectFrom('strata.proxies as p')
      .innerJoin('strata.lots as l', 'l.id', 'p.grantor_lot_id')
      .innerJoin('platform.contacts as c', 'c.id', 'p.proxy_contact_id')
      .select(['p.id', 'p.grantor_lot_id', 'l.lot_number', 'p.proxy_contact_id', 'c.first_name', 'c.last_name', 'c.company_name', 'p.document_id'])
      .where('p.meeting_id', '=', meeting.id)
      .orderBy('l.lot_number')
      .execute();
    const attendance = await this.tx
      .selectFrom('strata.meeting_attendance as a')
      .innerJoin('strata.lots as l', 'l.id', 'a.lot_id')
      .select(['a.lot_id', 'l.lot_number', 'a.recorded_at'])
      .where('a.meeting_id', '=', meeting.id)
      .orderBy('l.lot_number')
      .execute();
    const name = (c: Row) => (c.company_name as string | null) ?? ([c.first_name, c.last_name].filter(Boolean).join(' ') || null);
    return {
      ...this.meetingDto(meeting),
      motions: motions.map((m) => this.motionDto(m as Row, countOf.get(m.id as string) ?? 0)),
      proxies: proxies.map((p) => ({ id: p.id, grantorLotId: p.grantor_lot_id, lotNumber: p.lot_number, proxyContactId: p.proxy_contact_id, proxyName: name(p as Row), documentId: p.document_id ?? null })),
      attendance: attendance.map((a) => ({ lotId: a.lot_id, lotNumber: a.lot_number, recordedAt: isoTime(a.recorded_at) })),
      quorum: await this.quorum(meeting),
    };
  }

  // ----------------------------------------------------------------------------------------------------- staff

  async create(schemeId: string, input: MeetingInput) {
    await this.scheme(schemeId);
    const id = randomUUID();
    const row = await this.tx
      .insertInto('strata.meetings')
      .values({
        id,
        tenant_id: this.tenantId,
        scheme_id: schemeId,
        type: input.type,
        scheduled_at: new Date(input.scheduledAt),
        mode: input.mode,
        location: input.location ?? null,
        video_link: input.videoLink ?? null,
        record_date: input.recordDate ?? null,
        quorum_pct: input.quorumPct ?? 25,
        status: 'draft',
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    await this.record('strata.meeting.create', 'meeting', id, this.meetingDto(row as Row), { meetingId: id, schemeId, type: input.type });
    return this.detail(row as Row);
  }

  async list(schemeId: string) {
    await this.scheme(schemeId);
    const rows = await this.tx.selectFrom('strata.meetings').selectAll().where('scheme_id', '=', schemeId).orderBy('scheduled_at', 'desc').execute();
    return { data: rows.map((m) => this.meetingDto(m as Row)) };
  }

  async get(id: string) {
    const { meeting } = await this.meeting(id);
    return this.detail(meeting);
  }

  async addMotion(meetingId: string, input: MotionInput) {
    const { meeting } = await this.meeting(meetingId);
    if (meeting.status !== 'draft') throw new AppError(409, 'INVALID_STATE', { detail: 'motions are added while the meeting is a draft' });
    await sql`SELECT pg_advisory_xact_lock(hashtext(${`${meetingId}:motion`}))`.execute(this.tx);
    const next = await this.tx.selectFrom('strata.motions').select(sql<number>`coalesce(max(number), 0) + 1`.as('n')).where('meeting_id', '=', meetingId).executeTakeFirstOrThrow();
    const id = randomUUID();
    const row = await this.tx
      .insertInto('strata.motions')
      .values({ id, tenant_id: this.tenantId, meeting_id: meetingId, number: Number(next.n), title: input.title, body: input.body ?? null, resolution_type: input.resolutionType, weighting: input.weighting ?? 'per_lot', secret_ballot: input.secretBallot ?? false, status: 'draft' })
      .returningAll()
      .executeTakeFirstOrThrow();
    await this.record('strata.motion.create', 'motion', id, this.motionDto(row as Row, 0), { motionId: id, meetingId });
    return this.motionDto(row as Row, 0);
  }

  async addProxy(meetingId: string, input: { grantorLotId: string; proxyContactId: string; documentId?: string }) {
    const { meeting } = await this.meeting(meetingId);
    if (!['draft', 'notice_issued'].includes(meeting.status as string)) throw new AppError(409, 'INVALID_STATE', { detail: 'proxies are lodged before the meeting opens' });
    const lot = await this.tx.selectFrom('strata.lots').select('id').where('id', '=', input.grantorLotId).where('scheme_id', '=', meeting.scheme_id).where('deleted_at', 'is', null).executeTakeFirst();
    const contact = await this.tx.selectFrom('platform.contacts').select('id').where('id', '=', input.proxyContactId).executeTakeFirst();
    const errors = [
      ...(lot ? [] : [{ path: '/grantorLotId', code: 'NOT_FOUND', message: 'no lot with this id in the scheme' }]),
      ...(contact ? [] : [{ path: '/proxyContactId', code: 'NOT_FOUND', message: 'no contact with this id' }]),
    ];
    if (errors.length) throw Errors.validation(errors);
    const id = randomUUID();
    const inserted = await this.tx
      .insertInto('strata.proxies')
      .values({ id, tenant_id: this.tenantId, meeting_id: meetingId, grantor_lot_id: input.grantorLotId, proxy_contact_id: input.proxyContactId, document_id: input.documentId ?? null })
      .onConflict((oc) => oc.columns(['meeting_id', 'grantor_lot_id']).doNothing())
      .returning('id')
      .executeTakeFirst();
    if (!inserted) throw new AppError(409, 'PROXY_EXISTS', { detail: 'a proxy is already lodged for this lot' });
    await this.record('strata.proxy.lodge', 'proxy', id, { meetingId, grantorLotId: input.grantorLotId, proxyContactId: input.proxyContactId }, { proxyId: id, meetingId });
    return this.detail(meeting);
  }

  async recordAttendance(meetingId: string, lotIds: string[]) {
    const { meeting } = await this.meeting(meetingId);
    if (!['notice_issued', 'open'].includes(meeting.status as string)) throw new AppError(409, 'INVALID_STATE', { detail: 'attendance is recorded once notice is issued and until the meeting closes' });
    const lots = new Set((await this.lotsOf(meeting.scheme_id as string)).map((l) => l.id as string));
    const unknown = lotIds.map((id, i) => ({ id, i })).filter((x) => !lots.has(x.id));
    if (unknown.length) throw Errors.validation(unknown.map((x) => ({ path: `/lotIds/${x.i}`, code: 'NOT_FOUND', message: 'no lot with this id in the scheme' })));
    const unique = [...new Set(lotIds)];
    await this.tx
      .insertInto('strata.meeting_attendance')
      .values(unique.map((lot) => ({ meeting_id: meetingId, lot_id: lot, tenant_id: this.tenantId, recorded_by: this.actorId ?? null })))
      .onConflict((oc) => oc.columns(['meeting_id', 'lot_id']).doNothing())
      .execute();
    await this.record('strata.meeting.attendance', 'meeting', meetingId, { lotIds: unique }, { meetingId, lots: unique.length });
    return this.detail(meeting);
  }

  async transition(meetingId: string, to: MeetingStatus) {
    const { meeting, scheme } = await this.meeting(meetingId);
    const from = meeting.status as MeetingStatus;
    if (!canMove(from, to)) throw new AppError(409, 'INVALID_STATE_TRANSITION', { detail: `Cannot go from ${from} to ${to}`, extensions: { from, to } });
    const now = this.clock.now();
    const set: Row = { status: to };

    if (to === 'notice_issued') {
      const motions = await this.tx.selectFrom('strata.motions').select('id').where('meeting_id', '=', meetingId).execute();
      if (!motions.length) throw Errors.validation([{ path: '/motions', code: 'NO_MOTIONS', message: 'add at least one motion before issuing notice' }]);
      const days = Number(((scheme.settings as Row | null)?.meetings?.noticeDays ?? {})[meeting.type as MeetingType] ?? DEFAULT_NOTICE_DAYS[meeting.type as MeetingType]);
      if (!noticePeriodMet(new Date(meeting.scheduled_at as string), now, days)) {
        throw Errors.validation([{ path: '/scheduledAt', code: 'NOTICE_PERIOD', message: `a ${meeting.type} needs ${days} days' notice (D-05 default, not signed off)` }]);
      }
      set.notice_sent_at = now;
      if (!meeting.record_date) set.record_date = iso(meeting.scheduled_at);
    }
    if (to === 'open') {
      const q = await this.quorum(meeting);
      if (!q.met) throw new AppError(422, 'QUORUM_NOT_MET', { detail: `${q.representedLots} of ${q.totalLots} lots represented; ${q.quorumPct}% is needed`, extensions: { quorum: q } });
      set.opened_at = now;
      await this.tx.updateTable('strata.motions').set({ status: 'open' }).where('meeting_id', '=', meetingId).where('status', '=', 'draft').execute();
    }
    if (to === 'closed') {
      set.closed_at = now;
      const motions = await this.tx.selectFrom('strata.motions').selectAll().where('meeting_id', '=', meetingId).where('status', '=', 'open').execute();
      for (const m of motions) {
        const vs = await this.tx.selectFrom('strata.votes').select(['choice', 'weight']).where('motion_id', '=', m.id).execute();
        const result = tally(vs.map((v) => ({ choice: v.choice as Choice, weight: Number(v.weight) })), m.resolution_type as ResolutionType);
        await this.tx.updateTable('strata.motions').set({ status: result.outcome, result: JSON.stringify({ ...result, lotsVoted: vs.length, weighting: m.weighting, rule: 'BR-ST-19 default (D-05, not signed off)' }) }).where('id', '=', m.id).execute();
        await this.record(`strata.motion.${result.outcome}`, 'motion', m.id as string, { status: result.outcome, result }, { motionId: m.id, meetingId, outcome: result.outcome });
      }
    }

    await this.tx.updateTable('strata.meetings').set(set).where('id', '=', meetingId).execute();
    await this.record(`strata.meeting.${to}`, 'meeting', meetingId, { status: to }, { meetingId, schemeId: meeting.scheme_id, from, to }, { status: from });
    return this.get(meetingId);
  }

  // ---------------------------------------------------------------------------------------------------- voting

  /** The open motion and its meeting (any reach check is done by the caller). */
  private async openMotion(motionId: string) {
    const motion = await this.tx.selectFrom('strata.motions').selectAll().where('id', '=', motionId).executeTakeFirst();
    if (!motion) throw Errors.notFound('Motion not found');
    const meeting = await this.tx.selectFrom('strata.meetings').selectAll().where('id', '=', motion.meeting_id).executeTakeFirstOrThrow();
    return { motion: motion as Row, meeting: meeting as Row };
  }

  /**
   * Who votes for a lot at this meeting: its proxy holder when one is lodged, otherwise its first nominated (primary)
   * owner on the record date (null when the lot has none).
   */
  private async voterFor(meeting: Row, lotId: string): Promise<{ contactId: string; proxyId: string | null } | null> {
    const proxy = await this.tx.selectFrom('strata.proxies').select(['id', 'proxy_contact_id']).where('meeting_id', '=', meeting.id).where('grantor_lot_id', '=', lotId).executeTakeFirst();
    if (proxy) return { contactId: proxy.proxy_contact_id as string, proxyId: proxy.id as string };
    const rd = iso(meeting.record_date ?? meeting.scheduled_at)!;
    const owner = await this.tx
      .selectFrom('strata.ownerships')
      .select('contact_id')
      .where('lot_id', '=', lotId)
      .where('is_primary', '=', true)
      .where('valid_from', '<=', rd)
      .where((eb) => eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', rd)]))
      .orderBy('valid_from')
      .executeTakeFirst();
    return owner ? { contactId: owner.contact_id as string, proxyId: null } : null;
  }

  /** Whether one of `contacts` is the lot's primary owner on the meeting's record date. */
  private async isPrimaryOwner(meeting: Row, lotId: string, contacts: string[]) {
    if (!contacts.length) return false;
    const rd = iso(meeting.record_date ?? meeting.scheduled_at)!;
    const row = await this.tx
      .selectFrom('strata.ownerships')
      .select('id')
      .where('lot_id', '=', lotId)
      .where('contact_id', 'in', contacts)
      .where('is_primary', '=', true)
      .where('valid_from', '<=', rd)
      .where((eb) => eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', rd)]))
      .executeTakeFirst();
    return Boolean(row);
  }

  /** The caller's contacts (a user may be linked to one contact per tenant; RBAC "own" resolves through it). */
  private async myContacts(): Promise<string[]> {
    if (!this.actorId) return [];
    const rows = await this.tx.selectFrom('platform.contacts').select('id').where('user_id', '=', this.actorId).execute();
    return rows.map((r) => r.id as string);
  }

  private async saveVote(motion: Row, meeting: Row, lotId: string, voter: { contactId: string; proxyId: string | null }, choice: Choice, channel: 'online' | 'staff') {
    const lot = await this.tx.selectFrom('strata.lots').select('entitlement').where('id', '=', lotId).executeTakeFirstOrThrow();
    const weight = motion.weighting === 'entitlement' ? Number(lot.entitlement) : 1;
    const now = this.clock.now();
    const existing = await this.tx.selectFrom('strata.votes').select(['id', 'choice']).where('motion_id', '=', motion.id).where('lot_id', '=', lotId).executeTakeFirst();
    const id = (existing?.id as string | undefined) ?? randomUUID();
    if (existing) await this.tx.updateTable('strata.votes').set({ choice, weight, voter_contact_id: voter.contactId, proxy_id: voter.proxyId, channel, updated_at: now }).where('id', '=', id).execute();
    else await this.tx.insertInto('strata.votes').values({ id, tenant_id: this.tenantId, motion_id: motion.id, lot_id: lotId, voter_contact_id: voter.contactId, proxy_id: voter.proxyId, choice, weight, channel, cast_at: now, updated_at: now }).execute();
    // Secret ballot: the audit says that a vote was cast (and changed), never what it was.
    const secret = Boolean(motion.secret_ballot);
    await this.record(
      existing ? 'strata.vote.change' : 'strata.vote.cast',
      'vote',
      id,
      { motionId: motion.id, lotId, channel, viaProxy: voter.proxyId !== null, ...(secret ? {} : { choice, weight }) },
      { motionId: motion.id, meetingId: meeting.id },
      existing && !secret ? { choice: existing.choice } : undefined,
    );
    return { motionId: motion.id as string, lotId, choice, weight, channel, viaProxy: voter.proxyId !== null, changed: Boolean(existing) };
  }

  private assertVoting(motion: Row, meeting: Row) {
    if (meeting.status !== 'open' || motion.status !== 'open') throw new AppError(409, 'VOTING_CLOSED', { detail: 'voting is open only while the meeting and the motion are open' });
  }

  /** A voter's own vote for a lot (strata.vote.cast): the lot's primary owner on the record date, or its proxy. */
  async castVote(motionId: string, lotId: string, choice: Choice) {
    const { motion, meeting } = await this.openMotion(motionId);
    const mine = await this.myContacts();
    // Motions of schemes where the caller has no vote are not acknowledged.
    const voter = mine.length ? await this.voterFor(meeting, lotId) : null;
    const lotInScheme = await this.tx.selectFrom('strata.lots').select('id').where('id', '=', lotId).where('scheme_id', '=', meeting.scheme_id).executeTakeFirst();
    if (!lotInScheme || !voter || !mine.includes(voter.contactId)) {
      // The lot's owner, when a proxy holds its vote, is told so (they were given notice of the meeting).
      if (lotInScheme && voter?.proxyId && (await this.isPrimaryOwner(meeting, lotId, mine))) {
        throw new AppError(403, 'PROXY_HOLDS_VOTE', { detail: "A proxy is lodged for this lot, so the proxy casts the lot's vote" });
      }
      const anyVote = await this.ballotLots(meeting, mine);
      if (!anyVote.length) throw Errors.notFound('Motion not found');
      // VALIDATION.md: a vote for a lot the caller does not hold is 403 NOT_ELIGIBLE (QA-D17).
      throw new AppError(403, 'NOT_ELIGIBLE', { detail: 'You do not hold the vote for this lot at this meeting' });
    }
    this.assertVoting(motion, meeting);
    return this.saveVote(motion, meeting, lotId, voter, choice, 'online');
  }

  /** Staff record a vote on a lot's behalf (e.g. onsite); the voter is the lot's proxy or primary owner. */
  async recordVote(motionId: string, lotId: string, choice: Choice) {
    const { motion, meeting } = await this.openMotion(motionId);
    await this.scheme(meeting.scheme_id as string).catch(() => {
      throw Errors.notFound('Motion not found');
    });
    const lot = await this.tx.selectFrom('strata.lots').select('id').where('id', '=', lotId).where('scheme_id', '=', meeting.scheme_id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!lot) throw Errors.validation([{ path: '/lotId', code: 'NOT_FOUND', message: 'no lot with this id in the scheme' }]);
    this.assertVoting(motion, meeting);
    const voter = await this.voterFor(meeting, lotId);
    if (!voter) throw Errors.validation([{ path: '/lotId', code: 'NO_VOTER', message: 'the lot has no owner on the record date and no proxy' }]);
    return this.saveVote(motion, meeting, lotId, voter, choice, 'staff');
  }

  /** Lots of the meeting's scheme whose vote the caller's contacts hold. */
  private async ballotLots(meeting: Row, mine: string[]) {
    if (!mine.length) return [];
    const lots = await this.lotsOf(meeting.scheme_id as string);
    const out: Array<{ id: string; lotNumber: string; viaProxy: boolean }> = [];
    for (const l of lots) {
      const v = await this.voterFor(meeting, l.id as string);
      if (v && mine.includes(v.contactId)) out.push({ id: l.id as string, lotNumber: l.lot_number as string, viaProxy: v.proxyId !== null });
    }
    return out;
  }

  /** The caller's ballot for a meeting: its motions, the lots whose vote they hold and their current choice for each. */
  async ballot(meetingId: string) {
    const meeting = await this.tx.selectFrom('strata.meetings').selectAll().where('id', '=', meetingId).executeTakeFirst();
    const mine = await this.myContacts();
    const lots = meeting ? await this.ballotLots(meeting as Row, mine) : [];
    if (!meeting || !lots.length || !['notice_issued', 'open', 'closed', 'minutes_published'].includes(meeting.status as string)) throw Errors.notFound('Meeting not found');
    const motions = await this.tx.selectFrom('strata.motions').selectAll().where('meeting_id', '=', meetingId).orderBy('number').execute();
    const votes = motions.length
      ? await this.tx.selectFrom('strata.votes').select(['motion_id', 'lot_id', 'choice']).where('motion_id', 'in', motions.map((m) => m.id as string)).where('lot_id', 'in', lots.map((l) => l.id)).execute()
      : [];
    const choiceOf = new Map(votes.map((v) => [`${v.motion_id}:${v.lot_id}`, v.choice as Choice]));
    return {
      meeting: this.meetingDto(meeting as Row),
      lots: lots.map((l) => ({ lotId: l.id, lotNumber: l.lotNumber, viaProxy: l.viaProxy })),
      motions: motions.map((m) => ({
        id: m.id,
        number: Number(m.number),
        title: m.title,
        body: m.body ?? null,
        resolutionType: m.resolution_type,
        secretBallot: Boolean(m.secret_ballot),
        status: m.status,
        // results are shown once the motion is decided; the voter always sees their own current choice
        result: m.status === 'carried' || m.status === 'lost' ? ((m.result as Row | null) ?? null) : null,
        myVotes: lots.map((l) => ({ lotId: l.id, choice: choiceOf.get(`${m.id}:${l.id}`) ?? null })),
      })),
    };
  }

  /** Meetings (notice issued or later) where the caller holds a vote, soonest first. */
  async myMeetings() {
    const mine = await this.myContacts();
    if (!mine.length) return { data: [] };
    const meetings = await this.tx.selectFrom('strata.meetings').selectAll().where('status', 'in', ['notice_issued', 'open']).orderBy('scheduled_at').execute();
    const out = [];
    for (const m of meetings) if ((await this.ballotLots(m as Row, mine)).length) out.push(this.meetingDto(m as Row));
    return { data: out };
  }
}
