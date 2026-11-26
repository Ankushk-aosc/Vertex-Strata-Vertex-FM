-- Up Migration
-- GAP-02: magic-link user invites and session audit log (docs/04-shared-platform/IDENTITY_AND_AUTH.md).
-- Both tables are tenant-scoped with forced RLS. Invites also have a read-only token_hash lookup policy
-- (same pattern as 0002_own_memberships and 0006_api_client_self_lookup) so @Public() invite acceptance
-- can resolve the invite's tenant_id from a presented token before opening a TenantTransaction.

CREATE TABLE platform.user_invites (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES platform.tenants(id),
  email citext NOT NULL,
  name text NOT NULL,
  roles jsonb NOT NULL DEFAULT '[]',
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  created_by uuid REFERENCES platform.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON platform.user_invites (tenant_id, email);

ALTER TABLE platform.user_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.user_invites FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON platform.user_invites
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

CREATE FUNCTION platform.current_invite_token_hash() RETURNS text
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT NULLIF(current_setting('app.invite_token_hash', true), '') $$;

CREATE POLICY invite_by_token ON platform.user_invites
  FOR SELECT
  USING (token_hash = platform.current_invite_token_hash());

GRANT SELECT, INSERT, UPDATE ON platform.user_invites TO app_user;

CREATE TABLE platform.sessions_audit (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES platform.tenants(id),
  user_id uuid NOT NULL REFERENCES platform.users(id),
  action text NOT NULL CHECK (action IN ('login', 'logout', 'tenant_switch', 'step_up_mfa', 'sso_blocked')),
  ip inet,
  user_agent text,
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON platform.sessions_audit (tenant_id, user_id, created_at DESC);

ALTER TABLE platform.sessions_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.sessions_audit FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON platform.sessions_audit
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

GRANT SELECT, INSERT ON platform.sessions_audit TO app_user;

-- Down Migration
DROP POLICY IF EXISTS tenant_isolation ON platform.sessions_audit;
DROP TABLE IF EXISTS platform.sessions_audit;
DROP POLICY IF EXISTS invite_by_token ON platform.user_invites;
DROP FUNCTION IF EXISTS platform.current_invite_token_hash();
DROP POLICY IF EXISTS tenant_isolation ON platform.user_invites;
DROP TABLE IF EXISTS platform.user_invites;
