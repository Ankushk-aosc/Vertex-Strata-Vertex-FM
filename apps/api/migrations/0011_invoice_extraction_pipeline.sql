-- FX-12: AI-Powered PDF Invoice Processing System (WF-25, FR-AI-06, SCR-303, AIT-16/17, VX-026)
-- Extends strata.supplier_invoices and ai.extractions with lifecycle processing statuses, financial fields,
-- and dedicated tables for invoice validation rules/diffs and confirmation/approvals.

-- 1. Extend strata.supplier_invoices
ALTER TABLE strata.supplier_invoices ALTER COLUMN supplier_id DROP NOT NULL;
ALTER TABLE strata.supplier_invoices ALTER COLUMN invoice_no DROP NOT NULL;
ALTER TABLE strata.supplier_invoices ALTER COLUMN invoice_date DROP NOT NULL;
ALTER TABLE strata.supplier_invoices ALTER COLUMN amount_cents DROP NOT NULL;

ALTER TABLE strata.supplier_invoices ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'AUD';
ALTER TABLE strata.supplier_invoices ADD COLUMN IF NOT EXISTS subtotal_cents bigint;
ALTER TABLE strata.supplier_invoices ADD COLUMN IF NOT EXISTS discount_cents bigint NOT NULL DEFAULT 0;
ALTER TABLE strata.supplier_invoices ADD COLUMN IF NOT EXISTS processing_status text NOT NULL DEFAULT 'CONFIRMED'
  CHECK (processing_status IN ('UPLOADED','PROCESSING','EXTRACTED','REVIEW_REQUIRED','VALIDATION_FAILED','CONFIRMED','POSTED','FAILED'));
ALTER TABLE strata.supplier_invoices ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS supplier_invoices_processing_status ON strata.supplier_invoices (tenant_id, processing_status);
CREATE INDEX IF NOT EXISTS supplier_invoices_ai_extraction ON strata.supplier_invoices (tenant_id, ai_extraction_id);

-- 2. Extend ai.extractions
ALTER TABLE ai.extractions ADD COLUMN IF NOT EXISTS invoice_id uuid REFERENCES strata.supplier_invoices(id) ON DELETE SET NULL;
ALTER TABLE ai.extractions ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'mock';
ALTER TABLE ai.extractions ADD COLUMN IF NOT EXISTS processing_status text NOT NULL DEFAULT 'EXTRACTED'
  CHECK (processing_status IN ('UPLOADED','PROCESSING','EXTRACTED','REVIEW_REQUIRED','VALIDATION_FAILED','CONFIRMED','POSTED','FAILED'));

CREATE INDEX IF NOT EXISTS ai_extractions_processing_status ON ai.extractions (tenant_id, processing_status);
CREATE INDEX IF NOT EXISTS ai_extractions_invoice_id ON ai.extractions (tenant_id, invoice_id);
CREATE INDEX IF NOT EXISTS ai_extractions_document_id ON ai.extractions (tenant_id, document_id);

-- 3. Invoice Validation Records (Arithmetic checks, ABN verification, GST sanity, line item totals)
CREATE TABLE IF NOT EXISTS ai.invoice_validations (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES platform.tenants(id),
  extraction_id uuid NOT NULL REFERENCES ai.extractions(id) ON DELETE CASCADE,
  invoice_id uuid REFERENCES strata.supplier_invoices(id) ON DELETE SET NULL,
  rule_name text NOT NULL,
  validation_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  expected_values jsonb,
  actual_values jsonb,
  differences jsonb,
  status text NOT NULL CHECK (status IN ('passed', 'failed', 'warning')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS invoice_validations_extraction ON ai.invoice_validations (tenant_id, extraction_id);
CREATE INDEX IF NOT EXISTS invoice_validations_invoice ON ai.invoice_validations (tenant_id, invoice_id);
SELECT platform.enable_tenant_rls('ai', 'invoice_validations');

-- 4. Invoice Confirmations / Approvals
CREATE TABLE IF NOT EXISTS ai.invoice_confirmations (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES platform.tenants(id),
  extraction_id uuid NOT NULL REFERENCES ai.extractions(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES strata.supplier_invoices(id) ON DELETE CASCADE,
  confirming_user uuid NOT NULL REFERENCES platform.users(id),
  confirmation_timestamp timestamptz NOT NULL DEFAULT now(),
  approval_status text NOT NULL DEFAULT 'confirmed' CHECK (approval_status IN ('confirmed', 'rejected', 'amended')),
  overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS invoice_confirmations_invoice ON ai.invoice_confirmations (tenant_id, invoice_id);
SELECT platform.enable_tenant_rls('ai', 'invoice_confirmations');
