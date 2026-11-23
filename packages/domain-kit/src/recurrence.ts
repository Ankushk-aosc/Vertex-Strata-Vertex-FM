/**
 * Planned-maintenance recurrence (docs/15-build/IMPLEMENTATION_GUIDE.md: "`rrule` npm lib; limit to DAILY+;
 * occurrences generated in tenant timezone"). PPM due dates are calendar dates (MaintenanceSchedule.due_date), so
 * occurrences are computed as floating local dates; `localDate(now, tz)` gives "today" in the tenant time zone.
 */
import { Frequency, RRule } from 'rrule';
import { localParts } from './business-time';

const ALLOWED = new Set([Frequency.DAILY, Frequency.WEEKLY, Frequency.MONTHLY, Frequency.YEARLY]);

const asFloating = (date: string) => new Date(`${date}T00:00:00Z`);
const toDate = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (date: string, n: number) => toDate(new Date(asFloating(date).getTime() + n * 86_400_000));

/** Parses an RRULE and rejects sub-daily frequencies and time-of-day parts. */
export function parseRRule(text: string, dtstart: string): RRule {
  const opts = RRule.parseString(text.replace(/^RRULE:/i, ''));
  if (opts.freq === undefined || !ALLOWED.has(opts.freq)) throw new RangeError('RRULE FREQ must be DAILY, WEEKLY, MONTHLY or YEARLY');
  if (opts.byhour || opts.byminute || opts.bysecond) throw new RangeError('RRULE time-of-day parts are not supported: due dates are calendar dates');
  return new RRule({ ...opts, dtstart: asFloating(dtstart), tzid: null });
}

/** Occurrence dates from `from` to `to` inclusive (local dates). */
export function occurrences(rrule: string, dtstart: string, from: string, to: string): string[] {
  return parseRRule(rrule, dtstart).between(asFloating(from), asFloating(to), true).map(toDate);
}

/** Today's date in the tenant time zone. */
export const localDate = (now: Date, timeZone: string) => localParts(now, timeZone).date;

export interface PlannedOccurrence {
  dueDate: string;
  /** BR-FM-04: the WO is created at due_date − lead_days. */
  generateOn: string;
}

/** BR-FM-05 / WORK_MANAGEMENT.md: occurrences for the next 364 days (52 weeks) from `today`, with their WO generation dates. */
export function plannedOccurrences(rrule: string, dtstart: string, today: string, leadDays = 7): PlannedOccurrence[] {
  if (!Number.isInteger(leadDays) || leadDays < 0) throw new RangeError('lead_days must be a non-negative integer');
  return occurrences(rrule, dtstart, today, addDays(today, 364)).map((dueDate) => ({ dueDate, generateOn: addDays(dueDate, -leadDays) }));
}
