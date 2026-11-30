/**
 * The worker's scheduled jobs (worker.ts runs them). Kept apart from worker.ts, which starts the worker on import, so
 * tests can check what is scheduled.
 */
import { APPROVAL_EXPIRY_JOB } from './common/approvals/approvals.controller';
import { COMPLIANCE_EXPIRY_JOB } from './common/suppliers/suppliers.service';
import { INVARIANTS_JOB } from './events/invariants.job';
import type { JobSpec } from './events/scheduler';
import { PPM_GENERATOR_JOB } from './fm/ppm/ppm.service';
import { SLA_MONITOR_JOB } from './fm/work/sla-monitor.job';
import { ARREARS_JOB } from './strata/arrears/arrears.service';
import { LEVY_RUN_JOB } from './strata/finance/finance.controller';
import { INSURANCE_REMINDERS_JOB } from './strata/insurance/insurance.service';

export const SCHEDULED_JOBS: JobSpec[] = [
  { name: SLA_MONITOR_JOB, schedule: { everyMinutes: 5 } },
  { name: APPROVAL_EXPIRY_JOB, schedule: { everyMinutes: 60 } },
  { name: LEVY_RUN_JOB, schedule: { dailyAt: '02:00', timeZone: 'Australia/Brisbane' } },
  { name: ARREARS_JOB, schedule: { dailyAt: '02:30', timeZone: 'Australia/Brisbane' } },
  { name: PPM_GENERATOR_JOB, schedule: { dailyAt: '03:00', timeZone: 'Australia/Brisbane' } },
  { name: INVARIANTS_JOB, schedule: { dailyAt: '03:30', timeZone: 'Australia/Brisbane' } },
  { name: INSURANCE_REMINDERS_JOB, schedule: { dailyAt: '04:00', timeZone: 'Australia/Brisbane' } },
  { name: COMPLIANCE_EXPIRY_JOB, schedule: { dailyAt: '01:30', timeZone: 'Australia/Brisbane' } },
];
