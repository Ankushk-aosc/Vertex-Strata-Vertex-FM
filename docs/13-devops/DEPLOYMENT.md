# Deployment

## Artifacts
- `vertex-api` image (Node 22 alpine, non-root, read-only FS) — runs `api` or `worker` by `ROLE` env.
- `vertex-strata-web` and `vertex-fm-web` images (Nginx serving each product app's static build, CSP headers), built from `infra/web/Dockerfile`; each is deployed to its own domain and configured at container start ([PRODUCT_DEPLOYMENT.md](../05-architecture/PRODUCT_DEPLOYMENT.md)).
- `vertex-mocks` image.
- Keycloak with realm import: the **production** realm, never `infra/keycloak/vertex-realm.json` as is (see Production realm).

## Topology (demo, reference AWS — independent proposal)
Implemented as infrastructure code in `infra/aws/` (DEP-01; prepared, **not deployed**): see
[AWS_DEPLOYMENT.md](AWS_DEPLOYMENT.md) for the stacks, the exact first-deployment order and the evidence. Where it
differs from the sketch below (worker 1, S3 SSE-S3 rather than KMS, no OTel collector, no Helm chart), that file wins.

ALB (TLS) → ECS Fargate services: strata-web (2) on strata.<domain>, fm-web (2) on fm.<domain>, api (2), worker (2), keycloak (1); RDS PostgreSQL 16 (Multi-AZ optional) with pgvector; ElastiCache Redis; S3 (SSE-KMS, block public); CloudWatch/OTel collector sidecar; Secrets Manager. Equivalent Helm chart for k8s in `infra/helm`.

## Production realm (SF-13)
`infra/keycloak/vertex-realm.json` is the local development realm: dev-only client secrets, eleven seeded users with
a shared dev password, the mock resident app's client (`mock-resident-app`), a test corporate IdP (`corp`) on
localhost and localhost redirect URIs. Build the realm to import from it, and check any realm file before import:

```
pnpm auth:production-realm --strata-url https://strata.<domain> --fm-url https://fm.<domain> --out vertex-realm.production.json
pnpm auth:production-realm --check vertex-realm.production.json
```

The build drops every person, the dev-only clients, identity providers (tenant SSO is configured per tenant) and every
client secret; points the two web clients at the given https origins only; and sets `sslRequired: all`. Realm
settings (MFA browser flow, brute-force protection, password policy, PKCE, mappers) are kept. The check exits 1,
listing each problem, on seeded users, dev-only clients or values, client secrets, identity providers, http or
localhost URLs, wildcard redirects, the password or implicit grant, self-registration, or `sslRequired` other than
`all`. It keeps the service-account user of each client that stays, without credentials (QA-D18):
`service-account-vertex-api-admin` holds the `realm-management` roles `view-users` and `manage-users` the API invites
people with. The check also refuses a realm where a service-account client has no service-account user, where that
user has credentials, or where `vertex-api-admin` lacks either role. After import Keycloak generates the confidential clients' secrets (verified on Keycloak's admin API: the
imported `vertex-api-admin` had a new 32-character secret); copy `vertex-api-admin`'s into the API's
`KEYCLOAK_ADMIN_CLIENT_SECRET`. The first tenant admin is invited through the API.

## Procedure
1. `release.yml` builds & signs images.
2. Run migration task (one-off) → wait success.
3. Rolling update api/worker (min healthy 100%, max 200%); health checks `/healthz` (liveness) and `/readyz` (DB, Redis, S3 reachable).
4. Smoke tests (login, list schemes, create WO in demo tenant sandbox).
5. Mark release; post deploy note.

Each product app deploys on its own (its own pipeline and image); the platform (api/worker, migrations) deploys only when it changes.

Local: `docker compose up -d && pnpm migrate && pnpm seed && pnpm dev`. Both app images on their own local domains: `docker compose -f infra/docker-compose.apps.yml up -d --build`.
