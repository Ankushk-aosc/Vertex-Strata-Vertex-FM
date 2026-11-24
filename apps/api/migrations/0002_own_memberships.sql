-- Up Migration
-- VX-004: let a signed-in user list their own memberships across tenants (GET /me, POST /me/tenant-switch).
-- RLS policies are permissive (OR-ed): rows stay hidden unless the tenant matches app.tenant_id OR, for SELECT only,
-- the row belongs to the user named in app.user_id. Neither setting is ever taken from client input; the API sets
-- app.user_id from the verified token's user. Writes are still governed by tenant_isolation alone.

CREATE FUNCTION platform.current_user_id() RETURNS uuid
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT NULLIF(current_setting('app.user_id', true), '')::uuid $$;

CREATE POLICY own_memberships ON platform.memberships
  FOR SELECT
  USING (user_id = platform.current_user_id());
