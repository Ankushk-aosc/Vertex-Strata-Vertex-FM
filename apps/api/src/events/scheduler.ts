import type { Clock } from '../core/clock';

/**
 * Clock-driven scheduler for repeatable jobs (docs/04-shared-platform/COMMON_SERVICES.md, Scheduler & outbox).
 * Each job has a schedule evaluated in a time zone; every period gets a stable bucket key (e.g. "levy-run:2026-11-24").
 * tick() fires each job at most once per bucket once its time has arrived. In the worker, the bucket key becomes the
 * BullMQ job id, so two scheduler instances (or a restart) cannot run the same period twice (FAILREC-12).
 * Tests inject FakeClock and call tick() after advancing it: firing is fully deterministic.
 */
export type Schedule =
  | { everyMinutes: number }
  | { dailyAt: string; timeZone: string }
  | { monthlyAt: string; day: number; timeZone: string };

export interface JobSpec {
  name: string;
  schedule: Schedule;
}

export interface Firing {
  job: string;
  bucket: string;
  key: string;
  at: Date;
}

/** Wall-clock parts of an instant in a time zone (DST-aware via Intl). */
export function zonedParts(at: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, day: Number(p.day), month: `${p.year}-${p.month}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  if (h === undefined || m === undefined || Number.isNaN(h) || Number.isNaN(m)) throw new Error(`bad time "${hhmm}"`);
  return h * 60 + m;
};

/** The bucket a schedule is in at `at`, or null if its time has not arrived yet in that bucket. */
export function dueBucket(schedule: Schedule, at: Date): string | null {
  if ('everyMinutes' in schedule) {
    const n = Math.floor(at.getTime() / 60_000 / schedule.everyMinutes);
    return new Date(n * schedule.everyMinutes * 60_000).toISOString();
  }
  const local = zonedParts(at, schedule.timeZone);
  if ('dailyAt' in schedule) return local.minutes >= toMinutes(schedule.dailyAt) ? local.date : null;
  if (local.day < schedule.day) return null;
  if (local.day === schedule.day && local.minutes < toMinutes(schedule.monthlyAt)) return null;
  return local.month;
}

export class Scheduler {
  private readonly last = new Map<string, string>();

  constructor(
    private readonly clock: Clock,
    private readonly jobs: readonly JobSpec[],
  ) {}

  /** Jobs that became due since the previous tick. */
  tick(): Firing[] {
    const at = this.clock.now();
    const out: Firing[] = [];
    for (const job of this.jobs) {
      const bucket = dueBucket(job.schedule, at);
      if (bucket === null || this.last.get(job.name) === bucket) continue;
      this.last.set(job.name, bucket);
      out.push({ job: job.name, bucket, key: `${job.name}:${bucket}`, at });
    }
    return out;
  }
}
