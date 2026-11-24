-- Up Migration
-- VX-006: per-tenant head of the audit hash chain (docs/04-shared-platform/COMMON_SERVICES.md, Audit).
-- Appending an audit event locks the tenant's head row (SELECT … FOR UPDATE), links the new event to last_hash and
-- moves the head forward in the same transaction. That serialises appends per tenant, so the chain never forks, and
-- event_count lets the verifier detect a missing tail. Tenant-scoped like everything else: RLS applies.

CREATE TABLE platform.audit_chain_heads (
  tenant_id uuid PRIMARY KEY REFERENCES platform.tenants(id),
  last_hash text NOT NULL DEFAULT '',
  event_count bigint NOT NULL DEFAULT 0 CHECK (event_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
SELECT platform.enable_tenant_rls('platform', 'audit_chain_heads');

-- Following the chain (verifier) looks events up by their predecessor's hash.
CREATE INDEX audit_events_prev_hash ON platform.audit_events (tenant_id, prev_hash);
