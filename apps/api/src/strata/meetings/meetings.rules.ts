/**
 * Strata meeting and voting rules (BACKEND_AUDIT M3; F-ST-10; docs/03-strata/MEETINGS_AND_VOTING.md, BR-ST-18/19).
 * Pure, so they are unit tested apart from the database.
 *
 * Statutory meeting rules are UNKNOWN (U-24) and the decision is the product owner's (D-05). Every number here is the
 * documented default — default used, not signed off — and the per-scheme settings can override the configurable ones.
 */

export type MeetingType = 'agm' | 'egm' | 'committee';
export type MeetingStatus = 'draft' | 'notice_issued' | 'open' | 'closed' | 'minutes_published' | 'cancelled';
export type ResolutionType = 'ordinary' | 'special' | 'unanimous' | 'committee';
export type Choice = 'for' | 'against' | 'abstain';

/**
 * Notice period in days (MEETINGS_AND_VOTING.md: "21 days (AGM) / 7 days (committee), configurable per jurisdiction").
 * EGM is not stated there; it takes the AGM period (INFERRED). Override: scheme settings.meetings.noticeDays.
 */
export const DEFAULT_NOTICE_DAYS: Record<MeetingType, number> = { agm: 21, egm: 21, committee: 7 };

/** Meeting lifecycle: draft → notice_issued → open → closed → minutes_published, or cancelled before it closes. */
export const MEETING_TRANSITIONS: Record<MeetingStatus, MeetingStatus[]> = {
  draft: ['notice_issued', 'cancelled'],
  notice_issued: ['open', 'cancelled'],
  open: ['closed'],
  closed: ['minutes_published'],
  minutes_published: [],
  cancelled: [],
};

export const canMove = (from: MeetingStatus, to: MeetingStatus) => MEETING_TRANSITIONS[from].includes(to);

/** True when the meeting is at least `noticeDays` after the notice is issued. */
export function noticePeriodMet(scheduledAt: Date, issuedAt: Date, noticeDays: number): boolean {
  return scheduledAt.getTime() - issuedAt.getTime() >= noticeDays * 86_400_000;
}

/** Quorum: lots represented (present or by proxy) are at least quorumPct % of the scheme's lots ("checked at open"). */
export function quorumMet(representedLots: number, totalLots: number, quorumPct: number): boolean {
  return totalLots > 0 && representedLots * 100 >= quorumPct * totalLots;
}

export interface Tally {
  for: number;
  against: number;
  abstain: number;
  /** Votes cast for the threshold: for + against (abstentions are not counted as cast; INFERRED). */
  votesCast: number;
  outcome: 'carried' | 'lost';
}

/**
 * BR-ST-19 (⚖ U-24): ordinary (and committee) > 50 % of votes cast; special ≥ 75 %; unanimous = no votes against
 * and at least one for. Each vote carries its weight (1 per lot, or the lot entitlement — BR-ST-18).
 */
export function tally(votes: Array<{ choice: Choice; weight: number }>, resolution: ResolutionType): Tally {
  const sum = (c: Choice) => votes.filter((v) => v.choice === c).reduce((s, v) => s + v.weight, 0);
  const t = { for: sum('for'), against: sum('against'), abstain: sum('abstain') };
  const votesCast = t.for + t.against;
  let carried: boolean;
  switch (resolution) {
    case 'special':
      carried = votesCast > 0 && t.for * 4 >= votesCast * 3;
      break;
    case 'unanimous':
      carried = t.for > 0 && t.against === 0;
      break;
    default: // ordinary, committee
      carried = votesCast > 0 && t.for * 2 > votesCast;
  }
  return { ...t, votesCast, outcome: carried ? 'carried' : 'lost' };
}
