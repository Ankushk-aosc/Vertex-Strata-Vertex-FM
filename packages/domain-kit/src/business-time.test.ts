/** VX-040: business time (DST-safe, Australia/Sydney), RRULE occurrences, state machine. */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ALWAYS, WEEKDAYS_8_TO_5, addBusinessMinutes, businessMinutesBetween, localParts, zonedInstant } from './business-time';
import { localDate, occurrences, parseRRule, plannedOccurrences } from './recurrence';
import { StateTransitionError, defineMachine } from './state-machine';

const TZ = 'Australia/Sydney';
const at = (date: string, hhmm: string) => zonedInstant(date, hhmm, TZ);
const local = (d: Date) => {
  const p = localParts(d, TZ);
  return `${p.date} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
};

describe('addBusinessMinutes', () => {
  const cal = WEEKDAYS_8_TO_5(TZ);

  it('VX-040 AC1: P3 (1 business day = 540 min) created Friday 16:30 on Mon–Fri 08–17 → due Monday 16:30', () => {
    expect(local(addBusinessMinutes(at('2026-11-27', '16:30'), 540, cal))).toBe('2026-11-30 16:30');
  });

  it('starts at the next window when created out of hours, and skips holidays', () => {
    expect(local(addBusinessMinutes(at('2026-11-28', '10:00'), 60, cal))).toBe('2026-11-30 09:00'); // Saturday
    expect(local(addBusinessMinutes(at('2026-11-30', '06:00'), 0, cal))).toBe('2026-11-30 08:00');
    const withHoliday = WEEKDAYS_8_TO_5(TZ, ['2026-12-25']);
    expect(local(addBusinessMinutes(at('2026-12-24', '16:00'), 120, withHoliday))).toBe('2026-12-28 09:00');
  });

  it('DST start (Sun 4 Oct 2026, 02:00 → 03:00): 24×7 adds elapsed time, not wall time', () => {
    const start = at('2026-10-03', '23:00');
    const due = addBusinessMinutes(start, 240, ALWAYS(TZ));
    expect(due.getTime() - start.getTime()).toBe(240 * 60_000);
    expect(local(due)).toBe('2026-10-04 04:00');
    expect(businessMinutesBetween(at('2026-10-04', '00:00'), at('2026-10-05', '00:00'), ALWAYS(TZ))).toBe(23 * 60);
  });

  it('DST end (Sun 5 Apr 2026, 03:00 → 02:00): the repeated hour is counted once per instant', () => {
    const start = at('2026-04-04', '23:00');
    const due = addBusinessMinutes(start, 240, ALWAYS(TZ));
    expect(local(due)).toBe('2026-04-05 02:00');
    expect(businessMinutesBetween(at('2026-04-05', '00:00'), at('2026-04-06', '00:00'), ALWAYS(TZ))).toBe(25 * 60);
  });

  it('business windows keep their wall-clock hours across a DST change', () => {
    expect(local(addBusinessMinutes(at('2026-10-02', '16:00'), 120, cal))).toBe('2026-10-05 09:00');
    expect(local(addBusinessMinutes(at('2026-04-02', '16:00'), 660, cal))).toBe('2026-04-06 09:00'); // 60 Thu + 540 Fri + 60 Mon (after DST ends Sun 5 Apr)
  });

  it('resolves non-existent local times forward and ambiguous ones to the earlier instant', () => {
    expect(local(at('2026-10-04', '02:30'))).toBe('2026-10-04 03:30');
    expect(at('2026-04-05', '02:30').toISOString()).toBe('2026-04-04T15:30:00.000Z');
  });

  it('round-trips: minutes between start and start + n equals n', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 * 365 * 24 * 60 }), fc.integer({ min: 0, max: 20_000 }), (offsetMin, n) => {
        const start = new Date(Date.UTC(2026, 0, 1) + offsetMin * 60_000);
        return businessMinutesBetween(start, addBusinessMinutes(start, n, cal), cal) === n;
      }),
      { numRuns: 300 },
    );
  }, 30_000);

  it('rejects negative minutes and calendars with no working time', () => {
    expect(() => addBusinessMinutes(new Date(), -1, cal)).toThrow(RangeError);
    expect(() => addBusinessMinutes(new Date(), 1, { timeZone: TZ, weekly: {} })).toThrow(RangeError);
  });
});

describe('RRULE occurrences (rrule lib, DAILY or coarser)', () => {
  it('VX-040 AC3: monthly plan with lead 7 → 52 weeks of due dates and generation dates', () => {
    const occ = plannedOccurrences('FREQ=MONTHLY;BYMONTHDAY=15', '2026-01-15', '2026-11-23', 7);
    expect(occ.map((o) => o.dueDate)).toEqual([
      '2026-12-15', '2027-01-15', '2027-02-15', '2027-03-15', '2027-04-15', '2027-05-15',
      '2027-06-15', '2027-07-15', '2027-08-15', '2027-09-15', '2027-10-15', '2027-11-15',
    ]);
    expect(occ[0]).toEqual({ dueDate: '2026-12-15', generateOn: '2026-12-08' });
    expect(occ[2]).toEqual({ dueDate: '2027-02-15', generateOn: '2027-02-08' });
    expect(occ.every((o) => o.dueDate <= '2027-11-22')).toBe(true);
  });

  it('supports weekly BYDAY, nth weekday and intervals', () => {
    expect(occurrences('FREQ=WEEKLY;BYDAY=MO,TH', '2026-11-23', '2026-11-23', '2026-12-03')).toEqual(['2026-11-23', '2026-11-26', '2026-11-30', '2026-12-03']);
    expect(occurrences('FREQ=MONTHLY;BYDAY=-1FR', '2026-01-01', '2026-01-01', '2026-03-31')).toEqual(['2026-01-30', '2026-02-27', '2026-03-27']);
    expect(occurrences('FREQ=YEARLY;INTERVAL=2', '2025-07-01', '2026-01-01', '2030-01-01')).toEqual(['2027-07-01', '2029-07-01']);
  });

  it('rejects sub-daily frequencies and time-of-day parts', () => {
    expect(() => parseRRule('FREQ=HOURLY', '2026-01-01')).toThrow(RangeError);
    expect(() => parseRRule('FREQ=DAILY;BYHOUR=9', '2026-01-01')).toThrow(RangeError);
  });

  it('works out "today" in the tenant time zone', () => {
    expect(localDate(new Date('2026-11-23T14:30:00Z'), TZ)).toBe('2026-11-24');
    expect(localDate(new Date('2026-11-23T12:00:00Z'), TZ)).toBe('2026-11-23');
  });
});

describe('defineMachine', () => {
  const m = defineMachine<'a' | 'b' | 'c', { allowed: boolean }>(['a', 'b', 'c'], [
    { from: ['a'], to: 'b', guards: [(c) => (c.allowed ? { ok: true } : { ok: false, code: 'NOPE', message: 'no' })] },
    { from: ['b'], to: 'c' },
  ]);

  it('applies declared transitions and reports guard and undeclared failures', () => {
    expect(m.transition('a', 'b', { allowed: true })).toBe('b');
    expect(() => m.transition('a', 'b', { allowed: false })).toThrow(expect.objectContaining({ code: 'NOPE' }));
    expect(() => m.transition('a', 'c', { allowed: true })).toThrow(StateTransitionError);
    expect(() => m.transition('a', 'c', { allowed: true })).toThrow(expect.objectContaining({ code: 'INVALID_STATE_TRANSITION' }));
    expect(m.next('a')).toEqual(['b']);
  });
});
