import { describe, expect, it } from 'vitest';
import { FakeClock } from '../core/clock';
import { Scheduler, dueBucket, zonedParts } from './scheduler';

const SYD = 'Australia/Sydney';

describe('Scheduler with an injected Clock (VX-006)', () => {
  it('fires an every-5-minutes job exactly once per 5-minute bucket as the clock advances', () => {
    const clock = new FakeClock('2026-11-24T00:00:30Z');
    const s = new Scheduler(clock, [{ name: 'sla-monitor', schedule: { everyMinutes: 5 } }]);
    const fired: string[] = [];
    for (let i = 0; i < 39; i++) {
      fired.push(...s.tick().map((f) => f.key));
      clock.advance(30_000); // 00:00:30 … 00:19:30 in 30-second steps
    }
    expect(fired).toEqual([
      'sla-monitor:2026-11-24T00:00:00.000Z',
      'sla-monitor:2026-11-24T00:05:00.000Z',
      'sla-monitor:2026-11-24T00:10:00.000Z',
      'sla-monitor:2026-11-24T00:15:00.000Z',
    ]);
  });

  it('fires a daily 02:00 Sydney job once per local day, and not before its time', () => {
    // 2026-11-24 01:00 AEDT = 2026-11-23T14:00Z
    const clock = new FakeClock('2026-11-23T14:00:00Z');
    const s = new Scheduler(clock, [{ name: 'levy-run', schedule: { dailyAt: '02:00', timeZone: SYD } }]);
    expect(s.tick()).toEqual([]); // 01:00 local — not yet (and yesterday's run is not replayed at 01:00 because it is a new day)
    clock.advance(60 * 60_000); // 02:00 local
    expect(s.tick().map((f) => f.key)).toEqual(['levy-run:2026-11-24']);
    clock.advance(6 * 60 * 60_000);
    expect(s.tick()).toEqual([]); // same local day
    clock.advance(18 * 60 * 60_000); // next day 02:00
    expect(s.tick().map((f) => f.key)).toEqual(['levy-run:2026-11-25']);
  });

  it('handles the Sydney daylight-saving changes (one run per day, 02:00 local)', () => {
    // DST starts 2026-10-04 (02:00 → 03:00): 02:00 does not exist; the run happens as soon as local time passes it.
    expect(dueBucket({ dailyAt: '02:00', timeZone: SYD }, new Date('2026-10-03T15:30:00Z'))).toBeNull(); // 01:30 AEST
    expect(dueBucket({ dailyAt: '02:00', timeZone: SYD }, new Date('2026-10-03T16:00:00Z'))).toBe('2026-10-04'); // 03:00 AEDT
    // DST ends 2027-04-04 (03:00 → 02:00): 02:00 happens twice, but the bucket is the local date, so one run.
    const clock = new FakeClock('2027-04-03T15:00:00Z'); // 02:00 AEDT
    const s = new Scheduler(clock, [{ name: 'levy-run', schedule: { dailyAt: '02:00', timeZone: SYD } }]);
    expect(s.tick().length).toBe(1);
    clock.advance(60 * 60_000); // 02:00 AEST again
    expect(s.tick().length).toBe(0);
  });

  it('fires a monthly job on the 1st at 04:00 local (penalties)', () => {
    const at = (iso: string) => dueBucket({ monthlyAt: '04:00', day: 1, timeZone: SYD }, new Date(iso));
    expect(at('2026-11-30T16:30:00Z')).toBeNull(); // 1 Dec 03:30 AEDT
    expect(at('2026-11-30T17:00:00Z')).toBe('2026-12'); // 1 Dec 04:00 AEDT
    expect(at('2026-12-15T00:00:00Z')).toBe('2026-12'); // later in the month: same bucket (no re-run)
  });

  it('zonedParts reports local wall time', () => {
    expect(zonedParts(new Date('2026-11-24T00:00:00Z'), SYD)).toMatchObject({ date: '2026-11-24', minutes: 11 * 60 });
  });
});
