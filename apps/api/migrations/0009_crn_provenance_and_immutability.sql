-- CRN provider-readiness metadata. Existing values remain unchanged and are
-- labelled legacy because their issuing profile was not persisted previously.
ALTER TABLE strata.lots
  ADD COLUMN crn_profile text NOT NULL DEFAULT 'legacy',
  ADD COLUMN crn_uniqueness_scope text NOT NULL DEFAULT 'tenant'
    CHECK (crn_uniqueness_scope IN ('tenant', 'scheme', 'provider_account', 'global')),
  ADD COLUMN crn_issued_at timestamptz;

ALTER TABLE strata.lots
  ALTER COLUMN crn_issued_at SET DEFAULT now(),
  ADD CONSTRAINT lots_crn_issuance_metadata_check
    CHECK (crn_profile = 'legacy' OR crn_issued_at IS NOT NULL);

COMMENT ON COLUMN strata.lots.crn IS
  'Issued customer reference stored as text. Immutable to preserve leading zeros and payment matching history.';
COMMENT ON COLUMN strata.lots.crn_profile IS
  'Versioned generator profile used at issuance. The legacy value identifies references issued before profile tracking.';
COMMENT ON COLUMN strata.lots.crn_uniqueness_scope IS
  'Scope declared by the issuing profile. The current database constraint remains tenant-wide pending provider approval.';
COMMENT ON COLUMN strata.lots.crn_issued_at IS
  'Time this immutable reference was issued. Null means the issuance time of a legacy reference is unknown.';

CREATE OR REPLACE FUNCTION strata.prevent_issued_crn_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.crn IS DISTINCT FROM OLD.crn
     OR NEW.crn_profile IS DISTINCT FROM OLD.crn_profile
     OR NEW.crn_uniqueness_scope IS DISTINCT FROM OLD.crn_uniqueness_scope
     OR NEW.crn_issued_at IS DISTINCT FROM OLD.crn_issued_at THEN
    RAISE EXCEPTION 'CRN_IMMUTABLE' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER lots_crn_immutable
BEFORE UPDATE ON strata.lots
FOR EACH ROW EXECUTE FUNCTION strata.prevent_issued_crn_change();

-- The existing UNIQUE (tenant_id, crn) constraint is intentionally retained.
-- Replace it only in a reviewed forward migration after the provider confirms
-- the official uniqueness scope and a collision analysis covers issued values.
