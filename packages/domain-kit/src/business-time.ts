/**
 * Business time (docs/15-build/IMPLEMENTATION_GUIDE.md: addBusinessMinutes(start, minutes, calendar) with holidays,
 * DST-safe). Instants are UTC Dates; calendars are wall-clock windows in an IANA time zone.
 */

export interface BusinessCalendar {
  timeZone: string;
  /** ISO weekday (1 = Monday … 7 = Sunday) → working windows "HH:MM"–"HH:MM" in local time; "24:00" ends the day. */
  weekly: Partial<Record<1 | 2 | 3 | 4 | 5 | 6 | 7, Array<[string, string]>>>;
  /** Local dates with no working time. */
  holidays?: readonly string[];
}

/** Every minute counts (P1, BR-FM-01 "24×7"). */
export const ALWAYS = (timeZone: string): BusinessCalendar => ({
  timeZone,
  weekly: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, [['00:00', '24:00']]])) as BusinessCalendar['weekly'],
});

/** Mon–Fri 08:00–17:00 (the documented example calendar). */
export const WEEKDAYS_8_TO_5 = (timeZone: string, holidays: readonly string[] = []): BusinessCalendar => ({
  timeZone,
  weekly: { 1: [['08:00', '17:00']], 2: [['08:00', '17:00']], 3: [['08:00', '17:00']], 4: [['08:00', '17:00']], 5: [['08:00', '17:00']] },
  holidays,
});

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(timeZone: string) {
  let f = fmtCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', weekday: 'short' });
    fmtCache.set(timeZone, f);
  }
  return f;
}

const WEEKDAY: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

export function localParts(at: Date, timeZone: string) {
  const p = Object.fromEntries(fmt(timeZone).formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, weekday: WEEKDAY[p.weekday!]!, hour: Number(p.hour), minute: Number(p.minute), second: Number(p.second) };
}

/** Offset (ms) of the zone at an instant: local wall time − UTC. */
function offsetAt(at: Date, timeZone: string): number {
  const p = localParts(at, timeZone);
  const [y, m, d] = p.date.split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!, p.hour, p.minute, p.second) - Math.floor(at.getTime() / 1000) * 1000;
}

/**
 * zonedInstant is a pure function of (date, hhmm, timeZone) but costs several Intl.formatToParts calls; the business-time
 * loops call it for every window edge of every day, so results are memoised (bounded: cleared when full).
 */
const zonedCache = new Map<string, number>();
const ZONED_CACHE_MAX = 50_000;

/** The instant of a local wall time. Non-existent times (DST gap) move forward; ambiguous times take the earlier instant. */
export function zonedInstant(date: string, hhmm: string, timeZone: string): Date {
  const key = `${timeZone}|${date}|${hhmm}`;
  let t = zonedCache.get(key);
  if (t === undefined) {
    t = computeZonedInstant(date, hhmm, timeZone);
    if (zonedCache.size >= ZONED_CACHE_MAX) zonedCache.clear();
    zonedCache.set(key, t);
  }
  return new Date(t);
}

function computeZonedInstant(date: string, hhmm: string, timeZone: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  const wall = Date.UTC(y!, m! - 1, d!, hh!, mm!);
  let t = wall - offsetAt(new Date(wall), timeZone);
  for (let i = 0; i < 3; i++) {
    const t2 = wall - offsetAt(new Date(t), timeZone);
    if (t2 === t) break;
    t = t2;
  }
  // Ambiguous (fall-back): prefer the earlier of the two candidates that both map to the wall time.
  const earlier = t - 3_600_000;
  const lp = localParts(new Date(earlier), timeZone);
  if (lp.date === date && lp.hour === hh && lp.minute === mm) return earlier;
  return t;
}

const nextDate = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + 1)).toISOString().slice(0, 10);
};

const weekdayOf = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  const w = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
  return w === 0 ? 7 : w;
};

/** Working windows of a local date as instants. */
function windowsOn(date: string, cal: BusinessCalendar): Array<[number, number]> {
  if (cal.holidays?.includes(date)) return [];
  const spans = cal.weekly[weekdayOf(date) as 1] ?? [];
  return spans.map(([from, to]) => [
    zonedInstant(date, from, cal.timeZone).getTime(),
    to === '24:00' ? zonedInstant(nextDate(date), '00:00', cal.timeZone).getTime() : zonedInstant(date, to, cal.timeZone).getTime(),
  ]);
}

const MAX_DAYS = 3_660;

/** start + `minutes` of working time in the calendar. */
export function addBusinessMinutes(start: Date, minutes: number, cal: BusinessCalendar): Date {
  if (!Number.isFinite(minutes) || minutes < 0) throw new RangeError('minutes must be >= 0');
  let remaining = minutes * 60_000;
  let cursor = start.getTime();
  let date = localParts(start, cal.timeZone).date;
  for (let i = 0; i < MAX_DAYS; i++) {
    for (const [ws, we] of windowsOn(date, cal)) {
      if (cursor >= we) continue;
      const from = Math.max(cursor, ws);
      if (remaining <= we - from) return new Date(from + remaining);
      remaining -= we - from;
      cursor = we;
    }
    date = nextDate(date);
  }
  throw new RangeError('calendar has no working time within 10 years');
}

/** Working minutes between two instants (for SLA elapsed time; pauses are subtracted by the caller). */
export function businessMinutesBetween(from: Date, to: Date, cal: BusinessCalendar): number {
  if (to <= from) return 0;
  let total = 0;
  let date = localParts(from, cal.timeZone).date;
  const end = to.getTime();
  for (let i = 0; i < MAX_DAYS; i++) {
    for (const [ws, we] of windowsOn(date, cal)) total += Math.max(0, Math.min(we, end) - Math.max(ws, from.getTime()));
    if (zonedInstant(date, '00:00', cal.timeZone).getTime() > end) break;
    date = nextDate(date);
  }
  return Math.round(total / 60_000);
}
