DO $$
DECLARE
  tenant uuid;
BEGIN
  FOR tenant IN SELECT id FROM platform.tenants LOOP
    PERFORM set_config('app.tenant_id', tenant::text, true);
    INSERT INTO platform.outbox_events (id, tenant_id, type, subject_type, subject_id, payload)
    SELECT gen_random_uuid(), d.tenant_id, 'document.scanned', 'document', d.id,
      jsonb_build_object('documentId', d.id, 'scanStatus', 'clean', 'kind', d.kind)
    FROM platform.documents d
    WHERE d.tenant_id = tenant AND d.kind = 'by_law' AND d.deleted_at IS NULL
      AND d.scan_status = 'clean' AND d.mime = 'application/pdf'
      AND NOT EXISTS (
        SELECT 1 FROM ai.document_chunks c WHERE c.tenant_id = d.tenant_id AND c.document_id = d.id
      );
  END LOOP;
END $$;

ALTER TABLE ai.drafts ADD COLUMN reviewed_at timestamptz;
CREATE INDEX ai_drafts_user_status_created_idx ON ai.drafts (tenant_id, user_id, status, created_at DESC);
