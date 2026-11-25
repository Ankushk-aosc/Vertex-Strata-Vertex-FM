# Independent product deployment (Vertex Strata and Vertex FM on their own domains)

Status: **Accepted** as a project requirement (2026-11-24); ADR-017. This is our own PROPOSED design for the POC.
It does not describe how Urbanise deploys its products (UNKNOWN).

## Target

```
                    SHARED VERTEX PLATFORM
        identity (Keycloak realm "vertex") · tenant context · RBAC
                      shared API (/api/v1)
                   shared PostgreSQL (RLS by tenant)
              ┌──────────────────┴──────────────────┐
       apps/vertex-strata                     apps/vertex-fm
       STRATA_APP_URL                         FM_APP_URL
       e.g. https://strata.<domain>           e.g. https://fm.<domain>
```

The two product apps are separate static builds and separate container images. They share one API, one database,
one identity realm and one set of tenants, users, roles and permissions. No domain is hard-coded anywhere.

## Repository

| Path | Owns | Deploys as |
|---|---|---|
| `apps/vertex-strata` | Strata menu and routes (`/app/strata/*`, `/portal`, `/pay/{token}`), its config and deploy env | `vertex-strata-web` image → `STRATA_APP_URL` |
| `apps/vertex-fm` | FM menu and routes (`/app/fm/*`, `/field`, `/fm-portal`), its config and deploy env | `vertex-fm-web` image → `FM_APP_URL` |
| `packages/web-platform` | Shared web platform: runtime config, OIDC sign-in, typed API client, tenant switching, licence gate, staff shell, shared menu sections (Common, Settings) | bundled into each app |
| `packages/shared-ui` | Shared presentational components (VX-061) | bundled into each app |
| `packages/contracts` | Types generated from `docs/07-api/OPENAPI.yaml` (the shared-platform contract) | bundled |
| `apps/api` | Shared API and worker for both products | `vertex-api` image |

Shared code exists once. Each app contributes only a `ProductDefinition` (its menu section and routes,
`apps/<app>/src/product.tsx`); everything else comes from `@vertex/web-platform`. Each app's bundle contains only
its own product's screens. Future Strata screens (VX-063, VX-065) go in `apps/vertex-strata`, FM screens and the
technician PWA (VX-064) go in `apps/vertex-fm`, and shared ones go in `packages/shared-ui` or `packages/web-platform`.

## API boundaries

The existing API (ADR-007, `OPENAPI.yaml`) already separates the areas; no duplicate APIs were added.

| Conceptual area | Existing routes |
|---|---|
| auth, users, tenant | `/api/v1/me`, `/api/v1/me/tenant-switch` (identity via Keycloak; users, memberships and roles in `platform`) |
| rbac | server-side role resolution and `@Permission` on every route (ADR-016, VX-005) |
| shared | `/api/v1/suppliers`, `/api/v1/contacts`, `/api/v1/documents`, `/api/v1/integrations/*` |
| strata | `/api/v1/strata/*` |
| fm | `/api/v1/fm/*` |

`ProductGuard` (`apps/api/src/auth/product.guard.ts`) runs after authentication on every request. A `/strata/*` or
`/fm/*` route returns **403 `PRODUCT_NOT_LICENSED`** when the caller's tenant does not license that product
(FT-SH-01; `platform.tenants.products`). This is enforced on the API whatever domain the request comes from.
RBAC still applies on top of it.

## Database ownership

One PostgreSQL database for both products. A separate domain does not mean a separate database.

| Schema | Owner | Contents |
|---|---|---|
| `platform` | shared | tenants (incl. `products[]`), users, memberships, role assignments, audit, outbox, documents, integration events |
| `common` | shared | suppliers, compliance, contacts |
| `strata` | Strata | schemes, lots, ownerships, ledger, … |
| `fm` | FM | properties, locations, assets, … |

RLS on `tenant_id` (ADR-002) isolates tenants in every schema, regardless of the product or domain.

## Authentication and tenant context across domains

```
user → strata.<domain> ─┐                      ┌→ token (aud vertex-api, tid) → API → tenant context (RLS) → RBAC → product guard
                        ├→ Keycloak realm vertex ┤
user → fm.<domain> ─────┘                      └→ same realm, same user, same tenants
```

- Each app has its own public PKCE client (`vertex-strata`, `vertex-fm`) with redirect URIs only for its own
  domain (`infra/keycloak/vertex-realm.json`). Both clients add the `vertex-api` audience and the `tid` claim.
- Both sign in against the same realm, so one Keycloak session gives single sign-on across the two domains.
  Tokens are held per app in `sessionStorage` and are never shared between domains.
- The API resolves the tenant, memberships, roles and licensed products server-side (ADR-016), identically for both apps.
- When the tenant licenses both products, each app's top bar links to the other app. When it licenses only one,
  the other app shows "not enabled" with a link to the licensed one.

## CORS

The apps call the API cross-origin. The API allows exactly `STRATA_APP_URL`, `FM_APP_URL` and optional
`CORS_EXTRA_ORIGINS`:
- Origins are validated at start-up. A value containing `*`, a path or a non-origin is refused, and production requires https.
- Credentials are not allowed (bearer tokens, no cookies). An unlisted origin gets no `Access-Control-Allow-Origin`.
- Allowed request headers: `Authorization`, `Content-Type`, `Idempotency-Key`, `If-Match`, `X-Request-Id`, `traceparent`.
- Exposed response headers: `ETag`, `Location`, `Retry-After`, `X-Request-Id`, `Idempotent-Replayed`.

## Configuration

| Variable | Used by | Example |
|---|---|---|
| `STRATA_APP_URL` | API (CORS, owner-portal links), both apps (link between products) | `https://strata.<domain>` |
| `FM_APP_URL` | API (CORS), both apps | `https://fm.<domain>` |
| `CORS_EXTRA_ORIGINS` | API, optional | `https://preview.<domain>` |
| `API_BASE_URL` | both apps | `https://api.<domain>/api/v1` |
| `AUTH_BASE_URL`, `OIDC_REALM` | both apps (the OIDC authority is `${AUTH_BASE_URL}/realms/${OIDC_REALM}`) | `https://auth.<domain>`, `vertex` |
| `OIDC_CLIENT_ID` | each app (its own client) | `vertex-strata` / `vertex-fm` |

The web images read these when the container starts (`infra/web/40-vertex-config.sh` writes `/config.js`; the
Nginx template puts the API and auth origins in the CSP `connect-src`). So one image can be promoted to any
environment or domain without a rebuild. A missing or unsafe value stops the container. Per-app examples:
`apps/vertex-strata/deploy/app.env.example`, `apps/vertex-fm/deploy/app.env.example`.

## Build, test and deploy independently

| | Build | Test | Image | Pipeline |
|---|---|---|---|---|
| Strata | `pnpm build:strata` | `pnpm --filter @vertex/strata-app... test` | `infra/web/Dockerfile` `APP=vertex-strata` | `.github/workflows/strata-app.yml` |
| FM | `pnpm build:fm` | `pnpm --filter @vertex/fm-app... test` | `infra/web/Dockerfile` `APP=vertex-fm` | `.github/workflows/fm-app.yml` |
| Shared platform | `pnpm build:platform` | platform unit + `pnpm test:db` | `apps/api/Dockerfile` | `.github/workflows/platform.yml` |

Each pipeline is path-filtered:
- A Strata-only change runs and deploys only Strata, and an FM-only change only FM.
- A change to a shared web package (`web-platform`, `shared-ui`) or to a shared contract (`OPENAPI.yaml`, `contracts`, the lockfile) runs every pipeline that depends on it.
- An API-only change deploys only the platform. The apps keep working as long as the API contract is unchanged.

`ci.yml` runs workspace lint, generated-file checks, type checks, unit tests, builds, Gitleaks and Compose validation on every PR. Container builds and deployment jobs stay in the path-filtered pipelines above.

Deploy jobs build and push each image to GHCR and are switched off until the deploy target is decided (D-16,
repository variable `DEPLOY_ENABLED`). Locally, `infra/docker-compose.apps.yml` runs both images on their own
domains (`http://strata.localhost:8081`, `http://fm.localhost:8082`).

## Scaling

The two web apps are static and stateless and scale or move independently (for example to a CDN). The API and
worker scale horizontally behind a load balancer (DEPLOYMENT.md). A product could later get its own API
deployment from the same image, routed by path prefix (`/api/v1/strata` and `/api/v1/fm`), without changing the apps.
