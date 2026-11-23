-- Up Migration
-- VX-022: one correction per original, including under competing workers.
CREATE UNIQUE INDEX journal_single_reversal ON strata.journal_entries (reversal_of) WHERE reversal_of IS NOT NULL;
ALTER TABLE strata.journal_entries ADD CONSTRAINT journal_month_matches_date
  CHECK (period = date_trunc('month', entry_date)::date);

-- Coordinate direct SQL postings with the same period row lock used by the service.
CREATE OR REPLACE FUNCTION strata.assert_period_open() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE state text;
BEGIN
  INSERT INTO strata.periods (tenant_id, scheme_id, month)
    VALUES (NEW.tenant_id, NEW.scheme_id, NEW.period) ON CONFLICT (scheme_id, month) DO NOTHING;
  SELECT status INTO state FROM strata.periods
    WHERE tenant_id=NEW.tenant_id AND scheme_id=NEW.scheme_id AND month=NEW.period FOR UPDATE;
  IF state IS NULL OR state='closed' THEN
    RAISE EXCEPTION 'PERIOD_CLOSED' USING ERRCODE='check_violation';
  END IF;
  RETURN NEW;
END $$;

-- Force-RLS-aware backfill for the bank-fee account documented in TRUST_ACCOUNTING.md.
DO $$
DECLARE tenant uuid;
BEGIN
  FOR tenant IN SELECT id FROM platform.tenants LOOP
    PERFORM set_config('app.tenant_id', tenant::text, true);
    INSERT INTO strata.gl_accounts (id, tenant_id, scheme_id, code, name, type)
      SELECT gen_random_uuid(), tenant, id, '5900', 'Bank fees', 'expense' FROM strata.schemes
      ON CONFLICT (scheme_id, code) DO NOTHING;
  END LOOP;
  PERFORM set_config('app.tenant_id', '', true);
END $$;
