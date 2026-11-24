-- Up Migration
-- VX-010: an approval request needs a human title for the approver's inbox and notifications, and the subject's
-- context (e.g. the work order status to return to after a variation approval, VX-045). Both are additive.
ALTER TABLE common.approval_requests ADD COLUMN title text;
ALTER TABLE common.approval_requests ADD COLUMN context jsonb NOT NULL DEFAULT '{}';
CREATE INDEX ON common.approval_requests (tenant_id, status, expires_at);

-- Down Migration
DROP INDEX IF EXISTS common.approval_requests_tenant_id_status_expires_at_idx;
ALTER TABLE common.approval_requests DROP COLUMN IF EXISTS context;
ALTER TABLE common.approval_requests DROP COLUMN IF EXISTS title;
