-- Up Migration
-- BACKEND_AUDIT M5 (Strata insurance & compliance register, F-ST-14, WF-27, FR-ST-26, BR-ST-22): insurance_policies
-- and compliance_items existed (0001_baseline, forced RLS by the baseline loop) with no API. The register API now
-- writes them, so:
--   policy:     a renewal links the new policy to the one it replaces (renewed_from_id, one renewal per policy); the
--               renewal task created 60 days before the end (BR-ST-22) is remembered so it is created once
--   compliance: open -> completed (with when and by whom); a reminder task before the due date, created once
--   both:       the certificate / evidence document must be a real document of the tenant
-- Additive and non-destructive. Number 0019: the next unused across all branches, per CLAUDE.md.

ALTER TABLE strata.insurance_policies
  ADD COLUMN renewed_from_id uuid UNIQUE REFERENCES strata.insurance_policies(id),
  ADD COLUMN renewal_task_id uuid REFERENCES platform.tasks(id),
  ADD COLUMN notes text CHECK (notes IS NULL OR length(notes) <= 2000),
  ADD COLUMN created_by uuid,
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT insurance_policies_document_fk FOREIGN KEY (document_id) REFERENCES platform.documents(id),
  ADD CONSTRAINT insurance_policies_amounts_check CHECK ((sum_insured_cents IS NULL OR sum_insured_cents >= 0) AND (premium_cents IS NULL OR premium_cents >= 0)),
  ADD CONSTRAINT insurance_policies_not_self_renewal CHECK (renewed_from_id IS NULL OR renewed_from_id <> id);

ALTER TABLE strata.compliance_items
  ADD COLUMN notes text CHECK (notes IS NULL OR length(notes) <= 2000),
  ADD COLUMN reminder_task_id uuid REFERENCES platform.tasks(id),
  ADD COLUMN completed_at timestamptz,
  ADD COLUMN completed_by uuid,
  ADD COLUMN created_by uuid,
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT compliance_items_document_fk FOREIGN KEY (document_id) REFERENCES platform.documents(id),
  ADD CONSTRAINT compliance_items_status_check CHECK (status IN ('open', 'completed')),
  ADD CONSTRAINT compliance_items_completed_check CHECK ((status = 'completed') = (completed_at IS NOT NULL));

CREATE INDEX insurance_policies_scheme ON strata.insurance_policies (tenant_id, scheme_id, end_date);
CREATE INDEX compliance_items_scheme ON strata.compliance_items (tenant_id, scheme_id, due_date);

-- Down Migration
DROP INDEX strata.compliance_items_scheme;
DROP INDEX strata.insurance_policies_scheme;
ALTER TABLE strata.compliance_items DROP CONSTRAINT compliance_items_completed_check, DROP CONSTRAINT compliance_items_status_check, DROP CONSTRAINT compliance_items_document_fk, DROP COLUMN updated_at, DROP COLUMN created_at, DROP COLUMN created_by, DROP COLUMN completed_by, DROP COLUMN completed_at, DROP COLUMN reminder_task_id, DROP COLUMN notes;
ALTER TABLE strata.insurance_policies DROP CONSTRAINT insurance_policies_not_self_renewal, DROP CONSTRAINT insurance_policies_amounts_check, DROP CONSTRAINT insurance_policies_document_fk, DROP COLUMN updated_at, DROP COLUMN created_at, DROP COLUMN created_by, DROP COLUMN notes, DROP COLUMN renewal_task_id, DROP COLUMN renewed_from_id;
