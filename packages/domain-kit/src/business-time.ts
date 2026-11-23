/**
 * Business-Time and SLA Priority Matrix (docs/03-fm/WORK_MANAGEMENT.md, D-10).
 * Calculates response and resolution due dates taking into account working hours, weekends,
 * public holidays, and timezone daylight saving shifts.
 */

export type Priority = 'P1' | 'P2' | 'P3' | 'P4';

export interface BusinessHours {
  startHour: number; // e.g. 8 (08:00)
  startMinute: number;
  endHour: number; // e.g. 17 (17:00)
  endMinute: number;
}

export interface BusinessCalendar {
  timeZone: string; // e.g. 'Australia/Sydney'
  workDays: number[]; // 1 = Mon, ..., 5 = Fri
  businessHours: BusinessHours;
  holidays?: string[]; // YYYY-MM-DD
}

export const DEFAULT_BUSINESS_CALENDAR: BusinessCalendar = {
  timeZone: 'Australia/Sydney',
  workDays: [1, 2, 3, 4, 5], // Monday through Friday
  businessHours: {
    startHour: 8,
    startMinute: 0,
    endHour: 17,
    endMinute: 0,
  },
  holidays: [],
};

export interface SlaDefinition {
  responseMinutes: number;
  resolutionMinutes: number;
  is24x7: boolean;
}

/**
 * Standard FM Priority Matrix (D-10):
 * - P1: Emergency — 2h response, 4h resolution (24x7 calendar clock)
 * - P2: Urgent — 4h response, 24h resolution (business hours)
 * - P3: Standard — 24h response, 72h resolution (business hours)
 * - P4: Low / Scheduled — 48h response, 120h resolution (business hours)
 */
export const SLA_POLICIES: Record<Priority, SlaDefinition> = {
  P1: { responseMinutes: 2 * 60, resolutionMinutes: 4 * 60, is24x7: true },
  P2: { responseMinutes: 4 * 60, resolutionMinutes: 24 * 60, is24x7: false },
  P3: { responseMinutes: 24 * 60, resolutionMinutes: 72 * 60, is24x7: false },
  P4: { responseMinutes: 48 * 60, resolutionMinutes: 120 * 60, is24x7: false },
};

export interface SlaTargets {
  priority: Priority;
  responseDue: Date;
  resolutionDue: Date;
}

function getZonedParts(date: Date, timeZone: string): {
  year: number;
  month: number;
  day: number;
  dayOfWeek: number;
  hour: number;
  minute: number;
  isoDate: string;
} {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  let year = 0,
    month = 0,
    day = 0,
    hour = 0,
    minute = 0;
  let weekdayStr = '';

  for (const p of parts) {
    if (p.type === 'year') year = Number.parseInt(p.value, 10);
    else if (p.type === 'month') month = Number.parseInt(p.value, 10);
    else if (p.type === 'day') day = Number.parseInt(p.value, 10);
    else if (p.type === 'hour') hour = Number.parseInt(p.value, 10);
    else if (p.type === 'minute') minute = Number.parseInt(p.value, 10);
    else if (p.type === 'weekday') weekdayStr = p.value;
  }

  // Convert weekday string to 0 (Sun) - 6 (Sat)
  const weekdays: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const dayOfWeek = weekdays[weekdayStr] ?? 0;

  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const isoDate = `${year}-${mm}-${dd}`;

  return { year, month, day, dayOfWeek, hour, minute, isoDate };
}

/**
 * Checks whether the given date falls on a working day in the specified calendar.
 */
export function isWorkingDay(date: Date, calendar: BusinessCalendar): boolean {
  const { dayOfWeek, isoDate } = getZonedParts(date, calendar.timeZone);
  if (!calendar.workDays.includes(dayOfWeek)) return false;
  if (calendar.holidays && calendar.holidays.includes(isoDate)) return false;
  return true;
}

/**
 * Adds business minutes to a starting timestamp using the business calendar.
 * If the start date is outside business hours, it advances to the start of the next business period before adding.
 */
export function addBusinessMinutes(start: Date, minutesToAdd: number, calendar: BusinessCalendar = DEFAULT_BUSINESS_CALENDAR): Date {
  if (minutesToAdd <= 0) return new Date(start.getTime());

  let current = new Date(start.getTime());
  let remainingMinutes = minutesToAdd;

  const { startHour, startMinute, endHour, endMinute } = calendar.businessHours;
  const businessStartMinutes = startHour * 60 + startMinute;
  const businessEndMinutes = endHour * 60 + endMinute;
  const dailyWorkMinutes = businessEndMinutes - businessStartMinutes;

  if (dailyWorkMinutes <= 0) {
    throw new Error('Business hours definition is invalid (end <= start)');
  }

  while (remainingMinutes > 0) {
    const zoned = getZonedParts(current, calendar.timeZone);
    const isWorkDay = calendar.workDays.includes(zoned.dayOfWeek) && !(calendar.holidays?.includes(zoned.isoDate));

    const currentMinuteOfDay = zoned.hour * 60 + zoned.minute;

    if (!isWorkDay || currentMinuteOfDay >= businessEndMinutes) {
      // Advance to next day at 00:00, or step ahead in 1-hour increments until inside a workday
      const step = Math.max(1, (24 * 60 - currentMinuteOfDay));
      current = new Date(current.getTime() + step * 60 * 1000);
      continue;
    }

    if (currentMinuteOfDay < businessStartMinutes) {
      // Advance to the start of business hours today
      const diffMinutes = businessStartMinutes - currentMinuteOfDay;
      current = new Date(current.getTime() + diffMinutes * 60 * 1000);
      continue;
    }

    // Currently inside business hours
    const availableToday = businessEndMinutes - currentMinuteOfDay;
    if (remainingMinutes <= availableToday) {
      current = new Date(current.getTime() + remainingMinutes * 60 * 1000);
      remainingMinutes = 0;
    } else {
      current = new Date(current.getTime() + availableToday * 60 * 1000);
      remainingMinutes -= availableToday;
    }
  }

  return current;
}

/**
 * Calculates response and resolution SLA deadlines from a starting time and priority.
 */
export function calculateSlaTarget(
  start: Date,
  priority: Priority,
  calendar: BusinessCalendar = DEFAULT_BUSINESS_CALENDAR,
): SlaTargets {
  const policy = SLA_POLICIES[priority];

  if (policy.is24x7) {
    // 24x7: wall-clock time
    const responseDue = new Date(start.getTime() + policy.responseMinutes * 60 * 1000);
    const resolutionDue = new Date(start.getTime() + policy.resolutionMinutes * 60 * 1000);
    return { priority, responseDue, resolutionDue };
  }

  const responseDue = addBusinessMinutes(start, policy.responseMinutes, calendar);
  const resolutionDue = addBusinessMinutes(start, policy.resolutionMinutes, calendar);

  return { priority, responseDue, resolutionDue };
}

/**
 * Pauses the SLA clock while a work order is on hold (FT-FM-10).
 * Adjusts the due date by shifting it by the exact duration spent on hold.
 */
export function calculateAdjustedSlaTarget(originalDue: Date, heldAt: Date, resumedAt: Date): Date {
  const holdDurationMs = Math.max(0, resumedAt.getTime() - heldAt.getTime());
  return new Date(originalDue.getTime() + holdDurationMs);
}
