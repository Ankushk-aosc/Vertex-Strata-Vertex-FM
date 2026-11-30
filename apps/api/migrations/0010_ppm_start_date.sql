-- Up Migration
-- VX-044: persist the RRULE anchor date on maintenance plans so monthly/periodic schedules do not shift day-to-day.
ALTER TABLE fm.maintenance_plans
  ADD COLUMN IF NOT EXISTS start_date date NOT NULL DEFAULT CURRENT_DATE;

-- Down Migration
ALTER TABLE fm.maintenance_plans
  DROP COLUMN IF EXISTS start_date;
