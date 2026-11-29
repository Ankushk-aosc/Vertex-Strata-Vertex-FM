-- Up Migration
-- Supplier bank details dual control (0023): bank details changes are approved through the shared approvals engine as
-- subject type supplier_bank_change, which the baseline CHECK on common.approval_requests.subject_type did not allow.
-- Widens that CHECK; existing rows are unaffected. Number 0024: the next unused across all branches, per CLAUDE.md
-- (forward-only migrations: 0023 was already applied locally when this was found).

ALTER TABLE common.approval_requests DROP CONSTRAINT approval_requests_subject_type_check;
ALTER TABLE common.approval_requests ADD CONSTRAINT approval_requests_subject_type_check
  CHECK (subject_type IN ('supplier_invoice', 'quote', 'variation', 'budget', 'supplier_bank_change'));

-- Down Migration
ALTER TABLE common.approval_requests DROP CONSTRAINT approval_requests_subject_type_check;
ALTER TABLE common.approval_requests ADD CONSTRAINT approval_requests_subject_type_check
  CHECK (subject_type IN ('supplier_invoice', 'quote', 'variation', 'budget'));
