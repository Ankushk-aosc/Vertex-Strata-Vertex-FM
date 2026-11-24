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
| STRATA_TRUST_ACCOUNTS_JSON | unset | Optional deployment-secret JSON array of pre-encrypted trust-account details, resolved by tenant, jurisdiction, and scheme registration number. |
| STRATA_CRN_PROFILE | unset | Versioned adapter/profile selector. `numeric-luhn-poc` is the only current selector and is restricted to non-production. Unknown, unavailable, and unapproved production profiles return 503 for lot creation. |
| PUBLIC_BASE_URL | https://demo.vertex.example | links in emails |
| SMTP_URL | smtp://mailpit:1025 | |
| SMS_PROVIDER_URL | http://mocks:4010/sms | |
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

## Strata runtime

- Keycloak access tokens need `sub`, `tid` (tenant UUID), and `mid` (membership UUID). The local realm maps the last two from admin-only user attributes. In an existing realm, add the admin-only attributes to the user profile and the two mappers to the `vertex-web` client. The API validates the token and checks the active tenant, user and membership in PostgreSQL. Role assignments come from PostgreSQL.
- Each `STRATA_TRUST_ACCOUNTS_JSON` record has `tenantId`, `jurisdiction`, `registrationNo`, `bank`, `bsb` in `000-000` format, `last4`, and `encryptedAccountNumber` as base64 ciphertext. Use the approved encrypted source and deliver the JSON as a deployment secret. When a scheme lacks a configured account, creation returns 503.
- The numeric POC reference uses the digits from the scheme registration and a lot number of up to four digits, plus its POC Luhn check digit. Its persisted profile ID is `numeric-luhn-poc-v1`; the configuration selector remains `numeric-luhn-poc` for backward compatibility.
- Production rejects the POC selector. An approved provider integration must register a versioned profile, body builder and check-digit implementation behind `LotCrn`, then explicitly allow that profile in production. Configuration alone cannot approve a provider format.

Tenant-level configuration lives in `platform.tenants.settings` (thresholds, jurisdictions, branding, integrations, AI) and scheme/property settings — edited via Settings UI, audited.
