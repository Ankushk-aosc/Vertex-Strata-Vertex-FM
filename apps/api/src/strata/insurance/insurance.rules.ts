/**
 * Strata insurance & compliance register rules (BACKEND_AUDIT M5; F-ST-14, WF-27, FR-ST-26, BR-ST-22). Pure, so the
 * service, the daily job and the unit tests share them.
 *
 * - BR-ST-22: an insurance renewal task is created 60 days before the policy ends (scheme override
 *   settings.insurance.renewalDays).
 * - Compliance items get the same kind of reminder before their due date. FR-ST-26 asks for reminders but names no
 *   period, so the same 60 days is used (INFERRED; scheme override settings.compliance.reminderDays).
 * - Status is derived from the dates, never stored, so it cannot go stale:
 *     policy: pending (not started) | active | expiring (inside the renewal window) | expired | renewed (replaced)
 *     item:   open | due_soon (inside the reminder window) | overdue | completed
 * Dates are calendar dates (YYYY-MM-DD); "today" is the caller's date.
 */

export const DEFAULT_RENEWAL_DAYS = 60;
export const DEFAULT_COMPLIANCE_REMINDER_DAYS = 60;

export type PolicyStatus = 'pending' | 'active' | 'expiring' | 'expired' | 'renewed';
export type ComplianceStatus = 'open' | 'due_soon' | 'overdue' | 'completed';

const DAY = 86_400_000;
const utc = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / DAY);
}

/** The calendar date `days` before `date`. */
export function minusDays(date: string, days: number): string {
  return new Date(utc(date) - days * DAY).toISOString().slice(0, 10);
}

/** A scheme setting in days, or the default when it is missing or not a whole number from 1 to 365. */
export function windowDays(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 365 ? n : fallback;
}

export function policyStatus(p: { startDate: string; endDate: string; renewed: boolean }, today: string, renewalDays: number): PolicyStatus {
  if (p.renewed) return 'renewed';
  if (daysBetween(today, p.endDate) < 0) return 'expired';
  if (daysBetween(today, p.startDate) > 0) return 'pending';
  return daysBetween(today, p.endDate) <= renewalDays ? 'expiring' : 'active';
}

export function complianceStatus(i: { dueDate: string; completed: boolean }, today: string, reminderDays: number): ComplianceStatus {
  if (i.completed) return 'completed';
  const left = daysBetween(today, i.dueDate);
  if (left < 0) return 'overdue';
  return left <= reminderDays ? 'due_soon' : 'open';
}

/** BR-ST-22: is the renewal task due? Inside the window (or past the end) and not yet replaced. */
export function renewalTaskDue(p: { endDate: string; renewed: boolean }, today: string, renewalDays: number): boolean {
  return !p.renewed && daysBetween(today, p.endDate) <= renewalDays;
}

/** Is the compliance reminder due? Inside the window (or overdue) and still open. */
export function complianceReminderDue(i: { dueDate: string; completed: boolean }, today: string, reminderDays: number): boolean {
  return !i.completed && daysBetween(today, i.dueDate) <= reminderDays;
}
