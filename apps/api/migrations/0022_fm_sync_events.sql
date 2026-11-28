-- Up Migration
-- BACKEND_AUDIT M10 (FM field app offline queue; FR-FM-10, NFR-13, US-33, POST /fm/me/sync): a technician's queued
-- actions are sent in one batch when the device is back online. Each action carries a clientEventId and is applied at
-- most once: its outcome (applied, or rejected with the reason) is kept here, so a replayed batch returns the same
-- outcome instead of applying an action twice (time entries are not idempotent on their own).
-- New table, forced RLS. Number 0022: the next unused across all branches, per CLAUDE.md.

CREATE TABLE fm.sync_events (
  tenant_id uuid NOT NULL,
  client_event_id uuid NOT NULL,
  user_id uuid NOT NULL,
  work_order_id uuid NOT NULL,
  type text NOT NULL CHECK (type IN ('transition', 'check_in', 'checklist', 'time_entry')),
  status text NOT NULL CHECK (status IN ('applied', 'rejected')),
  code text,
  detail text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, client_event_id),
  CHECK ((status = 'rejected') = (code IS NOT NULL))
);
SELECT platform.enable_tenant_rls('fm', 'sync_events');
GRANT SELECT, INSERT ON fm.sync_events TO app_user;
CREATE INDEX sync_events_work_order ON fm.sync_events (tenant_id, work_order_id);

-- Down Migration
DROP TABLE fm.sync_events;
