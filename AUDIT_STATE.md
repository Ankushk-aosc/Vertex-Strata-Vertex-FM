# Audit State

Last updated: 2026-11-26
Current phase: MODULE WORK (02 · Identity, Tenancy & Access completed on audit/identity-tenancy-access)
Branch audited: `audit/identity-tenancy-access` (from `main` at `11d0277`)
Current phase: MODULE WORK (10 · Security & Compliance VX-012 + ci.yml on audit/security-hardening)
Branch audited: `audit/security-hardening` (from `main` at `11d0277`)
Plane project: `Vertex Strata - Vertex FM` (`f6b4afcf-8b40-45d9-9dc6-48eca14406c9`, workspace `vertex-strata---vertex-fm`)

> **Verification & Limitations:**
> - **Live Plane API:** **VERIFIED (read-only GET)** against `https://api.plane.so/api/v1/workspaces/vertex-strata---vertex-fm/projects/f6b4afcf-8b40-45d9-9dc6-48eca14406c9/`. Found **15 modules** and **117 issues** (24 Epics + 93 work/decision/gap items).
> - **Unit tests (`pnpm test`):** **PASSED (190/190 across 26 files)** — `domain-kit` (19), `apps/mocks` (11), `shared-ui` (11), `web-platform` (24), `apps/api` (110), `vertex-strata` (6), `vertex-fm` (9).
> - **Typecheck (`pnpm typecheck`):** **PASSED (11/11 workspace projects)**.
> - **Lint (`pnpm lint`):** **PASSED (0 errors)**.
> - **Generated checks (`pnpm generated:check`):** **PASSED**.
> - **DB/HTTP integration tests (`pnpm test:db`) & live runtime:** **UNVERIFIED LOCALLY.** `docker compose ps` returned empty (Postgres, Redis, SeaweedFS, Keycloak, Mailpit, ClamAV are not running in this environment). DB/runtime columns below reflect static code inspection + test files present on disk.

---

## Module Order (dependency order, proposed)

1. **12 · DevOps & Deployment (bootstrap slice `VX-001`, `VX-072`)** — Monorepo, Docker Compose, CI gates, and independent domain deployment (`VX-072`) must exist first so all subsequent services build and run.
2. **01 · Foundation & Platform** — Postgres baseline schema (`0001_baseline.sql` with RLS + ledger triggers), API core (tenant context, Problem Details, idempotency, cursor pagination), transactional outbox, audit hash chain, and Clock scheduler. Every domain service depends on `TenantTransaction`, `ChangeRecorder`, and `CoreModule`.
3. **02 · Identity, Tenancy & Access** — Keycloak OIDC, JWT guard, server-side role resolution (`IdentityService`), `@Permission` guard, and route coverage. Required before any authenticated API or RBAC check.
4. **10 · Security & Compliance (RBAC scope & isolation `VX-007`)** — Scope predicates (`scopeOf`, `scopeWhere`) and generated cross-tenant `TEN-01`/`TEN-02` isolation tests must be in place alongside M02 before domain endpoints proliferate.
5. **07 · Integrations (Mocks `VX-062`)** — Mock bank, payments, collections, resident-app, SMS, and LLM providers are required by M03 (payments/bank rec/arrears), M04 (resident-app), M05 (notifications), and M06 (AI fallback).
6. **05 · Workflow, Documents & Notifications** — Shared documents (`VX-008`, needed by M04 supplier compliance & M03 owner portal), notifications (`VX-009`, needed by M03 levies/arrears & M04 SLA/PPM), approvals (`VX-010`, needed by M03 invoices & M04 NTE variations), and search (`VX-011`).
7. **03 · Strata** — Scheme register (`VX-021`) & ledger (`VX-022`) → budgets/levies (`VX-023`) & payments/bank rec (`VX-024`) → arrears (`VX-025`) & supplier invoices (`VX-026`). Depends on M01, M02, M05, M07.
8. **04 · FM** — Properties/locations/assets (`VX-041`) & shared suppliers/compliance (`VX-042`, depends on `VX-008`) → service requests/work orders/SLA (`VX-043`) → PPM (`VX-044`), client variations (`VX-045`), and 10-year lifecycle (`VX-047`). Can run in parallel with M03 after M05.
9. **08 · Reporting & Analytics** — Aged Debtors & Strata KPIs (`VX-070`, depends on `VX-022`, `VX-025`) and FM Ops Centre & Analytics (`VX-046`, depends on `VX-043`, `VX-044`).
10. **06 · AI & Intelligence** — AI gateway & read tools (`VX-066`, depends on M03/M04 data & `D-15`) → Document RAG (`VX-068`, depends on `VX-008`, `VX-066`).
11. **09 · Frontend & UX** — App shell (`VX-060`) and UI kit (`VX-061`) early; Strata staff screens (`VX-063`), FM staff/field PWA (`VX-064`), Owner Portal PWA (`VX-065`), and AI panel (`VX-069`) follow their respective backend APIs.
12. **10 · Security & Compliance (Hardening `VX-012`, `VX-091`)** — CSP/HSTS/rate limits, SAST/dependency scans, invariants job, and full security validation run once all endpoints and UIs exist.
13. **11 · Testing, Validation & Demo** — Playwright E2E (`VX-067`), Day 5 validation (`VX-090`–`VX-099`), plus **12 · DevOps Demo Env (`VX-071`, blocked on `D-16`)**.

---

## Module Status (Live Plane: 15 Modules, 117 Issues = 24 Epics + 93 Work/Decision/Gap Items)

> **Status taxonomy:** Every work/decision/gap item is classified as exactly one of: `COMPLETE`, `PARTIAL`, `IN PROGRESS`, `BLOCKED`, `NOT STARTED`, `BROKEN`, `UNKNOWN`.
> Table below counts the **93 non-epic items** (plus lists the Epic count per module for reconciliation with the 117 total Plane issues).

| # | Live Plane Module | Epics | Items | Complete | Partial | In Progress | Blocked | Not Started | Broken | Unknown | Last session |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| M01 | `01 · Foundation & Platform` | 1 | 4 | 3 | 0 | 0 | 0 | 1 | 0 | 0 | 2026-11-26 |
| M02 | `02 · Identity, Tenancy & Access` | 1 | 4 | 3 | 1 | 0 | 0 | 0 | 0 | 0 | 2026-11-26 |
| M03 | `03 · Strata` | 7 | 19 | 5 | 2 | 0 | 0 | 12 | 0 | 0 | 2026-11-26 |
| M04 | `04 · FM` | 5 | 12 | 3 | 3 | 1 | 0 | 5 | 0 | 0 | 2026-11-26 |
| M05 | `05 · Workflow, Documents & Notifications` | 1 | 6 | 3 | 1 | 0 | 0 | 2 | 0 | 0 | 2026-11-26 |
| M06 | `06 · AI & Intelligence` | 1 | 7 | 0 | 1 | 0 | 1 | 5 | 0 | 0 | 2026-11-26 |
| M07 | `07 · Integrations` | 1 | 5 | 1 | 0 | 0 | 0 | 4 | 0 | 0 | 2026-11-26 |
| M08 | `08 · Reporting & Analytics` | 1 | 5 | 0 | 2 | 0 | 0 | 3 | 0 | 0 | 2026-11-26 |
| M09 | `09 · Frontend & UX` | 1 | 8 | 1 | 3 | 0 | 0 | 4 | 0 | 0 | 2026-11-26 |
| M10 | `10 · Security & Compliance` | 1 | 3 | 1 | 0 | 0 | 0 | 2 | 0 | 0 | 2026-11-26 |
| M10 | `10 · Security & Compliance` | 1 | 3 | 1 | 1 | 0 | 0 | 1 | 0 | 0 | 2026-11-26 |
| M11 | `11 · Testing, Validation & Demo` | 2 | 11 | 0 | 0 | 0 | 0 | 11 | 0 | 0 | 2026-11-26 |
| M12 | `12 · DevOps & Deployment` | 1 | 5 | 0 | 0 | 0 | 2 | 3 | 0 | 0 | 2026-11-26 |
| — | Unmoduled (`VX-072`, `D-13`, `D-14`, `FX-21`, `EP-24`) | 1 | 4 | 1 | 0 | 0 | 0 | 3 | 0 | 0 | 2026-11-26 |
| S1 | `Core Workflow (System)` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2026-11-26 |
| S2 | `Onboarding Flow (Feature)` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2026-11-26 |
| S3 | `Workspace Setup (Area)` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2026-11-26 |
| **Total** | **15 Modules** | **24** | **93** | **21** | **13** | **1** | **3** | **55** | **0** | **0** | |
| **Total** | **15 Modules** | **24** | **93** | **21** | **14** | **1** | **3** | **54** | **0** | **0** | |

---

## Feature Matrix

### 01 · Foundation & Platform (`#8` EPIC Done)
| Plane # / ID | Title | Plane State | Priority | Deps | ACs (summary) | DB | Backend | API | OpenAPI | Frontend | Auth/RBAC | Tenant | Tests | Runtime | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `#33` VX-002 | Apply reference schema baseline with RLS, ledger triggers and grants | Done | urgent | VX-001 | RLS denies without `app.tenant_id` (TEN-05/12); unbalanced journal fails `UNBALANCED_ENTRY` (FIN-03); closed period fails `PERIOD_CLOSED` (FIN-09); immutable audit/ledger (SEC-12) | `0001_baseline.sql`–`0008` | `DatabaseModule`, `TenantTransaction` | N/A | N/A | N/A | `app_user` NOBYPASSRLS | Forced RLS | `baseline.test.ts` | Unverified (Docker down) | COMPLETE |
| `#34` VX-003 | Implement API core: tenant context, Problem errors, cursor pagination, idempotency, request logging | Done | urgent | VX-001 | Idempotency-Key replay & 409 reuse; 400 `INVALID_CURSOR`; `application/problem+json`; redacted logs (SEC-14) | `platform.idempotency_keys` | `apps/api/src/core/*` | `/api/v1`, `/health`, `/healthz`, `/readyz` | Yes | N/A | N/A | `TenantTransaction` | `core.test.ts` (9), `http.test.ts` (10), `api-core.test.ts` | Unverified (Docker down) | COMPLETE |
| `#37` VX-006 | Implement audit writer (hash chain), transactional outbox, BullMQ relay and Clock-based scheduler | Done | urgent | VX-002 | Same-tx audit + outbox; idempotent BullMQ relay (FAILREC-04); deterministic `Clock`; hash chain verifies | `0003`, `audit_events`, `outbox_events` | `apps/api/src/events/*`, `worker.ts` | N/A | N/A | N/A | `actorType` | Tenant-scoped | `scheduler.test.ts` (5), `events.test.ts` | Unverified (Docker down) | COMPLETE |
| `#122` GAP-03 | OpenAPI drift: implemented routes missing from or contradicting OPENAPI.yaml | Backlog | high | — | Align `OPENAPI.yaml` with implemented routes | N/A | ~100+ routes | ~100+ routes | 51 paths only | `@vertex/contracts` | N/A | N/A | `generated:check` | Drift exists | NOT STARTED |

### 02 · Identity, Tenancy & Access (`#9` EPIC In Progress)
| Plane # / ID | Title | Plane State | Priority | Deps | ACs (summary) | DB | Backend | API | OpenAPI | Frontend | Auth/RBAC | Tenant | Tests | Runtime | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `#35` VX-004 | Implement authentication: Keycloak realm, JWT guard, server-side role resolution, /me | Done | urgent | VX-001 | No token→401; invalid `tid`→401; `alg:none`→401 (SEC-06); revoked role ≤60s (RBAC-N14); SSO realm login + SSO password lockout (FT-SH-03) | `platform.tenants`, `users`, `memberships`, `0006`, `0009` | `AuthGuard`, `JwtVerifier`, `IdentityService`, `keycloak-admin.ts` | `GET /me`, `POST /me/tenant-switch`, `POST /me/logout` | Yes | `web-platform/src/auth.ts` | Server-side DB role lookup + SSO lockout | `tid` membership | `jwt-verifier.test.ts` (5), `auth.test.ts` (14), `identity-tenancy.test.ts` (5) | Verified in DB tests & built API | COMPLETE |
| `#36` VX-005 | Implement RBAC permission catalog, @Permission guard and route-coverage test | Done | urgent | VX-004 | Every route has `@Permission` or `@Public` (API-PERM-01); `strata_manager`→403 (RBAC-N08); `auditor`→403 (RBAC-N09) | `platform.role_assignments` | `rbac.ts`, `catalog.generated.ts`, `route-coverage.ts` | Global guard | N/A | `menu.ts` | `@Permission`, `ProductGuard` | Yes | `rbac.test.ts` (13 unit, 5 DB) | Verified in unit & DB tests | COMPLETE |
| `#120` GAP-01 | Tenant lifecycle and tenant administration API | Done | medium | — | Lifecycle transitions; config; step-up MFA on SSO; audited `platform_admin` path; export | `platform.tenants` | `tenants.service.ts` | `TenantsController` (6 routes) | Yes | None (M09) | `@Permission('platform.tenant.manage')` | Cross-tenant `platform_admin` + `RBAC-N08` | `identity-tenancy.test.ts` | Verified in DB tests & built API | COMPLETE |
| `#121` GAP-02 | Identity flows: invites, API clients, session/logout, step-up MFA, SSO password lockout | In Progress | medium | — | Magic-link invites, `api_clients` CRUD/revoke, logout + `sessions_audit`, home-realm, step-up MFA | `0009` (`user_invites`, `sessions_audit`), `api_clients` | `identity-flows.service.ts`, `keycloak-admin.ts` | `IdentityFlowsController` (8 routes), `POST /me/logout` | Yes | None (M09) | `@Permission` / `@Public` token-scoped | `isolation.test.ts` (5/5), `identity-tenancy.test.ts` (5/5) | `identity-tenancy.test.ts` | Step-up MFA on period close/bank details & automated SEC-05 Playwright pending | PARTIAL |

### 03 · Strata (`#10` Done; `#11`,`#12`,`#16` In Progress; `#13`,`#14`,`#15` Backlog)
| Plane # / ID | Title | Plane State | Priority | Deps | ACs (summary) | DB | Backend | API | OpenAPI | Frontend | Auth/RBAC | Tenant | Tests | Runtime | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `#38` VX-020 | Build Strata money & calculation library with property tests | Done | urgent | VX-001 | Apportionment exact sum (FIN-01); allocation credit (FIN-02); bucket totals (FIN-06) | N/A | `domain-kit`, `strata/domain/*` | N/A | N/A | N/A | N/A | N/A | `strata-domain.test.ts` (18 pass), `domain-kit` (19 pass) | Verified in unit tests | COMPLETE |
| `#43` VX-021 | Implement Strata scheme register and provisioning | Done | urgent | VX-003, VX-005, VX-006 | Auto-create 2 funds, CoA, trust acct, portal; 409 dup reg/lot; ownership transfer; seed T1 & T2 | `strata.schemes`, `buildings`, `lots`, `ownerships` | `register.service.ts`, `strata.seed.ts` | `RegisterController` (17 routes) | Partial | Placeholder `/app/strata/schemes` | `@Permission` | `isolation.test.ts` | `strata-register.test.ts` | Unverified (Docker down) | COMPLETE |
| `#44` VX-022 | Implement trust ledger posting service, period close and trial balance | Done | urgent | VX-002, VX-021 | TB sums to 0 (FIN-04); reversal exact (FIN-08); lot ledger running balance | `strata.journal_entries`, `ledger_lines`, `fiscal_periods` | `ledger.service.ts` | `LedgerController` (7 routes) | Partial | Placeholder `/app/strata/ledger` | `@Permission` | `isolation.test.ts` | `strata-ledger.test.ts` | Unverified (Docker down) | COMPLETE |
| `#52` VX-023 | Implement budgets, levy schedule generation and automatic levy runs with notices and pay links | In Progress | urgent | VX-020, VX-022, VX-062, VX-009 | Approved budget only; Clock due-30d idempotent notice (PDF + email + pay link); 1000-lot <30s (PERF-03) | `strata.budgets`, `levy_schedules`, `levy_runs`, `levy_notices`, `charges` | `finance.service.ts`, `pdf.ts` | `FinanceController` | Partial | Placeholder `/app/strata/levies` | `@Permission` | `isolation.test.ts` | `strata-finance.test.ts`, `dashboards-reports.test.ts`, `pdf.test.ts` | PERF-03 on PR #16 (unmerged) | PARTIAL |
| `#52` VX-023 | Implement budgets, levy schedule generation and automatic levy runs with notices and pay links | In Progress | urgent | VX-020, VX-022, VX-062, VX-009 | Approved budget only; Clock due-30d idempotent notice (PDF + email + pay link); 1000-lot <30s (PERF-03) | `strata.budgets`, `levy_schedules`, `levy_runs`, `levy_notices`, `charges` | `finance.service.ts` (batched levy run), `ledger.service.ts`, `pdf.ts` | `FinanceController` | Partial | Placeholder `/app/strata/levies` | `@Permission` | `isolation.test.ts` | `strata-finance.test.ts` (9), `strata-ledger.test.ts` (8), `PERF-03` 1000-lot: 4,686 ms / 4,711 ms / 6,664 ms (<30s) | OpenAPI/frontend placeholder remaining | PARTIAL |
| `#53` VX-024 | Implement payments and bank statement import with auto-match and reconciliation lock | Done | urgent | VX-020, VX-022, VX-062 | Duplicate webhook idempotent; overpayment→credit; ≥18/20 auto-match; lock diff=0; pay-link lot scope | `strata.payments`, `bank_*`, `reconciliations` | `finance.service.ts`, `bank.service.ts` | `FinanceController`, `PayLinkController`, `WebhooksController` | Partial | Placeholder `/receipts`, `/banking`, `/pay/$token` | `@Permission` / `@Public` | `isolation.test.ts`, `SEC-18` | `strata-finance.test.ts`, `webhooks.test.ts` | CSV only (no camt.053) | COMPLETE |
| `#61` VX-025 | Implement arrears engine: levels L1–L3, notices, penalties, hold, debt referral | Done | urgent | VX-020, VX-023, VX-024, VX-009, VX-062 | L1/L2/L3 at 14/35/60d + notices; monthly penalty 10% p.a. half-up; hold/plan skip; L3 referral + webhook | `0007`, `strata.arrears_*`, `debt_referrals` | `arrears.service.ts` | `ArrearsController` (8 routes), `WebhooksController` | Missing (GAP-03) | Placeholder `/app/strata/arrears` | `@Permission` | Scheme-scoped | `arrears-invoices.test.ts` (4), `strata-arrears.test.ts` (6) | Unverified (Docker down); broken plan auto-resume missing | COMPLETE |
| `#62` VX-026 | Implement supplier invoices with approval routing and payment batches | Done | high | VX-010, VX-022, VX-042, VX-062 | >$5k committee, >$1k manager, ≤$1k+WO auto; dup 409; 422 batch compliance; partial bank failure | `0008`, `strata.supplier_invoices`, `payment_batches` | `invoices.service.ts` | `InvoicesController` (5 routes) | Drift (GAP-03) | Placeholder `/app/strata/invoices` | `@Permission` | Scheme-scoped | `invoices.test.ts` (5), `strata-invoices.test.ts` | Remittance email not sent; no live mock-bank run | PARTIAL |
| `#81`–`#86` D-01..D-06 | Decisions: apportionment, penalty, allocation, arrears, meetings, statutory trust rules | Todo / Backlog | high / medium | none | SME/PO decisions recorded | N/A | Proposed defaults | N/A | N/A | N/A | N/A | N/A | N/A | Awaiting PO | NOT STARTED |
| `#97`–`#101`, `#116` FX-01..05, FX-20 | Post-Day-5 Strata: meetings, comms, wall, insurance, quotes/WOs, payment plans UI | Backlog | low | varies | Post-Day-5 | Schema in `0001` | None | None | None | Placeholders | N/A | N/A | None | Not started | NOT STARTED |

### 04 · FM (`#21` Done; `#17`,`#18`,`#19` In Progress; `#20` Backlog)
| Plane # / ID | Title | Plane State | Priority | Deps | ACs (summary) | DB | Backend | API | OpenAPI | Frontend | Auth/RBAC | Tenant | Tests | Runtime | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `#39` VX-040 | Build FM calculation library | Done | urgent | VX-001 | P3 Fri 16:30→Mon 16:30; Australia/Sydney DST; monthly RRULE 52w; WO state table | N/A | `domain-kit`, `fm/domain/*` | N/A | N/A | N/A | N/A | N/A | `fm-domain.test.ts` (11 pass) | Verified in unit tests | COMPLETE |
| `#45` VX-041 | Implement FM properties, location tree, asset types and asset register | Done | urgent | VX-003, VX-005, VX-006 | `LOCATION_PROPERTY_MISMATCH`; `underWarranty`; cursor filters; T1 demo seed | `fm.regions`, `clients`, `properties`, `locations`, `assets` | `fm-register.service.ts`, `fm.seed.ts` | `FmRegisterController` (15 routes) | Partial | Placeholders `/assets`, `/properties` | `@Permission` | `isolation.test.ts` | `fm-register.test.ts` | Unverified (Docker down) | COMPLETE |
| `#46` VX-042 | Implement shared suppliers, compliance records, status computation and assignment gate | Done | urgent | VX-003, VX-005, VX-008 | Expired insurance→422 `SUPPLIER_NON_COMPLIANT`; `child_safe` WWC gate; encrypted bank acct `last4` | `common.suppliers`, `compliance_records` | `suppliers.service.ts`, `compliance.ts`, `field-crypto.ts` | `SuppliersController` (10 routes) | Partial | None | `@Permission` | `isolation.test.ts` | `compliance.test.ts` (4), `field-crypto.test.ts` (3), `suppliers.test.ts` | Unverified (Docker down) | COMPLETE |
| `#54` VX-043 | Implement service requests, triage and FM work order lifecycle | Done | urgent | VX-040, VX-041, VX-042, VX-009, VX-062 | Resident inbound idempotent; SLA + warranty; 409/422; 80%/100% SLA; outbound webhook | `common.service_requests`, `fm.work_orders`, `work_order_events` | `work-orders.service.ts`, `sla-monitor.job.ts`, `resident-webhook.consumer.ts` | `WorkOrdersController` (19), `ResidentAppsController` (1) | Partial | `apps/vertex-fm/src/work-orders.tsx` | `@Permission` + `@ClientCredentials` | `isolation.test.ts`, `RBAC-N04` | `work-orders.test.ts`, `resident-inbound.test.ts`, `resident-webhook.test.ts` | Unverified (Docker down) | IN PROGRESS |
| `#55` VX-044 | Implement PPM maintenance plans, occurrence generation and 52-week planner API | In Progress | high | VX-040, VX-041, VX-043 | Monthly plan lead 7 creates 1 WO at due-7; 52-week planner hour totals; assignee notice | `fm.maintenance_plans`, `maintenance_schedules` | `ppm.service.ts` (bug: `today` as RRULE start) | `PpmController` (4 routes) | Missing | Placeholder `/planner`, `/maintenance-plans` | `@Permission` | Missing from `isolation.test.ts` `SEGMENT` | `fm-ppm-lifecycle.test.ts` (2), `model-sections-1-6.test.ts` | Scheduling bug + no weekly buckets + no assignee notice | PARTIAL |
| `#55` VX-044 | Implement PPM maintenance plans, occurrence generation and 52-week planner API | In Progress | high | VX-040, VX-041, VX-043 | Monthly plan lead 7 creates 1 WO at due-7; 52-week planner hour totals; assignee notice | `0010_ppm_start_date.sql`, `fm.maintenance_plans`, `maintenance_schedules` | `ppm.service.ts` (`startDate` anchor, 52-week `weeks` buckets, `fm.workorder.assigned` outbox) | `PpmController` (5 routes incl. `GET :id`) | Missing | Placeholder `/planner`, `/maintenance-plans` | `@Permission` | `isolation.test.ts` (`maintenance-plans`) | `fm-ppm-lifecycle.test.ts` (2), `fm-ppm.test.ts` (2), `model-sections-1-6.test.ts` (6), `isolation.test.ts` (5) | OpenAPI/frontend placeholder remaining | PARTIAL |
| `#64` VX-045 | Implement client variation approvals (NTE) and FM customer portal request tracking | In Progress | high | VX-010, VX-043 | Cost > NTE blocks WO until client approves; `fm_client` scoped | `common.approval_requests` (`0005`) | `work-orders.service.ts`, `approvals.service.ts` | `POST /fm/work-orders/:id/approval-requests` | Missing | Placeholder `/fm-portal` | `@Permission` | `isolation.test.ts` | `approvals.test.ts` | Variations built; customer portal missing | PARTIAL |
| `#66` VX-047 | Implement 10-year asset lifecycle plan generation and CAPEX export | In Progress | high | VX-040, VX-041 | Plan lines match formula; CAPEX matrix total = sum | `fm.asset_plans`, `asset_plan_lines` | `lifecycle.service.ts` | `LifecycleController` (5 routes) | Missing | Placeholder `/asset-plans` | `@Permission` | `isolation.test.ts` | `fm-ppm-lifecycle.test.ts`, `model-sections-1-6.test.ts` | No CAPEX equality test; no matrix/PDF export | PARTIAL |
| `#90`–`#92` D-10..D-12 | Decisions: SLA priority matrix, asset lifecycle benchmark, supplier compliance types | Todo / Backlog | high / medium | none | FM SME confirms defaults | N/A | Proposed defaults | N/A | N/A | N/A | N/A | N/A | N/A | Awaiting PO | NOT STARTED |
| `#103`, `#104` FX-07, FX-08 | Post-Day-5 FM: inspections & compliance schedules; CRM contact history & dispatch board | Backlog | low | VX-044, VX-043 | `FT-FM-16`, `FT-FM-12`, `FT-FM-19` | Schema in `0001` | None | None | None | Placeholder `/dispatch` | N/A | N/A | None | Not started | NOT STARTED |

### 05 · Workflow, Documents & Notifications (`#22` EPIC In Progress)
| Plane # / ID | Title | Plane State | Priority | Deps | ACs (summary) | DB | Backend | API | OpenAPI | Frontend | Auth/RBAC | Tenant | Tests | Runtime | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `#42` VX-008 | Implement document service: presigned upload, AV scan, type validation, visibility/ACL, signed download | Done | high | VX-003, VX-005 | EICAR blocked (SEC-10); mime-spoof rejected (SEC-11); ACL (DOC-01/02); pending 409 (DOC-05) | `platform.documents`, `document_links` | `documents.service.ts`, `clamav.ts`, `object-storage.ts`, `file-type.ts` | `DocumentsController` (5 routes) | Yes | None (GAP-04) | `@Permission` + ACL | `isolation.test.ts` | `file-type.test.ts` (4), `documents.test.ts` | Unverified (Docker down) | COMPLETE |
| `#49` VX-009 | Implement notification dispatcher with templates, contact preferences and minimal task API | Done | high | VX-006, VX-062 | SMS preference + email fallback; statutory bypasses opt-out; unread SSE ≤2s | `platform.notifications`, `tasks` | `notifications.service.ts`, `channels.ts`, `notifications.consumer.ts` | `NotificationsController` (5), `TasksController` (3) | Partial | Bell placeholder in `shell.tsx` | `@Permission` | `isolation.test.ts` | `channels.test.ts` (3), `notifications.test.ts` | Unverified (Docker down) | COMPLETE |
| `#50` VX-010 | Implement shared approvals engine | Done | urgent | VX-005, VX-006 | Decided→409; limit exceeded→403; committee scheme-scoped | `common.approval_requests` (`0005`) | `approvals.service.ts` | `ApprovalsController` (3 routes) | Missing | None (GAP-04) | `@Permission` | `isolation.test.ts` | `approvals.test.ts` | Unverified (Docker down) | COMPLETE |
| `#58` VX-011 | Implement global search index and /search endpoint (scope-filtered) | In Progress | medium | VX-006, VX-007 | Other tenant 0 hits; in-scope entities only | `platform.search_index` | `search.service.ts` | `SearchController` (2 routes) | Missing | None | `@Permission` | `scope_keys` | `search.test.ts` (3), `model-sections-1-6.test.ts` | `indexEntity` never called by domain events/services | PARTIAL |
| `#102`, `#117` FX-06, FX-22 | Post-Day-5: Data import wizard; Tasks, notes and timeline UI | Backlog | low | none, VX-009 | `FT-SH-10`, `FT-SH-09` | None | None | None | None | None | N/A | N/A | None | Not started | NOT STARTED |

### 06 · AI & Intelligence (`#23` EPIC In Progress)
| Plane # / ID | Title | Plane State | Priority | Deps | ACs (summary) | DB | Backend | API | OpenAPI | Frontend | Auth/RBAC | Tenant | Tests | Runtime | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `#51` VX-066 | Implement AI gateway with Strata & FM read tools, action proposals and audit | In Progress | high | VX-005, VX-021, VX-041, D-15 | Level-2 lots + citations; scheme scope; Confirm-only write + `on_behalf_of` audit; outage fallback | `ai.conversations`, `messages`, `tool_calls`, `action_proposals`, `usage` | `ai.gateway.ts` | `AiController` (9 routes) | Missing | None (`VX-069`) | `@Permission` | `isolation.test.ts` | `ai.test.ts`, `model-sections-1-6.test.ts` | No tool-use loop; no citations; scheme scope missing in `strata_scheme_summary`; 24h expiry vs 15m; real LLM blocked by D-15 | PARTIAL |
| `#59` VX-068 | Implement document RAG | Backlog | high | VX-008, VX-066, D-15 | By-laws citation; visibility ACL; injection guard; delete ≤10m | `ai.document_chunks` in `0001` | None | None | None | None | N/A | N/A | None | Not started | NOT STARTED |
| `#75` VX-094 | Day 5: AI evaluation subset run and AI demo rehearsal | Backlog | high | VX-066, VX-068, VX-069 | Authz leak=0, injection=0 | N/A | None | N/A | N/A | N/A | N/A | N/A | None | Not started | NOT STARTED |
| `#95` D-15 | Decision Required: Approve LLM & embedding providers, data terms, and API keys | Todo | urgent | none | Keys in dev/demo secret stores | N/A | N/A | N/A | N/A | N/A | N/A | N/A | N/A | External blocker (no API key) | BLOCKED |
| `#107`,`#108`,`#114` FX-11, FX-12, FX-18 | Post-Day-5 AI: email reply drafts, invoice field extraction, full AI eval & owner AI | Backlog | low | VX-066, VX-026, VX-094 | `AIT-14..17` | None | None | None | None | None | N/A | N/A | None | Not started | NOT STARTED |

### 07 · Integrations (`#24` EPIC In Progress)
| Plane # / ID | Title | Plane State | Priority | Deps | ACs (summary) | DB | Backend | API | OpenAPI | Frontend | Auth/RBAC | Tenant | Tests | Runtime | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `#48` VX-062 | Build mock providers: payments, bank, collections, resident app, SMS, LLM; wire Mailpit | In Progress | urgent | VX-001 | Signed webhooks; mock-bank 20/3/2 lines; mock-resident-app round trip | N/A | `apps/mocks/src/*` | `:4010` endpoints | N/A | N/A | HMAC signing | N/A | `apps/mocks/src/server.test.ts` (11 pass) | Not in `compose.yaml` | COMPLETE |
| `#87`–`#89` D-07..D-09 | Decisions: Bank formats, payment rails, partner integration protocols | Backlog | medium | none | Bank/payment/partner docs & scope | N/A | None | N/A | N/A | N/A | N/A | N/A | N/A | Awaiting PO | NOT STARTED |
| `#109` FX-13 | Public API clients and webhook subscription management | Backlog | low | VX-043 | `WH-*` | `platform.api_clients` | `ApiClientService` (partial) | None | None | None | N/A | N/A | None | Not started | NOT STARTED |

### 08 · Reporting & Analytics (`#25` EPIC In Progress)
| Plane # / ID | Title | Plane State | Priority | Deps | ACs (summary) | DB | Backend | API | OpenAPI | Frontend | Auth/RBAC | Tenant | Tests | Runtime | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `#63` VX-070 | Implement Aged Debtors report (JSON/PDF) and Strata dashboard KPIs | In Progress | urgent | VX-022, VX-025 | Totals = ledger (FIN-10); PDF columns/groups/footer (FT-ST-31); KPIs = reference SQL (FT-ST-33) | Queries `strata.*` | `strata-reports.service.ts` | `StrataReportsController` (2 routes) | Missing | `apps/vertex-strata/src/dashboard.tsx` | `@Permission` | Scheme-scoped | `dashboards-reports.test.ts`, `strata-reports.test.ts` (6 on current branch), `vertex-strata/product.test.tsx` | Equality tests on unmerged branch `test/vx-070-equality` (PR #20) | PARTIAL |
| `#65` VX-046 | Implement Ops Centre aggregates and basic FM analytics | In Progress | high | VX-043, VX-044 | Ops Centre counts = SQL (FT-FM-17); Cost totals = WO sum (FT-FM-18) | Queries `fm.*` | `fm-analytics.service.ts` | `FmAnalyticsController` (2 routes) | Missing | `apps/vertex-fm/src/ops-analytics.tsx` | `@Permission` | Tenant RLS | `dashboards-reports.test.ts`, `vertex-fm/product.test.tsx` | SQL-equality tests missing | PARTIAL |
| `#105`, `#106` FX-09, FX-10 | Post-Day-5 Reports: scheduled distribution & full Strata/FM reports | Backlog | low | VX-070, VX-046 | `FT-ST-32` | None | None | None | None | None | N/A | N/A | None | Not started | NOT STARTED |
| `#124` GAP-05 | Strata KPIs in KPI_CATALOG with no VX item (KPI-ST-04, 06, 07, 08) | Backlog | low | — | Documented KPIs with no engineering item | N/A | None | None | None | None | N/A | N/A | None | Not started | NOT STARTED |

### 09 · Frontend & UX (`#26` EPIC In Progress)
| Plane # / ID | Title | Plane State | Priority | Deps | ACs (summary) | DB | Backend | API | OpenAPI | Frontend | Auth/RBAC | Tenant | Tests | Runtime | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `#40` VX-060 | Implement web app shell with OIDC login, role-aware navigation and generated API client | Done | urgent | VX-001, VX-004 | Role/product menu; expired session→login→deep link; OpenAPI client | N/A | N/A | `/me` | Yes | `packages/web-platform/src/*` | `menu.ts`, `ProductApp.tsx` | Tenant switcher | `platform.test.tsx` (24 pass) | Verified in unit tests | COMPLETE |
| `#47` VX-061 | Build UI kit: DataTable, FilterBar, forms, money components, status badges, UX states | In Progress | urgent | VX-060 | 120-row cursor DataTable; 422 field errors; axe 0 serious issues | N/A | N/A | N/A | N/A | `packages/shared-ui/src/*` | N/A | N/A | `ui.test.tsx` (11 pass, incl. axe) | No Storybook | PARTIAL |
| `#56` VX-063 | Build Strata staff screens for the demo path | In Progress | urgent | VX-061, VX-021, VX-022 | UF-02 budget→levy→approve; UF-05 bank rec→lock; loading/empty/error/perm states | N/A | Backend exists | Backend exists | Partial | Only Dashboard & Reports built; 10 menu items are `placeholderArea` (PR #16 unmerged; PR #1 mock-only) | `menu.ts` | Shell | `vertex-strata/product.test.tsx` (6 pass) | Partial | PARTIAL |
| `#56` VX-063 | Build Strata staff screens for the demo path | In Progress | urgent | VX-061, VX-021, VX-022 | UF-02 budget→levy→approve; UF-05 bank rec→lock; loading/empty/error/perm states | N/A | Backend exists | Backend exists | Updated (`OPENAPI.yaml`) | Dashboard, Reports, Schemes, Scheme detail (Lots & Owners), Owners, Levies, Arrears, Approvals wired to live API; Receipts, Banking, Invoices, Works, Meetings, Comms, Ledger remain `placeholderArea` | `menu.ts`, `PermissionGate` | Shell | `product.test.tsx` (6), `staff-screens.test.tsx` (5 incl. axe) | Verified in component/axe tests & Vite build | PARTIAL |
| `#57` VX-064 | Build FM staff screens and technician PWA for the demo path | In Progress | urgent | VX-061, VX-041, VX-043 | Offline sync; non-compliant UI; 375px no horiz scroll | N/A | Backend exists | Backend exists | Partial | Only Ops, Work Orders, Analytics built; 7 staff items + `/field` PWA are `placeholderArea` | `menu.ts` | Shell | `vertex-fm/product.test.tsx` (9 pass) | Partial | PARTIAL |
| `#67` VX-065 | Build owner portal PWA | In Progress | urgent | VX-061, VX-024, VX-026, VX-008 | Owner own lots / occupier 403; GL tiles; pay→ledger | N/A | Partial | Partial | Missing | `placeholderArea('/portal')` (PR #1 mock-only, unmerged) | N/A | N/A | None | Not started on main | NOT STARTED |
| `#68` VX-069 | Build AI assistant panel UI | Backlog | high | VX-060, VX-066 | Proposal Confirm-only; no remote images | N/A | `AiController` | `AiController` | Missing | None | N/A | N/A | None | Not started | NOT STARTED |
| `#115` FX-19 | Post-Day-5 UX: accessibility audit, responsive polish, global search UI, saved views | Backlog | low | VX-011 | None | N/A | None | None | None | None | N/A | N/A | None | Not started | NOT STARTED |
| `#123` GAP-04 | Shared staff screens with no UI item: notification centre, approvals inbox, documents, users & roles, audit log | Backlog | high | — | UI for shared platform services | N/A | Exists (`008`–`010`) | Exists | Partial | Bell placeholder only | N/A | N/A | None | Not started | NOT STARTED |

### 10 · Security & Compliance (`#27` EPIC Backlog)
| Plane # / ID | Title | Plane State | Priority | Deps | ACs (summary) | DB | Backend | API | OpenAPI | Frontend | Auth/RBAC | Tenant | Tests | Runtime | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `#41` VX-007 | Implement RBAC scope predicates and tenant-isolation / RBAC negative test suites | Done | urgent | VX-005, VX-002 | TEN-01 generated over all GET `/:id`; TEN-02 list; RBAC-N01/N04 | RLS | `scope.ts` | Global | N/A | N/A | `scopeOf`/`scopeWhere` | `isolation.test.ts` | `isolation.test.ts`, `product-isolation.test.ts`, `rbac.test.ts` | Unverified (Docker down); `fm/maintenance-plans` not in `SEGMENT` | COMPLETE |
| `#60` VX-012 | Apply security hardening: headers/CSP, rate limits, CI SAST & dependency scans, audit verifier and invariants job | Backlog | urgent | VX-003, VX-006, VX-022 | CSP/HSTS/XCTO; 429 Retry-After; SQLi/XSS/mass-assign; INV-01..05 | `audit_events` | None in `bootstrap.ts` | None | N/A | Nginx CSP only | N/A | N/A | None | Not started | NOT STARTED |
| `#60` VX-012 | Apply security hardening: headers/CSP, rate limits, CI SAST & dependency scans, audit verifier and invariants job | In Progress | urgent | VX-003, VX-006, VX-022 | CSP/HSTS/XCTO; 429 Retry-After; SQLi/XSS/mass-assign; INV-01..05 | `audit_events` | `rate-limit.ts`, `invariants.job.ts`, `audit.service.ts` | `bootstrap.ts` (`SEC-15`, `API-RL-01`) | N/A | Nginx CSP | N/A | N/A | `security-hardening.test.ts` (3), `invariants.test.ts` (2), `events.test.ts` (8) | `ci.yml` now runs typecheck/lint/test; SAST/OSV/Trivy CI scans pending | PARTIAL |
| `#72` VX-091 | Day 5: Security validation run | Backlog | urgent | VX-007, VX-012, VX-068 | 0 cross-tenant leaks; 0 AI authz leaks | N/A | None | N/A | N/A | N/A | N/A | N/A | None | Not started | NOT STARTED |

### 11 · Testing, Validation & Demo (`#28` In Progress; `#30` Backlog)
| Plane # / ID | Title | Plane State | Priority | Deps | ACs (summary) | DB | Backend | API | OpenAPI | Frontend | Auth/RBAC | Tenant | Tests | Runtime | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `#69` VX-067 | Build cross-module Playwright E2E suite for the Demo Lite path and seed reset | Backlog | urgent | VX-063, VX-064, VX-065 | Headless CI pass on fresh seed; axe 0 serious/critical | N/A | N/A | N/A | N/A | N/A | N/A | N/A | `e2e/` empty placeholder | Not started | NOT STARTED |
| `#73` VX-092 | Day 5: Strata financial integrity validation (FIN tests, invariants, report totals) | **Done** (MISMATCH) | urgent | VX-025, VX-026, VX-070 | All FIN/INV pass; report totals equal ledger | N/A | Partial | N/A | N/A | N/A | N/A | N/A | No Day 5 validation run; `INV-01..05` not built | Not started | NOT STARTED |
| `#71`, `#74`, `#76`–`#80` VX-090, VX-093, VX-095..099 | Day 5 validation, bug buffer, traceability, perf smoke, release gate | Backlog | urgent–medium | VX-067, VX-071, etc. | Full Demo Lite, FM, trace, k6, gate | N/A | None | N/A | N/A | N/A | N/A | N/A | None | Not started | NOT STARTED |
| `#110` FX-14 | Complete OpenAPI for all ~190 catalogued operations and oasdiff gate | **Done** (MISMATCH) | medium | none | Every catalog operation defined; `API-OAS-01` in CI | N/A | N/A | ~100+ routes | 51 paths only | N/A | N/A | N/A | No `oasdiff` gate | Incomplete (`GAP-03` open) | NOT STARTED |
| `#111` FX-15 | Full performance suite, ZAP DAST, backup/restore rehearsal | Backlog | low | VX-071 | None | N/A | N/A | N/A | N/A | N/A | N/A | N/A | None | Not started | NOT STARTED |

### 12 · DevOps & Deployment (`#29` EPIC In Progress)
| Plane # / ID | Title | Plane State | Priority | Deps | ACs (summary) | DB | Backend | API | OpenAPI | Frontend | Auth/RBAC | Tenant | Tests | Runtime | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `#32` VX-001 | Bootstrap monorepo, docker-compose stack and CI baseline | In Progress | urgent | none | `compose up + install + dev` healthy ≤3m; CI lint/typecheck/unit/gitleaks block merge | `compose.yaml` | `pnpm` workspace | Yes | Yes | Yes | N/A | N/A | `ci.yml` does NOT run tests | Blocked on GitHub Free branch protection (403) | BLOCKED |
| `#70` VX-071 | Deploy demo environment (compose on single VM) with seed reset and smoke check | Backlog | urgent | VX-001, VX-012 | TLS demo URL, smoke, <5m reset, rollback | `infra/docker-compose.apps.yml` | N/A | N/A | N/A | N/A | N/A | N/A | None | Blocked on D-16 | BLOCKED |
| `#96` D-16 | Decision Required: Demo hosting target (VM/cloud account) and DNS | Todo | high | none | Host provisioned & shared | N/A | N/A | N/A | N/A | N/A | N/A | N/A | N/A | Awaiting PO | NOT STARTED |
| `#112`, `#113` FX-16, FX-17 | Post-Day-5 DevOps: OTel→Grafana observability; Cloud ECS/Helm + SBOM | Backlog | low | VX-071 | None | N/A | None | N/A | N/A | N/A | N/A | N/A | None | Draft PRs #11, #13, #14 (AWS) | NOT STARTED |

### Unmoduled in Live Plane (`#31` EPIC Backlog)
| Plane # / ID | Title | Plane State | Priority | Deps | Notes | Status |
|---|---|---|---|---|---|---|
| `#119` VX-072 | Independent domain deployment: Vertex Strata and Vertex FM on their own domains over shared platform | Done | high | VX-001, VX-060 | Merged in PR #9; verified in `product.test.tsx` & `product-isolation.test.ts` | COMPLETE |
| `#93` D-13 | Decision Required: PO sign-off on unresolved conflicts (C-01, C-04, C-05, C-11) | Todo | high | none | Unmoduled | NOT STARTED |
| `#94` D-14 | Decision Required: Obtain authorized product access / staff UI screenshots | Backlog | medium | none | Unmoduled | NOT STARTED |
| `#118` FX-21 | Future backlog umbrella (BL-01..BL-20) | Backlog | low | none | Unmoduled | NOT STARTED |

---

## Mismatches & Gaps

1. **Live Plane says `Done` but code/validation is incomplete:**
   - **`#73` VX-092 (Day 5: Strata financial integrity validation):** Live Plane = `Done`, actual = `NOT STARTED` (no Day 5 validation run; `INV-01..05` invariants job not built).
   - **`#110` FX-14 (Complete OpenAPI for ~190 ops + oasdiff gate):** Live Plane = `Done`, actual = `NOT STARTED` (`OPENAPI.yaml` has only 51 paths; no `oasdiff` gate; `GAP-03` is open in Backlog).
   - **`#35` VX-004 (Authentication):** Live Plane = `Done`, actual = `PARTIAL` ("local password disabled for SSO domains" not built; `GAP-02` open).
   - **`#62` VX-026 (Supplier invoices):** Live Plane = `Done`, actual = `PARTIAL` (remittance email not sent; no live mock-bank run; OpenAPI path/body mismatch).
   - **`#54` VX-043 (FM Service Requests & Work Orders):** Live Plane = `Done`, actual = `IN PROGRESS` / `PARTIAL` (Docker/live runtime unverified locally; PR #17 merged after handoff).
2. **Code exists with no Plane item or OpenAPI spec:**
   - `apps/api/src/core/pdf.ts` (`renderTextPdf`) used instead of ADR-013 Playwright HTML→PDF.
   - `apps/api/src/strata/reports/strata-reports.controller.ts` & `apps/api/src/fm/analytics/fm-analytics.controller.ts` routes have no `OPENAPI.yaml` entries.
3. **Frontend Using Mock Data or Placeholders:**
   - On `main`: 10 of 12 Strata menu items, 7 of 10 FM menu items, `/portal`, `/pay/$token`, `/field`, and `/fm-portal` render `placeholderArea(...)` (explicit placeholders).
   - Unmerged PR #1 (`frontend`) contains 53 screens using **mock data only** with no API calls.
4. **Features Without Tests or Tenant-Isolation Checks:**
   - `VX-044` (`fm/maintenance-plans` routes) is missing from `isolation.test.ts` `SEGMENT`.
   - `VX-044` (`fm/maintenance-plans` routes) now covered in `isolation.test.ts` `SEGMENT` (`GET /fm/maintenance-plans/:id` + `fm-ppm.test.ts`).
   - `VX-011` (`search.service.ts`) `indexEntity` is never called by domain services.
   - `VX-012` (CSP/HSTS/rate limits/invariants) has zero implementation or tests.
   - `VX-067` (`e2e/` Playwright suite) is empty.
   - `VX-046` (FM Ops Centre & Analytics) has no SQL-equality test.
   - `VX-047` (10-year asset lifecycle) has no CAPEX matrix/PDF export or equality test.
5. **CI Gap:** `.github/workflows/ci.yml` runs `lint`, `generated:check`, `gitleaks`, and `compose config` — it does **not** run `pnpm typecheck` or `pnpm test`.

---

## Modules with 0 Items (Plane Sample Modules)

In live Plane, **`Core Workflow (System)`**, **`Onboarding Flow (Feature)`**, and **`Workspace Setup (Area)`** exist as Plane's default onboarding modules with **0 items** (their 7 tutorial items were cancelled/archived per `docs/16-plane/README.md` and `HANDOFF.md` §19). Based on `docs/` and the codebase, those three concepts map to:

1. **Core Workflow (`Core Workflow (System)`):** End-to-end operational workflows (`docs/01-product/WORKFLOW_CATALOG.md` WF-01..WF-27, `docs/05-architecture/STATE_MACHINES.md`), currently tracked in M01/M03/M04/M05: transactional outbox & audit (`apps/api/src/events/`), approvals (`apps/api/src/common/approvals/`), notifications (`apps/api/src/platform/notifications/`), Strata levy/payment/reconciliation/arrears/invoice flows (`apps/api/src/strata/`), and FM request/work-order/SLA/PPM flows (`apps/api/src/fm/`).
2. **Onboarding Flow (`Onboarding Flow (Feature)`):** Tenant onboarding, data import, and initial provisioning: `WF-01` (tenant onboarding & XLSX/CSV import, `FX-06`), `WF-03` (scheme setup & portal auto-provision, `VX-021`), `WF-15` (FM property/location/asset onboarding, `VX-041`), `GAP-01` (tenant lifecycle), and `GAP-02` (user invitations & MFA/SSO onboarding).
3. **Workspace Setup (`Workspace Setup (Area)`):** Monorepo, local dev stack, environment config, and multi-app shell: `VX-001` (monorepo, `compose.yaml`, `infra/`), `VX-072` (independent domain deployment), `packages/web-platform/` (runtime `config.js`, OIDC login, tenant switcher), and `seed/` + `apps/api/src/seed/` (synthetic Northshore/Riverbend tenants and 11 users).

---

## Blockers & Top Risks

1. **Live Plane vs Reality Drift (`#73` VX-092 & `#110` FX-14 marked `Done`):** Two unbuilt/incomplete items are marked `Done` in live Plane.
2. **No Docker/DB Runtime in Audit Environment:** `docker compose` is down, so `pnpm test:db` (169+ DB/RLS/HTTP tests) could not be executed locally.
3. **Zero Branch Protection (`VX-001` BLOCKED):** GitHub Free private repo returns 403 for branch protection/rulesets; red PRs can be merged.
4. **CI Gate Gap (`ci.yml`):** Repo-wide `ci.yml` does not run `typecheck` or `test`; unmerged PR #11 addresses this.
5. **Security Hardening Missing (`VX-012` NOT STARTED):** API `bootstrap.ts` has no CSP/HSTS/X-Content-Type-Options headers, no rate limiting (429), and no invariants job.
6. **OpenAPI Drift (`GAP-03`):** `OPENAPI.yaml` has 51 paths while the API serves ~100+ routes; `@vertex/contracts` is missing routes for approvals, arrears, PPM, lifecycle, AI, and reports.
7. **Frontend Coverage Gap (`VX-063`–`VX-065`, `VX-069`):** Most staff routes, Owner Portal PWA, Field Technician PWA, and AI panel are `placeholderArea` on `main`; PR #1 is mock-only and red.
8. **AI Gateway Incomplete & Blocked (`VX-066`, `VX-068`, `D-15`):** No LLM tool-use loop, no citations, `strata_scheme_summary` lacks scheme scope filtering, proposal expiry is 24h vs 15m, RAG is not started, and real Anthropic API key is blocked on `D-15`.
9. **PPM Scheduling Bug (`VX-044`):** `ppm.service.ts` passes `today` as the RRULE start date on every run, shifting monthly schedules daily; no weekly buckets or assignee notification.
9. **PPM Scheduling (`VX-044`):** Fixed on `audit/ppm-and-perf` (`0010_ppm_start_date.sql` anchor date, 52-week `weeks` buckets, `fm.workorder.assigned` notification event, `isolation.test.ts` coverage); UI `/planner` placeholder remains.
10. **No E2E Suite or Demo Hosting (`VX-067`, `VX-071`, `D-16`):** `e2e/` is empty, staff logins require TOTP (blocking headless Playwright without scripted TOTP), and demo hosting (`D-16`) is undecided.

---

## Next Action
- Review and merge PR for `audit/identity-tenancy-access` (`02 · Identity, Tenancy & Access`).
- Recommended next module: `01 · Foundation & Platform` (`GAP-03` OpenAPI drift) or `04 · FM` (`VX-043`–`VX-047`).
