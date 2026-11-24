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
pnpm dev                 # api :3000, web :5173, mocks :4010
```

No `.env` is needed for local development. The API falls back to the local compose defaults, which are the same dummy values as [.env.example](.env.example).
Copy `.env.example` to `.env` only to override something.

| Service | URL | Notes |
|---|---|---|
| Web app | http://localhost:5173 | Proxies `/api` to the API |
| API | http://localhost:3000/api/v1/health | Bare `/health` is used for liveness probes |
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
| `pnpm build` | Production builds of api and web |
| `pnpm db:migrate` | Applies `apps/api/migrations/*.sql` as the `migrator` role (forward-only, advisory-locked) |
| `pnpm test:db` | Database acceptance tests (RLS, ledger triggers, grants) as `app_user`; needs compose up and migrations applied |

CI (`.github/workflows/ci.yml`) runs lint, typecheck, unit tests and build. It also runs gitleaks over the full git history and validates the compose file.

## Layout

See [docs/15-build/REPOSITORY_STRUCTURE.md](docs/15-build/REPOSITORY_STRUCTURE.md).

- `apps/api` is NestJS on Fastify, with the API and worker entrypoints.
- `apps/web` is React and Vite.
- `apps/mocks` holds the mock external providers.
- `packages/{ui,contracts,domain-kit,eslint-config}` are shared packages.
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
