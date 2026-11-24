-- Up Migration
-- VX-022: the "Standard postings" table (docs/03-strata/TRUST_ACCOUNTING.md) books bank fees to 5900, which the
-- chart-of-accounts template list does not name. New schemes get 5900 from the template (VX-021); this adds it to
-- schemes created before. RLS is forced for every role, so each tenant is processed in its own context.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT id FROM platform.tenants LOOP
    PERFORM set_config('app.tenant_id', t.id::text, true);
    INSERT INTO strata.gl_accounts (id, tenant_id, scheme_id, code, name, type)
    SELECT gen_random_uuid(), s.tenant_id, s.id, '5900', 'Bank fees', 'expense'
    FROM strata.schemes s
    WHERE NOT EXISTS (SELECT 1 FROM strata.gl_accounts a WHERE a.scheme_id = s.id AND a.code = '5900');
  END LOOP;
  PERFORM set_config('app.tenant_id', '', true);
END $$;
