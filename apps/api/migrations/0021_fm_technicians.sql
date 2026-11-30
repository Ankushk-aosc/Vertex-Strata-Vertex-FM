-- Up Migration
-- BACKEND_AUDIT M9 (FM technicians for in-house dispatch, FR-FM-11, API_CATALOG /fm/technicians): fm.technicians
-- existed (0001_baseline, forced RLS by the baseline loop) and was written only by the seed and tests. The API now
-- creates and edits technician profiles, so:
--   one profile per user in a tenant (a work order's assignment names one technician row per person);
--   a rate is never negative and a technician has at least one trade;
--   the region and calendar must be the tenant's own rows;
--   timestamps for the profile.
-- Additive; fails loudly rather than guessing if existing data breaks a rule. Number 0021: the next unused across
-- all branches, per CLAUDE.md.

ALTER TABLE fm.technicians
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT technicians_one_per_user UNIQUE (tenant_id, user_id),
  ADD CONSTRAINT technicians_rate_check CHECK (hourly_rate_cents >= 0),
  ADD CONSTRAINT technicians_trades_check CHECK (cardinality(trades) > 0),
  ADD CONSTRAINT technicians_region_fk FOREIGN KEY (region_id) REFERENCES fm.regions(id),
  ADD CONSTRAINT technicians_calendar_fk FOREIGN KEY (calendar_id) REFERENCES fm.business_calendars(id);

CREATE INDEX assignments_technician ON fm.assignments (tenant_id, technician_id, status);

-- Down Migration
DROP INDEX fm.assignments_technician;
ALTER TABLE fm.technicians DROP CONSTRAINT technicians_calendar_fk, DROP CONSTRAINT technicians_region_fk, DROP CONSTRAINT technicians_trades_check, DROP CONSTRAINT technicians_rate_check, DROP CONSTRAINT technicians_one_per_user, DROP COLUMN updated_at, DROP COLUMN created_at;
