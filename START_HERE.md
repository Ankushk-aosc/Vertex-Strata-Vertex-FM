# Vertex Strata + Vertex FM: start here

Get the code from GitHub:

```sh
git clone -b integration/main-candidate https://github.com/Ankushk-aosc/Vertex-Strata-Vertex-FM.git
```

`integration/main-candidate` is the working branch: every finished change is merged into it, and the live demo is
deployed from it. (`main` is behind: it is updated from this branch only now and then.) The repository has no secrets; local development uses
the dummy values in `.env.example`.

## What it is

- **Vertex Strata**: strata (body corporate) management: schemes, lots, owners, levies, receipts, trust accounting,
  bank reconciliation, budgets, arrears, supplier invoices, meetings.
- **Vertex FM**: facilities management: properties, assets, work orders, triage and dispatch, PPM planning, SLA
  policies, suppliers and compliance, inspections.
- One API serves both. Every tenant's data is isolated in Postgres with row-level security.

## What is in the folders

| Folder | What it holds |
|---|---|
| `apps/api` | NestJS + Fastify API (TypeScript, Kysely, Postgres, Redis, BullMQ). Migrations in `apps/api/migrations`. |
| `apps/strata-frontend` | The Strata web app in use (React + Vite + Tailwind). |
| `apps/fm-frontend` | The FM web app in use (React + Vite + Tailwind). |
| `apps/vertex-strata`, `apps/vertex-fm` | The earlier web apps, kept for reference; not deployed. |
| `apps/mocks` | Mock bank, payment, collections, SMS and LLM providers for local work. |
| `packages/contracts` | The API contract types, generated from `docs/07-api/OPENAPI.yaml`. Regenerate, never hand-edit. |
| `packages/domain-kit` | Shared money, business-time and state-machine code. |
| `infra` | Docker, Keycloak realm, single-server and AWS deployment scripts. |
| `docs` | Requirements, architecture, API, database, testing and DevOps documentation. Start at `docs/README.md`. |
| `seed` | Synthetic demo data (tenants, users). |
| `EXECUTION_PLAN.md` | The step-by-step change log: what each change did and how it was checked. |

## Run it on your machine

You need Node 22 (see `.nvmrc`), pnpm 10 (`corepack enable`), and Docker Desktop with Compose v2.20 or newer.
Give Docker at least 6 GB of memory: Keycloak, ClamAV and Postgres together need it.

1. Clone the repository (above) and open the folder.
2. Follow **Quick start** in `README.md`:
   ```sh
   docker compose up -d
   pnpm install
   pnpm db:migrate
   pnpm db:seed
   pnpm auth:sync-clients
   ```
3. Start the API and the two apps:
   ```sh
   pnpm --filter @vertex/api dev
   pnpm --filter @vertex/strata-frontend dev   # http://localhost:5173
   pnpm --filter @vertex/fm-frontend dev       # http://localhost:5174
   ```
4. Sign in with a seeded user from the table in `README.md` (for example `maya.manager@northshore.example` for
   Strata, `fiona.fm@northshore.example` for FM). The shared local password is `SEED_USER_PASSWORD` in
   `.env.example`. Staff accounts must set up an authenticator app at first sign-in.

Keycloak needs 2–3 minutes on a cold start. Check with `docker compose ps`.

## Checks to run before opening a pull request

```sh
pnpm typecheck
pnpm lint
pnpm test          # unit tests
pnpm test:db       # database and API tests (needs docker compose up and pnpm db:migrate)
pnpm generated:check
```

## The live demo

- Strata: https://strata.16-192-205-200.sslip.io
- FM: https://fm.16-192-205-200.sslip.io

The demo sign-ins are not in this zip. Ask the project owner for your own demo user.

## Working rules (short version)

- Work on a branch named `step/<id>-<name>`, open a pull request into `integration/main-candidate`, and merge only
  when CI is green. Never push to `main`.
- Never put mock or invented data in a screen to make it look finished. If the API has no data for a field, show it
  as unavailable.
- Every new API route needs `@Permission` (or `@Public`), and every new tenant table needs forced row-level security.
- Don't change ledger, levy or payment logic, row-level security policies or existing migrations without the
  project owner's approval. New migrations take the next unused number.
- After changing `docs/07-api/OPENAPI.yaml`, regenerate the client with `pnpm --filter @vertex/contracts gen`.
- Never weaken or skip a failing test to get green. Fix the cause.

## Open items worth knowing

- The screens read and write the real API. One FM Analytics chart ("Planned vs Reactive Spend Trend") is still
  labelled "Sample data: not connected".
- The newest entries at the top of the log in `EXECUTION_PLAN.md` list what was checked and what is still open.
- Product decisions D-01 to D-14 belong to the project owner. Where the code uses a default for one of them, it says
  "default used, not signed off".
