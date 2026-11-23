-- Up Migration
-- Do not allow direct SQL to append lines to a closed journal or mix schemes/tenants.
CREATE FUNCTION strata.assert_line_scope_and_period() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE journal strata.journal_entries%ROWTYPE; state text;
BEGIN
  SELECT * INTO journal FROM strata.journal_entries
    WHERE id=NEW.journal_entry_id AND tenant_id=NEW.tenant_id AND scheme_id=NEW.scheme_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'LEDGER_SCOPE_MISMATCH' USING ERRCODE='check_violation'; END IF;
  SELECT status INTO state FROM strata.periods
    WHERE tenant_id=NEW.tenant_id AND scheme_id=NEW.scheme_id AND month=journal.period FOR UPDATE;
  IF state IS NULL OR state='closed' THEN RAISE EXCEPTION 'PERIOD_CLOSED' USING ERRCODE='check_violation'; END IF;
  IF NOT EXISTS (SELECT 1 FROM strata.gl_accounts WHERE id=NEW.account_id AND tenant_id=NEW.tenant_id AND scheme_id=NEW.scheme_id)
    OR (NEW.fund_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM strata.funds WHERE id=NEW.fund_id AND tenant_id=NEW.tenant_id AND scheme_id=NEW.scheme_id))
    OR (NEW.lot_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM strata.lots WHERE id=NEW.lot_id AND tenant_id=NEW.tenant_id AND scheme_id=NEW.scheme_id))
    OR (NEW.supplier_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM common.suppliers WHERE id=NEW.supplier_id AND tenant_id=NEW.tenant_id))
  THEN RAISE EXCEPTION 'LEDGER_SCOPE_MISMATCH' USING ERRCODE='check_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ledger_line_scope_and_period BEFORE INSERT ON strata.ledger_lines
  FOR EACH ROW EXECUTE FUNCTION strata.assert_line_scope_and_period();
