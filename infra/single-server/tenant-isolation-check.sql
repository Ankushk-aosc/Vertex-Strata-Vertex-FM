-- Live tenant-isolation check at the database level (DEP-02). Run as app_user (what the API connects as), never as
-- a superuser:   docker compose exec -T db psql -U app_user -d vertex -v ON_ERROR_STOP=1 -f - < tenant-isolation-check.sql
-- Read-only: everything happens inside one transaction that is rolled back.
-- For every table with a tenant_id column it checks, for Northshore (A) and Riverbend (B):
--   A sees its own rows only (0 rows of B), B sees its own rows only (0 rows of A), no tenant set = 0 rows,
--   a write of a B row while acting as A is refused; and that RLS is enabled AND forced on every such table.
\set A '11111111-1111-4111-8111-111111111111'
\set B '22222222-2222-4222-8222-222222222222'
BEGIN;
SELECT current_user AS connected_as, (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user) AS bypasses_rls,
       (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS superuser;

CREATE TEMP TABLE tenant_tables ON COMMIT DROP AS
SELECT c.oid, format('%I.%I', n.nspname, c.relname) AS tbl, c.relrowsecurity AS rls, c.relforcerowsecurity AS forced
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_attribute a ON a.attrelid = c.oid
WHERE a.attname = 'tenant_id' AND NOT a.attisdropped AND c.relkind IN ('r', 'p') AND n.nspname NOT IN ('pg_catalog', 'information_schema');

SELECT count(*) AS tenant_tables, count(*) FILTER (WHERE NOT rls OR NOT forced) AS without_forced_rls,
       string_agg(tbl, ', ') FILTER (WHERE NOT rls OR NOT forced) AS which FROM tenant_tables;

CREATE TEMP TABLE results (tbl text, ctx text, own bigint, other bigint) ON COMMIT DROP;
DO $$
DECLARE t record; own bigint; other bigint; ctx text; me uuid; them uuid;
BEGIN
  FOR t IN SELECT tbl FROM tenant_tables ORDER BY tbl LOOP
    FOREACH ctx IN ARRAY ARRAY['A', 'B', 'none'] LOOP
      me   := CASE ctx WHEN 'A' THEN '11111111-1111-4111-8111-111111111111'::uuid WHEN 'B' THEN '22222222-2222-4222-8222-222222222222'::uuid END;
      them := CASE ctx WHEN 'A' THEN '22222222-2222-4222-8222-222222222222'::uuid ELSE '11111111-1111-4111-8111-111111111111'::uuid END;
      PERFORM set_config('app.tenant_id', COALESCE(me::text, ''), true);
      BEGIN
        EXECUTE format('SELECT count(*) FILTER (WHERE tenant_id = $1), count(*) FILTER (WHERE tenant_id IS DISTINCT FROM $1) FROM %s', t.tbl)
          INTO own, other USING me;
      EXCEPTION WHEN insufficient_privilege THEN own := NULL; other := 0;  -- no SELECT grant at all: also isolated
      END;
      INSERT INTO results VALUES (t.tbl, ctx, own, other);
    END LOOP;
  END LOOP;
END $$;

SELECT ctx AS acting_as, count(*) AS tables, sum(own) AS own_rows_visible, sum(other) AS other_tenant_rows_visible
FROM results GROUP BY ctx ORDER BY ctx;
SELECT tbl, ctx, other FROM results WHERE other > 0 ORDER BY tbl, ctx;

-- Write across tenants: act as A, try to create a scheme that belongs to B.
SELECT set_config('app.tenant_id', :'A', true);
SAVEPOINT cross_write;
DO $$
BEGIN
  INSERT INTO strata.schemes (id, tenant_id, name, registration_no, jurisdiction, address)
  VALUES (gen_random_uuid(), '22222222-2222-4222-8222-222222222222', 'isolation probe', 'PROBE-1', 'NSW', '{}');
  RAISE NOTICE 'CROSS-TENANT WRITE: ALLOWED (isolation broken)';
EXCEPTION
  WHEN insufficient_privilege OR check_violation THEN RAISE NOTICE 'cross-tenant write: refused (%)', SQLSTATE;
  WHEN undefined_column OR not_null_violation OR foreign_key_violation THEN RAISE NOTICE 'cross-tenant write: probe did not reach RLS (%: %)', SQLSTATE, SQLERRM;
END $$;
ROLLBACK TO SAVEPOINT cross_write;
ROLLBACK;
