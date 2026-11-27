-- FX-18 Phase 6: By-Law Document Processing & Knowledge Base (BL-13)
CREATE TABLE IF NOT EXISTS ai.bylaw_documents (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES platform.tenants(id) ON DELETE CASCADE,
  community_id uuid NOT NULL,
  document_id uuid REFERENCES platform.documents(id) ON DELETE SET NULL,
  title text NOT NULL,
  jurisdiction text NOT NULL DEFAULT 'AU-QLD',
  version integer NOT NULL DEFAULT 1,
  is_current_policy boolean NOT NULL DEFAULT true,
  effective_date date,
  status text NOT NULL CHECK (status IN ('pending', 'extracting', 'chunking', 'embedding', 'indexed', 'failed')) DEFAULT 'pending',
  total_clauses integer NOT NULL DEFAULT 0,
  total_pages integer NOT NULL DEFAULT 0,
  storage_key text,
  mime_type text NOT NULL DEFAULT 'application/pdf',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, community_id, version)
);

CREATE INDEX IF NOT EXISTS idx_bylaw_docs_community ON ai.bylaw_documents(tenant_id, community_id, is_current_policy);
SELECT platform.enable_tenant_rls('ai', 'bylaw_documents');

CREATE TABLE IF NOT EXISTS ai.bylaw_clauses (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES platform.tenants(id) ON DELETE CASCADE,
  bylaw_document_id uuid NOT NULL REFERENCES ai.bylaw_documents(id) ON DELETE CASCADE,
  community_id uuid NOT NULL,
  document_version integer NOT NULL DEFAULT 1,
  clause_number text NOT NULL,
  section_heading text,
  title text NOT NULL,
  content text NOT NULL,
  page_number integer NOT NULL DEFAULT 1,
  source_reference text NOT NULL,
  is_current_policy boolean NOT NULL DEFAULT true,
  chunk_index integer NOT NULL DEFAULT 0,
  embedding vector(1024),
  tsv tsvector,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bylaw_document_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_bylaw_clauses_search ON ai.bylaw_clauses(tenant_id, community_id, is_current_policy);
CREATE INDEX IF NOT EXISTS idx_bylaw_clauses_ref ON ai.bylaw_clauses(tenant_id, source_reference);
CREATE INDEX IF NOT EXISTS idx_bylaw_clauses_embedding ON ai.bylaw_clauses USING hnsw (embedding vector_cosine_ops);
SELECT platform.enable_tenant_rls('ai', 'bylaw_clauses');
