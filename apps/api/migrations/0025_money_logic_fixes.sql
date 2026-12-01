-- Up Migration
-- FIX-09 money logic (REAL_STATUS_2026-11-30 P0/P1 money items; approved by the product owner on 2026-12-01).
-- Additive only: wider status checks, two new columns, nothing dropped or rewritten. Number 0025: the next unused
-- across all branches, per CLAUDE.md.
--
--  * Payment batches: when the bank's answer is unknown (timeout, network error, 5xx) the items and the batch become
--    'unconfirmed' instead of failed, so their invoices stay scheduled and cannot be paid again. Each bank payment is
--    sent with a stable idempotency key, kept on its items, so asking the bank again cannot pay twice.
--  * Receipts: a receipt whose journal entry is reversed becomes 'reversed'.
--  * Payment plans: when each plan started and ended, so the nightly job can complete or break it.

ALTER TABLE strata.payment_batches DROP CONSTRAINT payment_batches_status_check;
ALTER TABLE strata.payment_batches
  ADD CONSTRAINT payment_batches_status_check CHECK (status IN ('draft', 'submitted', 'unconfirmed', 'processed', 'partially_failed', 'failed', 'cancelled'));

ALTER TABLE strata.payment_batch_items DROP CONSTRAINT payment_batch_items_status_check;
ALTER TABLE strata.payment_batch_items
  ADD CONSTRAINT payment_batch_items_status_check CHECK (status IN ('pending', 'submitted', 'unconfirmed', 'processed', 'failed', 'cancelled'));
ALTER TABLE strata.payment_batch_items ADD COLUMN bank_idempotency_key text;

ALTER TABLE strata.payments DROP CONSTRAINT payments_status_check;
ALTER TABLE strata.payments
  ADD CONSTRAINT payments_status_check CHECK (status IN ('pending', 'succeeded', 'failed', 'reconciled', 'refunded', 'reversed'));

ALTER TABLE strata.payment_plans
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN ended_at timestamptz,
  ADD COLUMN end_reason text;

-- Down Migration
ALTER TABLE strata.payment_plans DROP COLUMN end_reason, DROP COLUMN ended_at, DROP COLUMN created_at;
ALTER TABLE strata.payments DROP CONSTRAINT payments_status_check;
ALTER TABLE strata.payments
  ADD CONSTRAINT payments_status_check CHECK (status IN ('pending', 'succeeded', 'failed', 'reconciled', 'refunded'));
ALTER TABLE strata.payment_batch_items DROP COLUMN bank_idempotency_key;
ALTER TABLE strata.payment_batch_items DROP CONSTRAINT payment_batch_items_status_check;
ALTER TABLE strata.payment_batch_items
  ADD CONSTRAINT payment_batch_items_status_check CHECK (status IN ('pending', 'submitted', 'processed', 'failed', 'cancelled'));
ALTER TABLE strata.payment_batches DROP CONSTRAINT payment_batches_status_check;
ALTER TABLE strata.payment_batches
  ADD CONSTRAINT payment_batches_status_check CHECK (status IN ('draft', 'submitted', 'processed', 'partially_failed', 'failed', 'cancelled'));
