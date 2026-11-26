-- VX-026 (BR-ST-14/16, INT-T-04). Additive except one constraint swap on payment_batch_items:
--  * a failed batch item frees its invoice for a later batch, so "one item per invoice" becomes
--    "one live (not failed) item per invoice";
--  * each item keeps the bank's payment id and, when it failed, the reason;
--  * an invoice keeps its approval route and the journal entry posted on approval.
ALTER TABLE strata.payment_batch_items DROP CONSTRAINT payment_batch_items_invoice_id_key;
CREATE UNIQUE INDEX payment_batch_items_live ON strata.payment_batch_items (invoice_id) WHERE status <> 'failed';
ALTER TABLE strata.payment_batch_items ADD COLUMN bank_payment_id text;
ALTER TABLE strata.payment_batch_items ADD COLUMN failure_reason text;

ALTER TABLE strata.supplier_invoices ADD COLUMN approval_route text CHECK (approval_route IN ('auto', 'staff', 'manager', 'committee'));
ALTER TABLE strata.supplier_invoices ADD COLUMN journal_entry_id uuid REFERENCES strata.journal_entries(id);
