/**
 * Planned Preventive Maintenance (PPM) 52-Week RRULE Generator (docs/03-fm/WORK_MANAGEMENT.md, FT-FM-04).
 * Generates deterministic recurring occurrence dates over a configurable horizon (default 52 weeks).
 */

export type RRuleFrequency =
  | 'daily'
  | 'weekly'
  | 'fortnightly'
  | 'monthly'
  | 'quarterly'
  | 'semi_annually'
  | 'annually';

export interface OccurrenceOptions {
  startDate: Date;
  frequency: RRuleFrequency;
  interval?: number; // default 1
  horizonWeeks?: number; // default 52
  maxCount?: number;
  until?: Date;
}

export function generateOccurrences(options: OccurrenceOptions): Date[] {
  const occurrences: Date[] = [];
  const interval = Math.max(1, options.interval ?? 1);
  const horizonMs = (options.horizonWeeks ?? 52) * 7 * 24 * 60 * 60 * 1000;
  const maxEndMs = options.startDate.getTime() + horizonMs;
  const effectiveEndMs = options.until ? Math.min(options.until.getTime(), maxEndMs) : maxEndMs;
  const maxCount = options.maxCount ?? Number.POSITIVE_INFINITY;

  let current = new Date(options.startDate.getTime());

  while (current.getTime() <= effectiveEndMs && occurrences.length < maxCount) {
    occurrences.push(new Date(current.getTime()));

    // Advance based on frequency
    const next = new Date(current.getTime());
    switch (options.frequency) {
      case 'daily':
        next.setUTCDate(next.getUTCDate() + interval);
        break;
      case 'weekly':
        next.setUTCDate(next.getUTCDate() + interval * 7);
        break;
      case 'fortnightly':
        next.setUTCDate(next.getUTCDate() + interval * 14);
        break;
      case 'monthly':
        next.setUTCMonth(next.getUTCMonth() + interval);
        break;
      case 'quarterly':
        next.setUTCMonth(next.getUTCMonth() + interval * 3);
        break;
      case 'semi_annually':
        next.setUTCMonth(next.getUTCMonth() + interval * 6);
        break;
      case 'annually':
        next.setUTCFullYear(next.getUTCFullYear() + interval);
        break;
    }

    current = next;
  }

  return occurrences;
}

/**
 * Calculates whether a planned maintenance job is due for generation given a lead time.
 * e.g., if target due date is in 14 days and lead days is 14, it is due today.
 */
export function isJobDueForGeneration(occurrenceDate: Date, leadDays: number, asOfDate: Date): boolean {
  const triggerMs = occurrenceDate.getTime() - leadDays * 24 * 60 * 60 * 1000;
  return asOfDate.getTime() >= triggerMs;
}
