-- Up Migration
-- BACKEND_AUDIT M2 (Strata Works, WF-10; docs/03-strata/PROCUREMENT_AND_INVOICES.md): the quote_requests, quotes and
-- work_orders tables existed (0001_baseline) with free-text status columns and no API. The Works API now writes them,
-- so their states are constrained here, and requests and quotes record when they were raised / received.
--   quote request: open -> awarded | cancelled
--   quote: invited -> received -> pending_approval (committee) -> accepted | declined; withdrawn
--   works order: draft -> issued -> accepted -> completed -> invoiced -> closed | cancelled
-- Tenant isolation is unchanged: the three tables already have forced RLS from the baseline.
-- Additive and non-destructive. Number 0016: the next unused across all branches (0011-0014 on other branches,
-- 0015 on integration), per CLAUDE.md. The system has no production data (D-16).

ALTER TABLE strata.quote_requests
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT quote_requests_status_check CHECK (status IN ('open', 'awarded', 'cancelled')),
  ADD CONSTRAINT quote_requests_estimate_check CHECK (estimate_cents IS NULL OR estimate_cents > 0);

ALTER TABLE strata.quotes
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN received_at timestamptz,
  ADD CONSTRAINT quotes_status_check CHECK (status IN ('invited', 'received', 'pending_approval', 'accepted', 'declined', 'withdrawn')),
  ADD CONSTRAINT quotes_amounts_check CHECK (amount_cents IS NULL OR (amount_cents > 0 AND coalesce(gst_cents, 0) >= 0)),
  -- received, pending and accepted quotes have an amount; an invitation that was declined or withdrawn may not.
  ADD CONSTRAINT quotes_received_has_amount CHECK (status IN ('invited', 'withdrawn', 'declined') OR amount_cents IS NOT NULL);

ALTER TABLE strata.work_orders
  ADD CONSTRAINT work_orders_status_check CHECK (status IN ('draft', 'issued', 'accepted', 'completed', 'invoiced', 'closed', 'cancelled')),
  ADD CONSTRAINT work_orders_approved_amount_check CHECK (approved_amount_cents IS NULL OR approved_amount_cents > 0);

-- At most one accepted quote, and one works order, per quote request / quote.
CREATE UNIQUE INDEX quotes_one_accepted_per_request ON strata.quotes (quote_request_id) WHERE status IN ('accepted', 'pending_approval');
CREATE UNIQUE INDEX work_orders_one_per_quote ON strata.work_orders (quote_id) WHERE quote_id IS NOT NULL;
CREATE INDEX quote_requests_scheme ON strata.quote_requests (tenant_id, scheme_id, status);
CREATE INDEX work_orders_scheme ON strata.work_orders (tenant_id, scheme_id, status);
CREATE INDEX work_orders_supplier ON strata.work_orders (tenant_id, supplier_id, status);

-- Down Migration
DROP INDEX strata.work_orders_supplier;
DROP INDEX strata.work_orders_scheme;
DROP INDEX strata.quote_requests_scheme;
DROP INDEX strata.work_orders_one_per_quote;
DROP INDEX strata.quotes_one_accepted_per_request;
ALTER TABLE strata.work_orders DROP CONSTRAINT work_orders_approved_amount_check, DROP CONSTRAINT work_orders_status_check;
ALTER TABLE strata.quotes DROP CONSTRAINT quotes_received_has_amount, DROP CONSTRAINT quotes_amounts_check, DROP CONSTRAINT quotes_status_check, DROP COLUMN received_at, DROP COLUMN created_at;
ALTER TABLE strata.quote_requests DROP CONSTRAINT quote_requests_estimate_check, DROP CONSTRAINT quote_requests_status_check, DROP COLUMN created_at;
