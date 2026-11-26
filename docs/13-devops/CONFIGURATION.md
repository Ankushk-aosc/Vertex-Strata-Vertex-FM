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
| ANTHROPIC_API_KEY | (secret) | optional locally |
| AI_MODEL_MAIN / AI_MODEL_FAST | claude-sonnet-5-5 / claude-haiku-5-5 | |
| AI_EXTERNAL_PROVIDERS_ENABLED | false | D-15 global gate for tenant-configured external providers |
| EMBEDDING_PROVIDER / EMBEDDING_API_KEY / EMBEDDING_DIM | voyage / … / 1024 | |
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
