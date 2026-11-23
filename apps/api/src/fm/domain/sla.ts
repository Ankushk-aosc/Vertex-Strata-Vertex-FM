/**
 * SLA due times (WF-19; BR-FM-01..03). The matrix is PROPOSED: definitions are UNKNOWN (U-26, decision D-10).
 * Assumptions (flagged for D-10): "bd" (business day) = one working day of the default Mon–Fri 08:00–17:00 calendar
 * = 540 minutes; only P1 runs 24×7, P2–P4 use the policy's business calendar.
 */
import { ALWAYS, type BusinessCalendar, addBusinessMinutes, businessMinutesBetween } from '@vertex/domain-kit';

export type Priority = 'P1' | 'P2' | 'P3' | 'P4';
export interface SlaTarget {
  responseMinutes: number;
  completionMinutes: number;
  clock: '24x7' | 'business';
}

const BD = 540;
/** BR-FM-01 default matrix (PROPOSED). */
export const DEFAULT_SLA_MATRIX: Record<Priority, SlaTarget> = {
  P1: { responseMinutes: 60, completionMinutes: 240, clock: '24x7' },
  P2: { responseMinutes: 240, completionMinutes: 1_440, clock: 'business' },
  P3: { responseMinutes: BD, completionMinutes: 5 * BD, clock: 'business' },
  P4: { responseMinutes: 5 * BD, completionMinutes: 20 * BD, clock: 'business' },
};

export const clockFor = (t: SlaTarget, cal: BusinessCalendar) => (t.clock === '24x7' ? ALWAYS(cal.timeZone) : cal);

export interface Pause {
  from: Date;
  to: Date;
}

/**
 * BR-FM-02: time in on_hold does not count. The due time is the instant at which working time elapsed outside
 * pauses reaches the target (FT-FM-10: on_hold 2 h → due extended by the paused working time).
 */
export function dueWithPauses(start: Date, targetMinutes: number, calendar: BusinessCalendar, pauses: readonly Pause[] = []): Date {
  let due = addBusinessMinutes(start, targetMinutes, calendar);
  for (const p of [...pauses].sort((a, b) => a.from.getTime() - b.from.getTime())) {
    if (p.from >= due) break;
    due = addBusinessMinutes(due, businessMinutesBetween(p.from, p.to, calendar), calendar);
  }
  return due;
}

export function slaDueTimes(createdAt: Date, priority: Priority, calendar: BusinessCalendar, pauses: readonly Pause[] = [], matrix = DEFAULT_SLA_MATRIX) {
  const t = matrix[priority];
  const cal = clockFor(t, calendar);
  return { responseDueAt: dueWithPauses(createdAt, t.responseMinutes, cal, pauses), completeDueAt: dueWithPauses(createdAt, t.completionMinutes, cal, pauses) };
}

export type SlaState = 'on_track' | 'at_risk' | 'breached';

/** BR-FM-03: at risk at 80 % of the target elapsed, breached at 100 %. */
export function slaState(start: Date, now: Date, targetMinutes: number, calendar: BusinessCalendar, pauses: readonly Pause[] = []): SlaState {
  const paused = pauses.filter((p) => p.from < now).reduce((s, p) => s + businessMinutesBetween(p.from, p.to < now ? p.to : now, calendar), 0);
  const elapsed = businessMinutesBetween(start, now, calendar) - paused;
  return elapsed >= targetMinutes ? 'breached' : elapsed >= 0.8 * targetMinutes ? 'at_risk' : 'on_track';
}
