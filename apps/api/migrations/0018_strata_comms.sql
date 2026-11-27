-- Up Migration
-- BACKEND_AUDIT M4 (Strata Comms & Wall, F-ST-11/13, WF-12; docs/03-strata/OWNER_PORTAL_AND_COMMS.md): campaigns,
-- campaign_recipients and wall_posts existed (0001_baseline) with no API. The Comms API now writes them, so:
--   campaign: draft -> sent; category operational | statutory (statutory ignores opt-outs, BR-SH-04); channels a
--             non-empty subset of email, sms, in_app; edits after a test send clear tested_at, so a send always
--             follows a test of what is sent (BR-ST-21)
--   recipient: one row per contact at send (de-duplicated), with what was delivered
--   wall reports: one per member per post, so "auto-hidden after 3 reports" means three different people (U-29).
-- Additive and non-destructive. Number 0018: the next unused across all branches, per CLAUDE.md.

ALTER TABLE strata.campaigns
  ADD COLUMN category text NOT NULL DEFAULT 'operational',
  ADD COLUMN created_by uuid,
  ADD COLUMN sent_by uuid,
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT campaigns_status_check CHECK (status IN ('draft', 'sent')),
  ADD CONSTRAINT campaigns_category_check CHECK (category IN ('operational', 'statutory')),
  ADD CONSTRAINT campaigns_channels_check CHECK (cardinality(channels) > 0 AND channels <@ ARRAY['email', 'sms', 'in_app']::text[]),
  ADD CONSTRAINT campaigns_sent_check CHECK (status <> 'sent' OR (sent_at IS NOT NULL AND tested_at IS NOT NULL));

ALTER TABLE strata.campaign_recipients
  ADD COLUMN lot_id uuid REFERENCES strata.lots(id),
  ADD COLUMN status text NOT NULL DEFAULT 'sent',
  ADD COLUMN channels text[] NOT NULL DEFAULT '{}',
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT campaign_recipients_status_check CHECK (status IN ('sent', 'failed', 'opted_out'));

CREATE TABLE strata.wall_post_reports (
  post_id uuid NOT NULL REFERENCES strata.wall_posts(id),
  contact_id uuid NOT NULL REFERENCES platform.contacts(id),
  tenant_id uuid NOT NULL,
  reason text CHECK (reason IS NULL OR length(reason) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, contact_id)
);
SELECT platform.enable_tenant_rls('strata', 'wall_post_reports');
GRANT SELECT, INSERT, UPDATE, DELETE ON strata.wall_post_reports TO app_user;

CREATE INDEX wall_posts_scheme ON strata.wall_posts (tenant_id, scheme_id, wall, created_at DESC);
CREATE INDEX campaigns_tenant ON strata.campaigns (tenant_id, created_at DESC);

-- Down Migration
DROP INDEX strata.campaigns_tenant;
DROP INDEX strata.wall_posts_scheme;
DROP TABLE strata.wall_post_reports;
ALTER TABLE strata.campaign_recipients DROP CONSTRAINT campaign_recipients_status_check, DROP COLUMN created_at, DROP COLUMN channels, DROP COLUMN status, DROP COLUMN lot_id;
ALTER TABLE strata.campaigns DROP CONSTRAINT campaigns_sent_check, DROP CONSTRAINT campaigns_channels_check, DROP CONSTRAINT campaigns_category_check, DROP CONSTRAINT campaigns_status_check, DROP COLUMN updated_at, DROP COLUMN created_at, DROP COLUMN sent_by, DROP COLUMN created_by, DROP COLUMN category;
