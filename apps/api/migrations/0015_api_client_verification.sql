-- Up Migration
-- BACKEND_AUDIT S7: a tenant admin could register any Keycloak client id as its API client, unproven, and it was
-- active at once: a partner integration's tokens could then resolve into the wrong tenant, or the real owner could be
-- blocked from registering it (the id was globally unique).
--
-- A registration now starts 'pending' with a one-time verification code (only its SHA-256 is kept). The integration
-- activates it with its own client-credentials token (proving it holds that Keycloak client's secret) plus the code
-- (proving this tenant meant to register it). Pending rows grant nothing, so they cannot squat an id: only one row per
-- Keycloak client id may be active, and one tenant cannot hold two live rows for the same id.
-- Number 0015: the next unused across all branches (0011-0014 exist on other branches), per CLAUDE.md.
-- Existing rows keep their status; the system has no production data (D-16).

ALTER TABLE platform.api_clients
  ADD COLUMN verification_hash text,
  ADD COLUMN verified_at timestamptz,
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE platform.api_clients
  ADD CONSTRAINT api_clients_status_check CHECK (status IN ('pending', 'active', 'revoked'));

ALTER TABLE platform.api_clients DROP CONSTRAINT api_clients_kc_client_id_key;

CREATE UNIQUE INDEX api_clients_one_active_per_kc_client ON platform.api_clients (kc_client_id) WHERE status = 'active';
CREATE UNIQUE INDEX api_clients_one_live_per_tenant_kc_client ON platform.api_clients (tenant_id, kc_client_id) WHERE status <> 'revoked';

-- Down Migration
DROP INDEX platform.api_clients_one_live_per_tenant_kc_client;
DROP INDEX platform.api_clients_one_active_per_kc_client;
ALTER TABLE platform.api_clients ADD CONSTRAINT api_clients_kc_client_id_key UNIQUE (kc_client_id);
ALTER TABLE platform.api_clients DROP CONSTRAINT api_clients_status_check;
ALTER TABLE platform.api_clients
  DROP COLUMN created_at,
  DROP COLUMN verified_at,
  DROP COLUMN verification_hash;
