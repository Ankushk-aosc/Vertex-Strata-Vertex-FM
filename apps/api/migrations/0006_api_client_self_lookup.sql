-- Up Migration
-- VX-043 / FR-IN-05: let an integration authenticated with OAuth2 client credentials find its own platform.api_clients
-- row before any tenant is known (docs/04-shared-platform/IDENTITY_AND_AUTH.md "API clients").
-- Same pattern as 0002_own_memberships: RLS policies are permissive (OR-ed), so rows stay hidden unless the tenant
-- matches app.tenant_id OR, for SELECT only, the row's Keycloak client id equals app.kc_client_id. The API sets
-- app.kc_client_id only from the `azp` claim of a token whose signature, issuer and audience it has verified; it is
-- never taken from client input. Writes are still governed by tenant_isolation alone.

CREATE FUNCTION platform.current_kc_client_id() RETURNS text
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT NULLIF(current_setting('app.kc_client_id', true), '') $$;

CREATE POLICY api_client_self ON platform.api_clients
  FOR SELECT
  USING (kc_client_id = platform.current_kc_client_id());

-- Down Migration
DROP POLICY api_client_self ON platform.api_clients;
DROP FUNCTION platform.current_kc_client_id();
