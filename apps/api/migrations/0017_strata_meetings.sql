-- Up Migration
-- BACKEND_AUDIT M3 (Strata Meetings & Voting, F-ST-10; docs/03-strata/MEETINGS_AND_VOTING.md): meetings, motions,
-- proxies and votes existed (0001_baseline) with free-text states and no API. The Meetings API now writes them, so:
--   meeting: draft -> notice_issued -> open -> closed -> minutes_published | cancelled  (+ notice/open/close times)
--   motion:  draft -> open -> carried | lost  (result = the tally, BR-ST-19); weighting per_lot | entitlement
--   vote:    channel online (cast by the owner or proxy) | staff (recorded by the strata manager); changes until the
--            motion closes, last vote wins (updated_at)
-- and a new tenant table records the lots present at a meeting, which (with proxies) is what quorum is measured on.
-- Voting rules are D-05 (U-24): the defaults in MEETINGS_AND_VOTING.md are used, not signed off.
-- Additive and non-destructive. Number 0017: the next unused across all branches, per CLAUDE.md.

ALTER TABLE strata.meetings
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN notice_sent_at timestamptz,
  ADD COLUMN opened_at timestamptz,
  ADD COLUMN closed_at timestamptz,
  ADD CONSTRAINT meetings_status_check CHECK (status IN ('draft', 'notice_issued', 'open', 'closed', 'minutes_published', 'cancelled')),
  ADD CONSTRAINT meetings_quorum_check CHECK (quorum_pct > 0 AND quorum_pct <= 100);

ALTER TABLE strata.motions
  ADD CONSTRAINT motions_status_check CHECK (status IN ('draft', 'open', 'carried', 'lost')),
  ADD CONSTRAINT motions_weighting_check CHECK (weighting IN ('per_lot', 'entitlement')),
  ADD CONSTRAINT motions_number_check CHECK (number > 0);

ALTER TABLE strata.votes
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT votes_channel_check CHECK (channel IN ('online', 'staff')),
  ADD CONSTRAINT votes_weight_check CHECK (weight > 0);

CREATE TABLE strata.meeting_attendance (
  meeting_id uuid NOT NULL REFERENCES strata.meetings(id),
  lot_id uuid NOT NULL REFERENCES strata.lots(id),
  tenant_id uuid NOT NULL,
  contact_id uuid REFERENCES platform.contacts(id),
  recorded_by uuid,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (meeting_id, lot_id)
);
SELECT platform.enable_tenant_rls('strata', 'meeting_attendance');
GRANT SELECT, INSERT, UPDATE, DELETE ON strata.meeting_attendance TO app_user;

CREATE INDEX meetings_scheme ON strata.meetings (tenant_id, scheme_id, scheduled_at);
CREATE INDEX proxies_contact ON strata.proxies (tenant_id, proxy_contact_id);

-- Down Migration
DROP INDEX strata.proxies_contact;
DROP INDEX strata.meetings_scheme;
DROP TABLE strata.meeting_attendance;
ALTER TABLE strata.votes DROP CONSTRAINT votes_weight_check, DROP CONSTRAINT votes_channel_check, DROP COLUMN updated_at;
ALTER TABLE strata.motions DROP CONSTRAINT motions_number_check, DROP CONSTRAINT motions_weighting_check, DROP CONSTRAINT motions_status_check;
ALTER TABLE strata.meetings DROP CONSTRAINT meetings_quorum_check, DROP CONSTRAINT meetings_status_check, DROP COLUMN closed_at, DROP COLUMN opened_at, DROP COLUMN notice_sent_at, DROP COLUMN created_at;
