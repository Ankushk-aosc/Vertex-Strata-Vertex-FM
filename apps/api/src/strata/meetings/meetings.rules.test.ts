/** BACKEND_AUDIT M3: meeting and voting rules (defaults for D-05, not signed off). */
import { describe, expect, it } from 'vitest';
import { canMove, noticePeriodMet, quorumMet, tally } from './meetings.rules';

const votes = (...v: Array<[('for' | 'against' | 'abstain'), number]>) => v.map(([choice, weight]) => ({ choice, weight }));

describe('BR-ST-19 tally', () => {
  it('ordinary: carried with more than half of the votes cast; abstentions are not cast', () => {
    expect(tally(votes(['for', 3], ['against', 2]), 'ordinary').outcome).toBe('carried');
    expect(tally(votes(['for', 2], ['against', 2]), 'ordinary').outcome).toBe('lost'); // exactly half is not more
    expect(tally(votes(['for', 2], ['against', 1], ['abstain', 10]), 'ordinary')).toEqual({ for: 2, against: 1, abstain: 10, votesCast: 3, outcome: 'carried' });
    expect(tally([], 'ordinary').outcome).toBe('lost');
  });
  it('special: carried at 75 % or more of the votes cast', () => {
    expect(tally(votes(['for', 3], ['against', 1]), 'special').outcome).toBe('carried');
    expect(tally(votes(['for', 74], ['against', 26]), 'special').outcome).toBe('lost');
  });
  it('unanimous: no votes against and at least one for', () => {
    expect(tally(votes(['for', 5], ['abstain', 1]), 'unanimous').outcome).toBe('carried');
    expect(tally(votes(['for', 9], ['against', 1]), 'unanimous').outcome).toBe('lost');
    expect(tally(votes(['abstain', 3]), 'unanimous').outcome).toBe('lost');
  });
  it('counts weights (entitlement weighting, BR-ST-18)', () => {
    expect(tally(votes(['for', 10], ['against', 30]), 'ordinary').outcome).toBe('lost');
  });
});

describe('notice period and quorum', () => {
  const at = (iso: string) => new Date(iso);
  it('needs the full notice period before the meeting', () => {
    expect(noticePeriodMet(at('2027-03-22T09:00:00Z'), at('2027-03-01T09:00:00Z'), 21)).toBe(true);
    expect(noticePeriodMet(at('2027-03-22T08:59:00Z'), at('2027-03-01T09:00:00Z'), 21)).toBe(false);
  });
  it('quorum is the share of the scheme’s lots represented', () => {
    expect(quorumMet(1, 4, 25)).toBe(true);
    expect(quorumMet(2, 10, 25)).toBe(false);
    expect(quorumMet(0, 0, 25)).toBe(false);
  });
});

describe('meeting lifecycle', () => {
  it('follows draft → notice_issued → open → closed → minutes_published, cancellable until it opens', () => {
    expect(canMove('draft', 'notice_issued')).toBe(true);
    expect(canMove('notice_issued', 'open')).toBe(true);
    expect(canMove('open', 'closed')).toBe(true);
    expect(canMove('closed', 'minutes_published')).toBe(true);
    expect(canMove('notice_issued', 'cancelled')).toBe(true);
    expect(canMove('open', 'cancelled')).toBe(false);
    expect(canMove('draft', 'open')).toBe(false);
  });
});
