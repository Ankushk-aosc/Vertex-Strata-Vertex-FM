# Configuration

12-factor; validated at startup with Zod (`src/config.ts`); app refuses to start on invalid config.

| Variable | Example | Notes |
|---|---|---|
| NODE_ENV | production | |
| PORT | 3000 | |
| DATABASE_URL | postgres://app_user@db:5432/vertex | app role without BYPASSRLS |
| DATABASE_MIGRATOR_URL | postgres://migrator@… | migrations only |
| REDIS_URL | redis://redis:6379 | |
| S3_ENDPOINT / S3_BUCKET_QUARANTINE / S3_BUCKET_DOCS / S3_REGION | | |
| OIDC_ISSUER | http://keycloak:8080/realms/vertex | |
| OIDC_AUDIENCE | vertex-api | |
| STRATA_APP_URL | https://strata.demo.vertex.example | Vertex Strata app origin: CORS allow-list, owner-portal and email links |
| FM_APP_URL | https://fm.demo.vertex.example | Vertex FM app origin: CORS allow-list, email links |
| CORS_EXTRA_ORIGINS | https://preview.demo.vertex.example | optional extra allowed origins; never `*`; https in production |
| SMTP_URL | smtp://mailpit:1025 | |
| SMS_PROVIDER_URL | http://mocks:4010/sms | |
| CLAMAV_HOST | clamav:3310 | |
| KMS_KEY_ID / LOCAL_MASTER_KEY | | envelope encryption |
| PAYLINK_SIGNING_KEY | (secret) | ES256 |
| ANTHROPIC_API_KEY | (secret) | Runtime key reference injected from the approved dev/demo secret stores |
| AI_MODEL_MAIN / AI_MODEL_FAST | claude-sonnet-5-5 / claude-haiku-5-5 | |
| AI_EXTERNAL_PROVIDERS_ENABLED | false | Keep false until PO/security approval and dev/demo secret installation are recorded |
| EMBEDDING_PROVIDER / EMBEDDING_DIM | mock / 1024 | Select an approved provider adapter and 1024-dimension model in tenant AI settings after D-15 |
| AI_DEFAULT_MONTHLY_BUDGET_USD | 50 | per tenant default |
| AI_RATE_LIMIT_USER_REQUESTS | 10 | Approved development default per user within a tenant, per rolling window |
| AI_RATE_LIMIT_TENANT_REQUESTS | 60 | Approved development default across all users in a tenant, per rolling window |
| AI_RATE_LIMIT_WINDOW_SECONDS | 60 | Approved development default for both rolling windows |
| OTEL_EXPORTER_OTLP_ENDPOINT | http://otel:4318 | |
| LOG_LEVEL | info | |
| FEATURE_FLAGS | ai.assistant,ai.drafts,fm.offline | |

Web app containers (one per product, `infra/web/Dockerfile`) read their own runtime environment at start:
`STRATA_APP_URL`, `FM_APP_URL`, `API_BASE_URL`, `AUTH_BASE_URL`, `OIDC_REALM`, `OIDC_CLIENT_ID`
(see `apps/vertex-*/deploy/app.env.example` and [PRODUCT_DEPLOYMENT.md](../05-architecture/PRODUCT_DEPLOYMENT.md)).

Tenant-level configuration lives in `platform.tenants.settings` (thresholds, jurisdictions, branding, integrations, AI) and scheme/property settings — edited via Settings UI, audited.

### D-15 provider onboarding

1. PO and security record the approved text and embedding providers, exact model IDs, data processing terms, no-training status, and retention period in the deployment decision record.
2. Store each credential as a separately named secret in the development and demo secret stores. Grant read access only to the matching API runtime. Do not add values to `.env.example`, workflow YAML, database rows, or logs.
3. Map the approved secret references into `ANTHROPIC_API_KEY` (Anthropic text API) and the encrypted tenant provider credential flow for the selected embedding adapter. Confirm the chosen adapter exposes the required embedding capability and dimension.
4. Keep `AI_EXTERNAL_PROVIDERS_ENABLED=false` until approval, data terms, secret availability in both environments, and successful credential verification are recorded. Then enable it as a deployment environment variable and configure approved text and embedding models in tenant AI settings.
5. Verify both credentials through the provider verification endpoint. Confirm text generation, 1024-dimension embeddings, outbound host allow-list, no-training/retention settings, and secret rotation runbook.

Current repository support provides external text adapters for Anthropic, OpenAI, Gemini, and Groq. Embedding adapters are implemented for OpenAI and Gemini, alongside the mock. There is no deployment secret-store connection configured in this checkout, and D-15 remains blocked until PO/security approval and real secret installation are completed.
