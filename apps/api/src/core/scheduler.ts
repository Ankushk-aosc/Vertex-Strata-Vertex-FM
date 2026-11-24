import { Inject, Injectable, Optional } from '@nestjs/common';
import { CLOCK, type Clock, SystemClock } from './clock';

export interface ScheduledJobDef {
  key: string;
  intervalMs: number;
  handler: (now: Date) => Promise<void>;
}

export interface JobExecutionRecord {
  key: string;
  lastRunAt: Date | null;
  isRunning: boolean;
  runCount: number;
}

@Injectable()
export class Scheduler {
  private readonly jobs = new Map<string, ScheduledJobDef>();
  private readonly status = new Map<string, { lastRunAt: Date | null; isRunning: boolean; runCount: number }>();
  private readonly clock: Clock;

  constructor(@Optional() @Inject(CLOCK) clock?: Clock) {
    this.clock = clock ?? new SystemClock();
  }

  /**
   * Registers a repeatable scheduled job.
   */
  registerJob(job: ScheduledJobDef): void {
    this.jobs.set(job.key, job);
    if (!this.status.has(job.key)) {
      this.status.set(job.key, { lastRunAt: null, isRunning: false, runCount: 0 });
    }
  }

  /**
   * Evaluates registered jobs and triggers those whose interval has elapsed against the Clock (FAILREC-12).
   */
  async tick(): Promise<string[]> {
    const executed: string[] = [];
    const now = this.clock.now();
    const nowMs = now.getTime();

    for (const [key, job] of this.jobs.entries()) {
      const state = this.status.get(key)!;
      if (state.isRunning) continue;

      const shouldRun = state.lastRunAt === null || nowMs - state.lastRunAt.getTime() >= job.intervalMs;

      if (shouldRun) {
        state.isRunning = true;
        try {
          await job.handler(now);
          state.lastRunAt = now;
          state.runCount++;
          executed.push(key);
        } finally {
          state.isRunning = false;
        }
      }
    }

    return executed;
  }

  /**
   * Manually runs a specific registered job immediately.
   */
  async trigger(key: string): Promise<boolean> {
    const job = this.jobs.get(key);
    if (!job) return false;

    const state = this.status.get(key)!;
    if (state.isRunning) return false;

    const now = this.clock.now();
    state.isRunning = true;
    try {
      await job.handler(now);
      state.lastRunAt = now;
      state.runCount++;
      return true;
    } finally {
      state.isRunning = false;
    }
  }

  getJobStatus(key: string): JobExecutionRecord | undefined {
    const state = this.status.get(key);
    if (!state) return undefined;
    return { key, ...state };
  }
}
