-- Up Migration
-- BACKEND_AUDIT M7 (payment batches, SM-11, WF-09, BR-ST-16): a batch now starts as a draft and goes to the bank only
-- when it is approved, by a different user than the one who drafted it unless the tenant switches that off
-- (settings.payments.requireSecondApprover; default on: default used, not signed off). So:
--   batch: draft -> submitted -> processed | partially_failed | failed, or draft -> cancelled; who drafted, who
--          cancelled, and when
--   item:  pending while the batch is a draft, cancelled with it; a cancelled item frees its invoice like a failed one
-- Existing batches were sent at once, so their drafter is their submitter. Non-destructive: one index is swapped for a
-- wider one and existing rows are back-filled. Number 0020: the next unused across all branches, per CLAUDE.md.

ALTER TABLE strata.payment_batches
  ADD COLUMN created_by uuid,
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN cancelled_by uuid,
  ADD COLUMN cancelled_at timestamptz;
UPDATE strata.payment_batches SET created_by = submitted_by, created_at = coalesce(submitted_at, now()) WHERE created_by IS NULL;
ALTER TABLE strata.payment_batches
  ADD CONSTRAINT payment_batches_status_check CHECK (status IN ('draft', 'submitted', 'processed', 'partially_failed', 'failed', 'cancelled')),
  ADD CONSTRAINT payment_batches_submitted_check CHECK (status IN ('draft', 'cancelled') OR submitted_at IS NOT NULL),
  ADD CONSTRAINT payment_batches_cancelled_check CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL));

ALTER TABLE strata.payment_batch_items
  ADD CONSTRAINT payment_batch_items_status_check CHECK (status IN ('pending', 'submitted', 'processed', 'failed', 'cancelled'));
DROP INDEX strata.payment_batch_items_live;
CREATE UNIQUE INDEX payment_batch_items_live ON strata.payment_batch_items (invoice_id) WHERE status NOT IN ('failed', 'cancelled');

CREATE INDEX payment_batches_tenant ON strata.payment_batches (tenant_id, created_at DESC);

-- Down Migration
DROP INDEX strata.payment_batches_tenant;
DROP INDEX strata.payment_batch_items_live;
CREATE UNIQUE INDEX payment_batch_items_live ON strata.payment_batch_items (invoice_id) WHERE status <> 'failed';
ALTER TABLE strata.payment_batch_items DROP CONSTRAINT payment_batch_items_status_check;
ALTER TABLE strata.payment_batches DROP CONSTRAINT payment_batches_cancelled_check, DROP CONSTRAINT payment_batches_submitted_check, DROP CONSTRAINT payment_batches_status_check, DROP COLUMN cancelled_at, DROP COLUMN cancelled_by, DROP COLUMN created_at, DROP COLUMN created_by;
