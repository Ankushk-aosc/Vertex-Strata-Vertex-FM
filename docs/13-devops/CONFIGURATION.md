# Configuration

12-factor; validated at startup with Zod (`src/config.ts`); app refuses to start on invalid config.

| Variable | Example | Notes |
|---|---|---|
| NODE_ENV | production | Must be set in any deployment. Unset with an `https` OIDC_ISSUER, the API refuses to start |
| PORT | 3000 | |
| DATABASE_URL | postgres://app_user@db:5432/vertex | app role without BYPASSRLS |
| DATABASE_MIGRATOR_URL | postgres://migrator@… | migrations only |
| REDIS_URL | redis://redis:6379 | Also holds the API rate-limit counters, shared by every API instance (SF-11). While Redis is unreachable each instance counts on its own and logs `rate_limit.redis_unavailable` once |
| RATE_LIMIT_MAX / RATE_LIMIT_WINDOW_MS | 200 / 10000 | Requests per client address per window (API-RL-01) |
| TRUST_PROXY | 10.0.0.0/8 | Which hops may set `X-Forwarded-For` (SF-11). `none` (default): the socket address is the client, the header is ignored. A hop count `1`-`10`, or a comma list of proxy IPs/CIDRs (`loopback`, `linklocal`, `uniquelocal` allowed). Set it to the reverse proxy / load balancer in front of the API, or every client shares the proxy's budget. "Trust everyone" (`true`, `0.0.0.0/0`) is refused |
| S3_ENDPOINT / S3_BUCKET_QUARANTINE / S3_BUCKET_DOCS / S3_REGION | | |
| OIDC_ISSUER | http://keycloak:8080/realms/vertex | `https` required in production (SF-13) |
| OIDC_JWKS_URL | | Optional (defaults to the issuer's certs endpoint); `https` required in production |
| OIDC_AUDIENCE | vertex-api | |
| STRATA_APP_URL | https://strata.demo.vertex.example | Vertex Strata app origin: CORS allow-list, owner-portal and email links |
| FM_APP_URL | https://fm.demo.vertex.example | Vertex FM app origin: CORS allow-list, email links |
| CORS_EXTRA_ORIGINS | https://preview.demo.vertex.example | optional extra allowed origins; never `*`; https in production |
| SMTP_URL | smtps://user:pass@smtp.example.com:465 | `smtps://` (implicit TLS, certificate verified) required in production; credentials in the URL send AUTH PLAIN. `smtp://mailpit:1025` locally |
| PAYMENTS_PROVIDER_URL / BANK_PROVIDER_URL / COLLECTIONS_PROVIDER_URL / SMS_PROVIDER_URL | https://… | Required in production. Default to the local mocks (`http://localhost:4010/…`) only outside production |
| RESIDENT_APP_WEBHOOK_URL / RESIDENT_APP_WEBHOOK_SECRET | https://… / (secret) | Required in production; the secret's dev value is refused |
| AI_FALLBACK_URL | http://mocks:4010/llm | Optional. In production it must be https and not a mock, unless ALLOW_MOCK_PROVIDERS |
| ALLOW_MOCK_PROVIDERS | false | Production only. `true` lets a **demo** deployment use the mock providers (D-07..D-09: no real provider chosen) and a plain `smtp://` relay. Never a default; logged as a warning at every start |
| CLAMAV_HOST | clamav:3310 | |
| KMS_KEY_ID / LOCAL_MASTER_KEY | | envelope encryption |
| PAYLINK_SIGNING_KEY | (secret) | ES256 |
| ANTHROPIC_API_KEY | (secret) | optional locally |
| AI_MODEL_MAIN / AI_MODEL_FAST | claude-sonnet-5-5 / claude-haiku-5-5 | |
| EMBEDDING_PROVIDER / EMBEDDING_API_KEY / EMBEDDING_DIM | voyage / … / 1024 | |
| AI_DEFAULT_MONTHLY_BUDGET_USD | 50 | per tenant default |
| OTEL_EXPORTER_OTLP_ENDPOINT | http://otel:4318 | |
| LOG_LEVEL | info | |
| FEATURE_FLAGS | ai.assistant,ai.drafts,fm.offline | |

## Production start-up checks

With `NODE_ENV=production` the API refuses to start, listing every problem at once, when:
- a required value is missing (no local defaults apply);
- a browser origin is not `https`;
- OIDC_ISSUER or OIDC_JWKS_URL is not `https` (SF-13: the token signing keys are fetched from it);
- a secret still has its local `dev-only-…` value: CURSOR_SECRET, KEYCLOAK_ADMIN_CLIENT_SECRET, LOCAL_MASTER_KEY, S3_SECRET_ACCESS_KEY, PAYMENTS_WEBHOOK_SECRET, COLLECTIONS_WEBHOOK_SECRET, PAYLINK_SIGNING_KEY, RESIDENT_APP_WEBHOOK_SECRET;
- a provider URL is unset, or (without ALLOW_MOCK_PROVIDERS) points at localhost, a loopback address or the `mocks` service, or is not `https`;
- SMTP_URL is not `smtps://` (without ALLOW_MOCK_PROVIDERS).

Web app containers (one per product, `infra/web/Dockerfile`) read their own runtime environment at start:
`STRATA_APP_URL`, `FM_APP_URL`, `API_BASE_URL`, `AUTH_BASE_URL`, `OIDC_REALM`, `OIDC_CLIENT_ID`
(see `apps/vertex-*/deploy/app.env.example` and [PRODUCT_DEPLOYMENT.md](../05-architecture/PRODUCT_DEPLOYMENT.md)).

Tenant-level configuration lives in `platform.tenants.settings` (thresholds, jurisdictions, branding, integrations, AI) and scheme/property settings — edited via Settings UI, audited.
