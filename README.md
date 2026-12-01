# Vertex Strata + Vertex FM

An independent proof of concept modelled on capabilities that Urbanise publicly describes for Strata and FM.
It uses no Urbanise code, private API, internal design or data. The architecture is our own PROPOSED design.
Documentation starts at [docs/README.md](docs/README.md); the delivery backlog is in Plane (see [docs/16-plane](docs/16-plane/README.md)).

## Quick start

Prerequisites: Node 22+ (see `.nvmrc`), pnpm 10 (`corepack enable`), and Docker with Compose v2.20+.

```sh
docker compose up -d     # Postgres, Redis, S3 object store, Keycloak, Mailpit, ClamAV
pnpm install
pnpm db:migrate          # schema baseline with RLS (run once, and after pulling new migrations)
pnpm db:seed             # tenants and test users (seed/identity.json), matching the Keycloak realm
pnpm auth:sync-clients   # once: adds the vertex-strata / vertex-fm OIDC clients to a running Keycloak
pnpm dev                 # api :3000, Strata app :5173, FM app :5174, mocks :4010
```

The supplied frontends (`apps/strata-frontend`, `apps/fm-frontend`) run on the same ports instead:
`pnpm --filter @vertex/strata-frontend dev` / `pnpm --filter @vertex/fm-frontend dev`. All of it in containers (API
plus both frontends): `docker compose -f compose.yaml -f infra/docker-compose.stack.yml up -d --build`.
Deploying them (Docker, AWS Amplify, S3 + CloudFront, ECS, single server):
[docs/13-devops/FRONTEND_DEPLOYMENT.md](docs/13-devops/FRONTEND_DEPLOYMENT.md).

### Signing in (local)

Every API route needs a Keycloak access token except the probes. Seeded users (all synthetic) are listed in [seed/identity.json](seed/identity.json); their shared password is `SEED_USER_PASSWORD` in [.env.example](.env.example).

| Who | Username | Notes |
|---|---|---|
| Staff, Northshore (T1) | `maya.manager@northshore.example`, `sam.accounts@…`, `fiona.fm@…`, `carl.coord@…`, `tara.tech@…`, `tom.tech@…`, `admin@…`, `audit@…` | Must enrol TOTP (authenticator app) at first sign-in |
| Staff, Riverbend (T2) | `riley.manager@riverbend.example` | Tenant-isolation checks |
| Contractor in both tenants | `sparky@brightelectrical.example` | No roles yet (supplier scopes arrive with VX-042); use for tenant switching |
| SSO user | `dana.sso@northshore.example` | Choose "Northshore corporate SSO" on the login page; signs in through the local `corp-idp` realm, which stands in for Microsoft Entra ID |

Realm changes need a re-import: `docker compose up -d --force-recreate keycloak` (this resets local Keycloak data, including enrolled TOTP devices). For the web app clients only, `pnpm auth:sync-clients` updates a running Keycloak without a reset.

No `.env` is needed for local development. The API falls back to the local compose defaults, which are the same dummy values as [.env.example](.env.example).
Copy `.env.example` to `.env` only to override something.

| Service | URL | Notes |
|---|---|---|
| Vertex Strata app | http://localhost:5173 | `apps/vertex-strata`; calls the API cross-origin (CORS allow-list) |
| Vertex FM app | http://localhost:5174 | `apps/vertex-fm`; same sign-in (single sign-on) and tenant as the Strata app |
| API | http://localhost:3000/api/v1/health | Probes: `/healthz` (liveness), `/readyz` (Postgres and Redis) |
| Mocks | http://localhost:4010/health | bank, payments, collections, resident-app, sms, llm (each answers 501 until VX-062) |
| Keycloak | http://localhost:8080 | Realm `vertex`; local admin credentials are in `infra/docker-compose.yml` |
| Mailpit | http://localhost:8025 | Captures all outgoing email |
| S3 API | http://localhost:9000 | Buckets `vertex-quarantine`, `vertex-docs` |
| Postgres | localhost:5432 | DB `vertex`; roles `app_user` (no BYPASSRLS) and `migrator` |

On a cold start, Keycloak needs about 2–3 minutes (a one-off build step), and ClamAV needs several minutes to download signatures. Check with `docker compose ps`.

## Scripts

| Command | What it does |
|---|---|
| `pnpm lint` | ESLint, flat config from `packages/eslint-config` |
| `pnpm typecheck` | `tsc --noEmit` in every package |
| `pnpm test` | Vitest unit tests in every package |
| `pnpm build` | Production builds of every package |
| `pnpm build:strata` / `pnpm build:fm` / `pnpm build:platform` | Builds one deployable and only the workspace packages it depends on |
| `pnpm db:migrate` | Applies `apps/api/migrations/*.sql` as the `migrator` role (forward-only, advisory-locked) |
| `pnpm db:seed` | Idempotent identity seed: 2 tenants, 11 users, memberships and roles from `seed/identity.json` |
| `pnpm test:db` | Database acceptance tests as `app_user`: RLS, ledger triggers, grants, the API core over HTTP (idempotency, pagination, locking) and authentication (JWT validation, memberships, roles, /me). Needs compose up and migrations applied; tokens come from a local test issuer, not Keycloak |

CI: `ci.yml` runs the repo-wide gates on every PR (lint, generated files, gitleaks, compose config). `platform.yml`, `strata-app.yml` and `fm-app.yml` build, test, package and (once D-16 sets a target) deploy the shared platform and each product app. Each runs only when its own paths or a shared contract change.

## API conventions (VX-003)

The core lives in `apps/api/src/core`:

- `TenantTransaction.run()` opens a transaction with `SET LOCAL app.tenant_id`, which RLS reads. Repositories extend `ScopedRepository`, so they cannot query without a tenant.
- Errors are RFC 9457 Problem Details (`application/problem+json`) with `code` and `traceId`, and never include internals.
- Lists use signed keyset cursors (`?limit=&cursor=`), and undeclared filters return 400 `UNKNOWN_FILTER`.
- `@Idempotent()` routes require `Idempotency-Key`. A replay returns the stored response with `Idempotent-Replayed: true`.
- Versioned updates require `If-Match: "<version>"`; a stale version returns 409 `VERSION_CONFLICT`.
- Logs are JSON (pino), one line per request, with credentials, tokens and bank fields scrubbed at any depth.

## Layout

See [docs/15-build/REPOSITORY_STRUCTURE.md](docs/15-build/REPOSITORY_STRUCTURE.md).

- `apps/api` is NestJS on Fastify, with the API and worker entrypoints.
- `apps/vertex-strata` and `apps/vertex-fm` are the two product web apps (React and Vite), each deployed on its own domain; see [docs/05-architecture/PRODUCT_DEPLOYMENT.md](docs/05-architecture/PRODUCT_DEPLOYMENT.md).
- `apps/mocks` holds the mock external providers.
- `packages/{shared-ui,web-platform,contracts,domain-kit,eslint-config}` are shared packages.
- `infra/` holds compose, Postgres init and the Keycloak realm.
- `seed/` and `e2e/` are placeholders for later work items.

## Windows notes

The repo works from native Windows: it was bootstrapped and verified with Git Bash, Docker Desktop and Node 24.
If you see path or line-ending problems, use WSL 2 and clone inside the Linux filesystem. `.gitattributes` forces LF line endings.

## Deviations from the docs (VX-001)

| Docs say | Bootstrap uses | Why |
|---|---|---|
| MinIO for the S3 API | SeaweedFS 3.80 (Apache-2.0) | MinIO's public images can no longer be pulled anonymously (Docker Hub and quay.io both refuse). Apps use only the S3 API (ADR-012), so this is swappable. |
| NestJS 10 | NestJS 11 | Current supported major. Same Fastify adapter and DI model. |

Library majors are otherwise pinned to the documented stack: TypeScript 5.9, React 18, Vite 6, Vitest 3, ESLint 9, Zod 3.
Newer majors exist, such as TypeScript 7, NestJS 12 and React 19. Upgrade them deliberately, not during the 5-day build.
