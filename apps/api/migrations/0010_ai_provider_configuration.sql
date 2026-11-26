-- Central AI provider configuration. API keys are encrypted application-side with
-- FieldCrypto. They are never returned by the API or placed in audit/outbox payloads.
CREATE TABLE ai.provider_credentials (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES platform.tenants(id),
  provider text NOT NULL,
  name text NOT NULL,
  api_key_enc bytea,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled','verification_failed')),
  key_fingerprint text,
  last_verified_at timestamptz,
  last_verification_error text,
  rotated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, provider, name)
);
CREATE INDEX ai_provider_credentials_tenant_provider ON ai.provider_credentials (tenant_id, provider, status);

CREATE TABLE ai.model_configs (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES platform.tenants(id),
  credential_id uuid,
  provider text NOT NULL,
  model text NOT NULL,
  capabilities text[] NOT NULL CHECK (cardinality(capabilities) > 0),
  embedding_dimension int,
  enabled boolean NOT NULL DEFAULT false,
  approved boolean NOT NULL DEFAULT false,
  reindex_required boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, provider, model, credential_id),
  FOREIGN KEY (tenant_id, credential_id) REFERENCES ai.provider_credentials (tenant_id, id)
);
CREATE INDEX ai_model_configs_tenant_enabled ON ai.model_configs (tenant_id, enabled, approved);
CREATE INDEX ai_model_configs_capabilities ON ai.model_configs USING gin (capabilities);

CREATE TABLE ai.tenant_settings (
  tenant_id uuid PRIMARY KEY REFERENCES platform.tenants(id),
  ai_enabled boolean NOT NULL DEFAULT false,
  default_llm_model_id uuid,
  default_embedding_model_id uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, default_llm_model_id) REFERENCES ai.model_configs (tenant_id, id),
  FOREIGN KEY (tenant_id, default_embedding_model_id) REFERENCES ai.model_configs (tenant_id, id)
);

SELECT platform.enable_tenant_rls('ai', 'provider_credentials');
SELECT platform.enable_tenant_rls('ai', 'model_configs');
SELECT platform.enable_tenant_rls('ai', 'tenant_settings');
