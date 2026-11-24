-- U-33 retention classifications. A shared table must identify the policy that
-- applies to each row before automatic cleanup can safely select it.

ALTER TABLE platform.notifications
  ADD COLUMN retention_class text NOT NULL DEFAULT 'business'
  CHECK (retention_class IN ('transient', 'business', 'statutory'));

CREATE INDEX notifications_retention_cleanup
  ON platform.notifications (tenant_id, retention_class, created_at);

ALTER TABLE platform.audit_events
  ADD COLUMN audit_class text NOT NULL DEFAULT 'business'
  CHECK (audit_class IN ('business', 'security'));

CREATE INDEX audit_events_retention_lookup
  ON platform.audit_events (tenant_id, audit_class, occurred_at);

ALTER TABLE fm.work_orders
  ADD COLUMN record_class text NOT NULL DEFAULT 'ordinary'
  CHECK (record_class IN ('ordinary', 'building', 'safety'));

CREATE INDEX work_orders_retention_lookup
  ON fm.work_orders (tenant_id, record_class, completed_at);

COMMENT ON COLUMN platform.notifications.retention_class IS
  'Retention policy selector: transient=90-day default, business=2-year default, statutory=jurisdiction rule.';
COMMENT ON COLUMN platform.audit_events.audit_class IS
  'Retention policy selector: business=7-year default, security=12-month default.';
COMMENT ON COLUMN fm.work_orders.record_class IS
  'Retention policy selector: ordinary, building, or safety/statutory record.';
