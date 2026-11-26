CREATE FUNCTION ai.document_scope_keys(p_tenant uuid, p_document uuid)
RETURNS text[] LANGUAGE sql STABLE AS $$
  SELECT ARRAY['tenant'] || ARRAY(
    SELECT l.entity_type || ':' || l.entity_id
    FROM platform.document_links l
    WHERE l.tenant_id = p_tenant AND l.document_id = p_document
    UNION
    SELECT 'scheme:' || lot.scheme_id
    FROM platform.document_links l
    JOIN strata.lots lot ON lot.tenant_id = l.tenant_id AND lot.id = l.entity_id
    WHERE l.tenant_id = p_tenant AND l.document_id = p_document AND l.entity_type = 'lot'
    UNION
    SELECT 'region:' || property.region_id
    FROM platform.document_links l
    JOIN fm.properties property ON property.tenant_id = l.tenant_id AND property.id = l.entity_id
    WHERE l.tenant_id = p_tenant AND l.document_id = p_document AND l.entity_type = 'property'
      AND property.region_id IS NOT NULL AND property.deleted_at IS NULL
  )
$$;

CREATE FUNCTION ai.update_document_chunks()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM ai.document_chunks WHERE tenant_id = OLD.tenant_id AND document_id = OLD.id;
  ELSIF NEW.deleted_at IS NOT NULL OR NEW.scan_status <> 'clean' OR
        NEW.version <> OLD.version OR NEW.storage_key <> OLD.storage_key THEN
    DELETE FROM ai.document_chunks WHERE tenant_id = NEW.tenant_id AND document_id = NEW.id;
    IF NEW.deleted_at IS NULL AND NEW.scan_status = 'clean' AND NEW.kind IN ('by_law', 'minutes', 'insurance') THEN
      INSERT INTO platform.outbox_events (id, tenant_id, type, subject_type, subject_id, payload)
      VALUES (gen_random_uuid(), NEW.tenant_id, 'document.scanned', 'document', NEW.id,
              jsonb_build_object('documentId', NEW.id, 'scanStatus', NEW.scan_status, 'kind', NEW.kind));
    END IF;
  ELSIF NEW.visibility <> OLD.visibility THEN
    UPDATE ai.document_chunks SET visibility = NEW.visibility
      WHERE tenant_id = NEW.tenant_id AND document_id = NEW.id;
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER document_rag_lifecycle
AFTER DELETE OR UPDATE OF deleted_at, visibility, scan_status, version, storage_key ON platform.documents
FOR EACH ROW EXECUTE FUNCTION ai.update_document_chunks();

CREATE FUNCTION ai.update_document_chunk_scopes()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM 1 FROM platform.documents WHERE tenant_id = OLD.tenant_id AND id = OLD.document_id FOR NO KEY UPDATE;
    UPDATE ai.document_chunks SET scope_keys = ai.document_scope_keys(OLD.tenant_id, OLD.document_id)
      WHERE tenant_id = OLD.tenant_id AND document_id = OLD.document_id;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    PERFORM 1 FROM platform.documents WHERE tenant_id = NEW.tenant_id AND id = NEW.document_id FOR NO KEY UPDATE;
    UPDATE ai.document_chunks SET scope_keys = ai.document_scope_keys(NEW.tenant_id, NEW.document_id)
      WHERE tenant_id = NEW.tenant_id AND document_id = NEW.document_id;
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER document_rag_links
AFTER INSERT OR UPDATE OR DELETE ON platform.document_links
FOR EACH ROW EXECUTE FUNCTION ai.update_document_chunk_scopes();
