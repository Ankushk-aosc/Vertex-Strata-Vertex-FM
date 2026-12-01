-- Up Migration
-- TD-01 Strata term deposits register (product owner's request, 2026-12-01). One new tenant table with forced RLS;
-- nothing existing is changed. Placement and maturity post balanced trust-ledger entries (source_type 'term_deposit')
-- through LedgerService: placement DR 1010 / CR 1000; maturity DR 1000 (principal + interest) / CR 1010 (principal)
-- and CR 4100 (interest), all on the deposit's fund. Account mapping: default used, not signed off (D-06).
-- Number 0026: the next unused across all branches, per CLAUDE.md.

CREATE TABLE strata.term_deposits (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  scheme_id uuid NOT NULL REFERENCES strata.schemes(id),
  fund text NOT NULL CHECK (fund IN ('admin', 'capital_works')),
  bank text NOT NULL,
  account_ref text NOT NULL,
  principal_cents bigint NOT NULL CHECK (principal_cents > 0),
  rate_bps integer NOT NULL CHECK (rate_bps >= 0 AND rate_bps <= 5000),
  placed_on date NOT NULL,
  matures_on date NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'matured')),
  placement_entry_id uuid NOT NULL REFERENCES strata.journal_entries(id),
  maturity_entry_id uuid REFERENCES strata.journal_entries(id),
  interest_cents bigint CHECK (interest_cents IS NULL OR interest_cents >= 0),
  matured_on date,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (matures_on > placed_on),
  CHECK ((status = 'matured') = (maturity_entry_id IS NOT NULL))
);
CREATE INDEX term_deposits_scheme ON strata.term_deposits (tenant_id, scheme_id, status);
SELECT platform.enable_tenant_rls('strata', 'term_deposits');
GRANT SELECT, INSERT, UPDATE ON strata.term_deposits TO app_user;

-- Down Migration
DROP TABLE strata.term_deposits;
