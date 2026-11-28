/**
 * Technician availability for the dispatch board (BACKEND_AUDIT M9; FR-FM-11 "dispatch board with availability",
 * OPS_CENTRE_AND_PORTAL.md "technician availability"). Pure: the service passes the calendar and the bookings.
 *
 * For one local date: the working minutes of the technician's business calendar (holidays have none), the minutes
 * already booked by their live assignments (offered or accepted, scheduled that day) counted inside working time,
 * and available = there is working time left. A technician with no calendar has unknown working time (null), so
 * availability is unknown too: the screen says so rather than guessing.
 */
import { type BusinessCalendar, addDays, businessMinutesBetween, zonedInstant } from '@vertex/domain-kit';

export interface Booking {
  start: Date;
  end: Date;
}
export interface DayAvailability {
  date: string;
  workingMinutes: number | null;
  bookedMinutes: number;
  available: boolean | null;
}

export function dayAvailability(date: string, calendar: BusinessCalendar | null, bookings: readonly Booking[]): DayAvailability {
  if (!calendar) {
    return { date, workingMinutes: null, bookedMinutes: 0, available: null };
  }
  const dayStart = zonedInstant(date, '00:00', calendar.timeZone);
  const dayEnd = zonedInstant(addDays(date, 1), '00:00', calendar.timeZone);
  const workingMinutes = businessMinutesBetween(dayStart, dayEnd, calendar);
  // Merge the bookings clipped to the day first, so overlapping jobs are not counted twice.
  const spans = bookings
    .map((b) => [Math.max(b.start.getTime(), dayStart.getTime()), Math.min(b.end.getTime(), dayEnd.getTime())] as const)
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const [s, e] of spans) {
    const last = merged.at(-1);
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  const bookedMinutes = merged.reduce((sum, [s, e]) => sum + businessMinutesBetween(new Date(s), new Date(e), calendar), 0);
  return { date, workingMinutes, bookedMinutes, available: workingMinutes - bookedMinutes > 0 };
}
