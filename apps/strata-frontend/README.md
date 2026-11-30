# @vertex/strata-frontend

The frontend from `vertex-strata 2.zip`, added alongside `apps/vertex-strata` and connected to the shared API (`apps/api`) and Keycloak.

## Run it locally

```sh
docker compose up -d                      # from the repo root: Postgres, Redis, Keycloak, ...
pnpm install
pnpm db:migrate && pnpm db:seed           # once
pnpm --filter @vertex/api run build && node apps/api/dist/main.js    # API on :3000
pnpm --filter @vertex/strata-frontend run dev       # http://localhost:5173
```

It uses port 5173 and the Keycloak client `vertex-strata`, the same as `apps/vertex-strata`, so the two cannot run at the same time.
Runtime settings come from `public/config.js` (`window.__VERTEX_CONFIG__`); nothing is compiled into the bundle.

## Sign-in

Real OIDC Authorization Code + PKCE against the `vertex` realm (`oidc-client-ts`, tokens in sessionStorage). The password and
authenticator code are typed on the Keycloak page, never in this app. Signed-in users: `seed/identity.json`, password
`SEED_USER_PASSWORD` in `.env.example`. Staff must enrol an authenticator at first sign-in. A 401 sends you to `/login`;
a 403 `MFA_REQUIRED` / `STEP_UP_MFA_REQUIRED` sends you to `/mfa`.

Known local issue: a Keycloak container created before commit a92598f (28 Nov) does not put `otp` in the token's `amr`, so the
API answers MFA_REQUIRED even after a code. Fix: `docker compose up -d --force-recreate keycloak` (resets local Keycloak data,
including enrolled authenticators), or run the API with `MFA_ENFORCEMENT=off` locally.

## What is live and what is still sample

Live (real API data; on failure the screen shows the error, never fallback data):
- Dashboard KPIs: buildings, lots, outstanding levies, % paid (`/strata/dashboard`, `/strata/schemes`)
- Aged debtors report RPT-ST-01 with CSV export (`/strata/reports/aged-debtors`)
- Signed-in user in the header (`/me`)

Still sample (local data in the bundle, not saved): Every menu item named "Demo · …", and the dashboard panels tagged "Sample data" (portfolio overview, performance chart, buildings list). Total Owners shows "—": the dashboard API has no owner count.

## Checks

`pnpm --filter @vertex/strata-frontend run typecheck` · `run test` · `run build` · `pnpm exec eslint apps/strata-frontend`

---

_Original README from the ZIP follows._

# Vertex Strata — Enterprise Australian Strata & Body Corporate Platform

Enterprise web application for Australian strata schemes, body corporate administration, trust accounting, levy management, compliance, and owner engagement (AUD · `Australia/Sydney` · NSW SSMA 2015 / QLD BCCM / VIC OC / WA Strata Titles).

## Repository Structure

```text
vertex-strata/
├── deploy/                     # Production container & Nginx SPA deployment
│   ├── Dockerfile              # Multi-stage Node 20 -> Nginx 1.27 Alpine build
│   ├── docker-entrypoint.sh    # Runtime /config.js injection from env vars
│   ├── nginx.conf              # SPA routing, security headers, gzip, caching
│   └── app.env.example         # Australian production environment template
├── docs/                       # Product, architecture, API, UX & compliance specs
├── public/
│   ├── assets/                 # Brand & UI imagery
│   └── config.js               # Local runtime config (overwritten in container)
├── src/
│   ├── components/
│   │   ├── layout/             # AppShell, Sidebar, SubModuleNav, TopBar, Breadcrumbs
│   │   └── ui/                 # DataTable, KPITile, StatusBadge, MoneyText, etc.
│   ├── config/
│   │   └── navigation.ts       # Module registry & Demo/Live service flags
│   ├── context/                # AuthContext, TenantContext, AIAssistantContext
│   ├── features/
│   │   ├── strata/             # Strata Dashboard, Aged Debtors, Finance, Property, Ops
│   │   ├── external/           # Contractor & Customer Portals
│   │   ├── field/              # Field Execution & Asset Capture
│   │   └── settings/           # RBAC Users, Audit Logs, AI & Statutory Settings
│   ├── lib/
│   │   ├── vertexApi.ts        # Runtime API client (window.__VERTEX_CONFIG__.apiBaseUrl)
│   │   ├── generateCertificateImage.ts
│   │   └── strataMockData.ts   # Demo fallback datasets
│   └── types/                  # TypeScript domain models
├── index.html                  # Loads runtime /config.js before app boot
├── package.json
├── tailwind.config.js
├── tsconfig.json
└── vite.config.ts
```

## Service Connection Status

| Module / Service | Status | Notes |
| --- | --- | --- |
| **Dashboard** | **Backend Connected** | Live KPIs & scheme filter via `GET /strata/dashboard` & `GET /strata/schemes` (graceful fallback if offline) |
| **Aged Debtors (`RPT-ST-01`)** | **Backend Connected** | Live report via `GET /strata/reports/aged-debtors` with CSV export |
| **All Other Modules (`Demo · ...`)** | **Demo** | Labeled `Demo ·` in navigation; backed by local mock datasets |

## Local Development

```bash
npm install
npm run dev
```

Update `public/config.js` to point `apiBaseUrl` at your local or staging API server.

## Enterprise Production Build & Docker Deployment

```bash
# Typecheck + production bundle
npm run build

# Build container image
docker build -f deploy/Dockerfile -t vertex-strata:latest .

# Run with Australian production environment variables
docker run -d -p 8080:80 --env-file deploy/app.env.example vertex-strata:latest
```
