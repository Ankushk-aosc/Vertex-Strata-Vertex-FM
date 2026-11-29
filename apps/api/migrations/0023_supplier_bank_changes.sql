-- Up Migration
-- Supplier bank details: dual control (SECURITY_ARCHITECTURE.md "Supplier bank details | Fraudulent change | Step-up
-- MFA, dual control (second user approves), notify supplier, 24 h payment hold after change"). Defaults used, not
-- signed off: a change of existing details waits here, encrypted (last 4 digits only in clear), until a second user
-- approves it through the shared approvals engine (subject supplier_bank_change); on approval the supplier's account
-- is swapped and payments to it are held until bank_payment_hold_until. Non-destructive: one new tenant table with
-- forced RLS and one nullable column. Number 0023: the next unused across all branches, per CLAUDE.md.

CREATE TABLE common.supplier_bank_changes (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  supplier_id uuid NOT NULL REFERENCES common.suppliers(id),
  account_enc bytea NOT NULL,
  account_last4 char(4) NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'expired')),
  approval_id uuid,
  requested_by uuid,
  requested_at timestamptz NOT NULL DEFAULT now(),
  decided_by uuid,
  decided_at timestamptz,
  CHECK ((status = 'pending') = (decided_at IS NULL))
);
SELECT platform.enable_tenant_rls('common', 'supplier_bank_changes');
GRANT SELECT, INSERT, UPDATE ON common.supplier_bank_changes TO app_user;
-- One pending change per supplier.
CREATE UNIQUE INDEX supplier_bank_changes_pending ON common.supplier_bank_changes (supplier_id) WHERE status = 'pending';

ALTER TABLE common.suppliers ADD COLUMN bank_payment_hold_until timestamptz;

-- Down Migration
ALTER TABLE common.suppliers DROP COLUMN bank_payment_hold_until;
DROP TABLE common.supplier_bank_changes;
