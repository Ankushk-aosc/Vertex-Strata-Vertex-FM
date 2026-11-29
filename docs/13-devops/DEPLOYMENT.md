# Deployment

## Artifacts
- `vertex-api` image (Node 22 alpine, non-root, read-only FS) — runs `api` or `worker` by `ROLE` env.
- `vertex-strata-web` and `vertex-fm-web` images (Nginx serving each product app's static build, CSP headers), built from `infra/web/Dockerfile`; each is deployed to its own domain and configured at container start ([PRODUCT_DEPLOYMENT.md](../05-architecture/PRODUCT_DEPLOYMENT.md)).
- `vertex-mocks` image.
- Keycloak with realm import.

## Topology (demo, reference AWS — independent proposal)
Implemented as infrastructure code in `infra/aws/` (DEP-01; prepared, **not deployed**): see
[AWS_DEPLOYMENT.md](AWS_DEPLOYMENT.md) for the stacks, the exact first-deployment order and the evidence. Where it
differs from the sketch below (worker 1, S3 SSE-S3 rather than KMS, no OTel collector, no Helm chart), that file wins.

ALB (TLS) → ECS Fargate services: strata-web (2) on strata.<domain>, fm-web (2) on fm.<domain>, api (2), worker (2), keycloak (1); RDS PostgreSQL 16 (Multi-AZ optional) with pgvector; ElastiCache Redis; S3 (SSE-KMS, block public); CloudWatch/OTel collector sidecar; Secrets Manager. Equivalent Helm chart for k8s in `infra/helm`.

## Procedure
1. `release.yml` builds & signs images.
2. Run migration task (one-off) → wait success.
3. Rolling update api/worker (min healthy 100%, max 200%); health checks `/healthz` (liveness) and `/readyz` (DB, Redis, S3 reachable).
4. Smoke tests (login, list schemes, create WO in demo tenant sandbox).
5. Mark release; post deploy note.

Each product app deploys on its own (its own pipeline and image); the platform (api/worker, migrations) deploys only when it changes.

Local: `docker compose up -d && pnpm migrate && pnpm seed && pnpm dev`. Both app images on their own local domains: `docker compose -f infra/docker-compose.apps.yml up -d --build`.
