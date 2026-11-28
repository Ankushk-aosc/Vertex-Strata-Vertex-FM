import { WEEKDAYS_8_TO_5 } from '@vertex/domain-kit';
import { describe, expect, it } from 'vitest';
import { dayAvailability } from './technicians.rules';

const SYD = 'Australia/Sydney';
const cal = WEEKDAYS_8_TO_5(SYD, ['2026-12-25']);
const at = (s: string) => new Date(s);

describe('BACKEND_AUDIT M9: technician availability', () => {
  it('a free weekday has the calendar’s 9 working hours available', () => {
    expect(dayAvailability('2026-12-01', cal, [])).toEqual({ date: '2026-12-01', workingMinutes: 540, bookedMinutes: 0, available: true });
  });

  it('counts booked time inside working hours only, merging overlaps', () => {
    // 09:00–11:00 and 10:00–12:00 local overlap: 3 h; 16:00–19:00 counts only until 17:00: 1 h.
    const r = dayAvailability('2026-12-01', cal, [
      { start: at('2026-11-30T22:00:00Z'), end: at('2026-12-01T00:00:00Z') },
      { start: at('2026-11-30T23:00:00Z'), end: at('2026-12-01T01:00:00Z') },
      { start: at('2026-12-01T05:00:00Z'), end: at('2026-12-01T08:00:00Z') },
    ]);
    expect(r).toMatchObject({ workingMinutes: 540, bookedMinutes: 240, available: true });
  });

  it('a fully booked day, a weekend and a holiday are not available', () => {
    expect(dayAvailability('2026-12-01', cal, [{ start: at('2026-11-30T20:00:00Z'), end: at('2026-12-01T07:00:00Z') }])).toMatchObject({ bookedMinutes: 540, available: false });
    expect(dayAvailability('2026-12-05', cal, [])).toMatchObject({ workingMinutes: 0, available: false }); // Saturday
    expect(dayAvailability('2026-12-25', cal, [])).toMatchObject({ workingMinutes: 0, available: false });
  });

  it('a booking on another day does not count; no calendar means unknown', () => {
    expect(dayAvailability('2026-12-02', cal, [{ start: at('2026-11-30T22:00:00Z'), end: at('2026-12-01T00:00:00Z') }]).bookedMinutes).toBe(0);
    expect(dayAvailability('2026-12-01', null, [])).toEqual({ date: '2026-12-01', workingMinutes: null, bookedMinutes: 0, available: null });
  });
});
