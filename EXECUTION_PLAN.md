# EXECUTION PLAN (agent memory. Update after every step.)

Integration branch: integration/main-candidate (created from main @ 11d0277; pushed; CI runs via draft PR #25, DO NOT MERGE)
Rule: each step = own branch off the integration branch, PR into it, never into main.
Status values: TODO / IN PROGRESS / DONE / BLOCKED / FAILED (with reason)

## Verified state (as of 2026-11-26, to be re-verified in Phase 1)
- Live Plane: 15 modules, 117 issues. #73 (VX-092) and #110 (FX-14) were wrongly Done, already corrected.
- main @ 11d0277: fresh-DB migrate (0001-0008), typecheck, lint, generated:check, test, test:db (24/24 files) all green.
- Open PRs:
  - #21 identity (migration 0009)
  - #22 security hardening (headers, rate limit, invariants job, CI test gate)
  - #23 PPM fix + PERF-03 (migration 0010; PERF-03 now ~4.7s, was 31.9s)
  - #24 Strata staff screens (dashboard, reports, schemes, lots/owners, levies, arrears, approvals)
  - #20 VX-070 equality tests; #16 Day 2-3 completion
  - #1 mock-only frontend (DO NOT MERGE); #2 stale/red; #11/#13/#14 AWS/CI drafts
- Known risks: migration number collision (#21 vs #23), objectstore port 9000, staff TOTP blocks Playwright.

| Step | Name | Scope + Plane IDs | Done when | Status | Branch/PR | Evidence | Notes |
|---|---|---|---|---|---|---|---|
| S0 | Integrate PRs | #21, #22, #23, #24, then review #20 and #16 | Fresh DB: migrations 0001-0010 apply with no collision; typecheck, lint, generated:check, test, test:db incl. invariants all pass; PERF-03 re-run | DONE | integration/main-candidate @ f53f895 (pushed); CI via draft PR #25 (DO NOT MERGE); PERF-03 test PR #26 (merged) | See "S0 evidence" below | #16 NOT included: conflicts with #23/#24 in finance.service.ts (levy logic), product.tsx, OPENAPI; needs owner decision. openapi.generated.ts regenerated after merges: no diff |
| S1 | Strata screens (rest) | VX-063: receipts, banking, invoices, ledger, works, meetings, comms | No placeholderArea in Strata menu; component + axe tests | IN PROGRESS | PR #28 (merged, df97d35); PR #30 (merged, 15f3025) | Receipts, banking, invoices ported from #16 (strata-screens.test.tsx 6/6). Ledger: trial balance + lot ledger on the real API (ledger.test.tsx 4/4). Strata app 21/21 locally x3; CI on #30 10/10 (3 deploy jobs skipped, main-only) | All screens in VX-063's Plane scope are built. NOT STARTED, no API (tables only in 0001): Strata works (work-order list/create/approve endpoints), meetings (meetings/motions/votes endpoints), comms (campaign create/test-send/send endpoints). Journal posting UI not built (POST /strata/journals exists). Runtime browser check UNVERIFIED (Keycloak stopped, TOTP) |
| S2 | FM staff screens | VX-064, VX-044 planner UI, VX-045, VX-047 UI | No placeholderArea in FM menu | IN PROGRESS | PR #28 (merged, df97d35); PR #32 (merged, 1647e95) | Requests/triage, 52-week planner, PPM plans, assets, lifecycle plans, properties ported from #16 (fm-screens.test.tsx 5/5). Dispatch (contractor assignment, POST /fm/work-orders/{id}/assign) replaces the menu placeholder; lifecycle plan detail with yearly CAPEX, publish and CSV/JSON export (VX-047 UI) (dispatch-capex.test.tsx 6/6). FM app 20/20 locally x2; CI on #32 10/10 (3 deploy jobs skipped, main-only) | No placeholder left in the FM menu. NOT STARTED: technician assignment in dispatch (no API lists fm.technicians); contractor list for fm_coordinator (GET /suppliers needs supplier.manage: needs a list readable with fm.workorder.assign or a role-grant decision); /field technician PWA incl. offline (VX-064); /fm-portal (VX-045). WO detail polish. Runtime browser check UNVERIFIED (Keycloak stopped, TOTP) |
| S3 | Shared staff screens | GAP-04: notification centre, documents, users and roles, audit log | Real API, tests | TODO | | | |
| S4 | Backend gaps | VX-026 remittance email, VX-011 indexEntity calls, VX-047 CAPEX export + equality test, VX-025 broken-plan auto-resume | DB/HTTP tests | TODO | | | |
| S5 | Owner portal + pay link | VX-065 /portal, /pay/$token, VX-024 pay-link flow | Occupier 403, own lots only, pay -> ledger | TODO | | | |
| S6 | FM portal + technician PWA | VX-045 portal, VX-064 /field | fm_client scoped, offline sync | TODO | | | |
| S7 | Reporting equality | VX-070 (PR #20), VX-046, GAP-05 | Dashboard numbers equal SQL | TODO | | | |
| S8 | AI panel (demo provider) | VX-066 scope filter + citations + 15 min expiry, VX-069 UI | Labelled demo provider; AI authz leak tests pass | TODO | | | Real LLM BLOCKED (D-15) |
| S9 | Security scans | Rest of VX-012: Semgrep, OSV, Trivy in CI; VX-091 | CI runs them | TODO | | | |
| S10 | Demo seed + demo login | Seed demo tenant; demo-only login (disabled in production) | Fresh DB + seed + login works | TODO | | | Staff TOTP blocks Playwright |
| S11 | E2E | VX-067 | Suite green on seeded demo | TODO | | | |
| S12 | OpenAPI drift | GAP-03 + oasdiff gate (FX-14) | Drift = 0 | TODO | | | |
| S13 | Day 5 validations | VX-090..099 incl. VX-092 | Evidence per item | TODO | | | |
| S14 | Final validation | Full suite, tenant isolation both ways, PERF-03 x3, user journeys | Final report | TODO | | | |

## S0 evidence (2026-11-27)
- **Baseline, main @ 11d0277 on fresh DB `vertex_s0` (`tmp/gates.ps1 -Fresh`):** migrate 0001-0008, typecheck, lint, generated:check all PASS; `pnpm -r test` PASS (api 110/110); `pnpm test:db` 188/188 (24 files) PASS.
- **PR fixes:**
  - #21 (`544b244`): the identity test now stubs only `KeycloakAdmin.logoutUser`. An empty `KEYCLOAK_ADMIN_CLIENT_SECRET` did not switch revocation off (`loadConfig` drops empty values and restores the dev default), so logout called Keycloak, which CI does not run (503). Local run with Keycloak stopped: 5/5 PASS. PR CI: 10 pass, 0 fail.
  - #24 (`0004bf7`): `pnpm-lock.yaml` now records `axe-core@4.10.2` (CI failed at `pnpm install --frozen-lockfile`, `ERR_PNPM_OUTDATED_LOCKFILE`). PR CI: 10 pass, 0 fail.
- **Integration branch:** `integration/main-candidate` = main + `12f2860` (tmp/ git-ignored) + merges of #21, #22, #23, #24 + `1eeadee` (tmp/ excluded from ESLint) + merge of #20.
  - `AUDIT_STATE.md` add/add conflicts were resolved by keeping both sides' text unedited (stale history).
  - `pnpm --filter @vertex/contracts gen` after the merges: no diff; generated:check PASS.
- **Local gates on the integration branch, fresh DB `vertex_s0` (`tmp/gates.ps1 -Fresh -Build`):**
  - Migrate 0001-0010: PASS (no collision; #21 = 0009, #23 = 0010).
  - Typecheck, generated:check, build (api, strata, fm): PASS.
  - Lint: FAIL on `tmp/docgen/*.js` only (scratch scripts); PASS after `1eeadee`.
- **Local test runs under load (8 GB RAM, about 1 GB free):**
  - Full `pnpm test:db`: 178 pass, 9 fail, 10 skipped. Causes: ClamAV was stopped (documents), FIN-04 took 35 s against a 20 s limit, two suites' setup timed out.
  - The same files run alone (`--hookTimeout=120000 --testTimeout=180000` on the CLI only): strata-ledger 8/8, isolation 5/5, identity-tenancy 5/5, documents 11/11 (ClamAV up), strata-reports + dashboards-reports 10/10.
  - Per-package unit: api 116/116, mocks 11/11, fm 9/9, domain-kit 19/19, shared-ui 11/11, web-platform 24/24. Strata-app's `staff-screens.test.tsx` fails a different test each run at the default 5 s / 1 s waits (load).
- **CI on the integration branch (draft PR #25, DO NOT MERGE):** 10/10 checks PASS. These include `migrations · RLS · ledger triggers · API core` (the full DB suite), `platform · typecheck · unit · build`, `strata · lint · typecheck · test · build`, `fm · lint · typecheck · test · build`, three images, `lint · typecheck · generated · test`, gitleaks and compose config. Deploy jobs skipped.
- **PERF-03:** no committed timing test existed on #23 (it was measured with #16's test). PR #26 adds #16's `perf03-levy-run.test.ts` unchanged. Result: CI on PR #26 6/6 PASS. PERF-03 test PASS: a 1,000-lot levy run (1,000 charges + 1,000 notices) took **1,226 ms** (limit 30 s). Merged into integration/main-candidate as `f53f895`. The final validation (S14) still needs three runs.
- **Risk:** branch `origin/DEV2-—-Strata-/-Database-Domain` reuses migration numbers 0008 and 0009 (no open PR).

## External blockers (never fake)
- D-15 LLM key (real provider for VX-066, VX-068 RAG)
- D-16 demo hosting (VX-071)
- VX-001 branch protection (GitHub Free returns 403)
- D-01..D-14 product decisions: use documented defaults, label them, do not mark resolved

## Log (newest first)
- 2026-11-27: SEC-01 (step/sec-01-authz) fixes BACKEND_AUDIT S1, S2, S3, S5. S1: platform_admin removed from the invite schema; canGrant() refuses platform roles and non-tenant-wide user managers. S5: invite claimed with a guarded UPDATE in the granting transaction (one accept wins, 409 for the other); disabled accounts stay disabled. S2: Ops Centre and Analytics count only work orders in reach (WorkOrdersService.listQuery) and schedules on properties in reach; supplier compliance only for supplier.manage/verify (else null; FM hides the panel). S3: PPM plans, plan detail, 52-week planner and lifecycle plans filtered by property/region/client reach; read-only lifecycle grants see published only. Evidence: new tests fm-reach.test.ts (4), identity-tenancy S1+S5 (2), grant.test.ts (4) all FAIL on the old code and PASS now; regression DB 58/58 (9 files), api unit 120/120, all frontend tests, typecheck, lint, generated:check PASS. Not covered: S4, S6, S7 (production config, staff MFA, API client ownership).
- 2026-11-27: AUDIT-01 frontend-driven backend audit of integration/main-candidate @ e7eda8b, read-only (docs/14-traceability/BACKEND_AUDIT.md). 7 security (S1 tenant admin can invite platform_admin; FM dashboards, PPM and lifecycle ignore per-user reach; production defaults to mock URLs), 14 broken (Strata arrears/levy schedules/budgets/approvals/owners read the wrong fields; FM property dropdown 403s for read-only roles; FM approvals and suppliers screens missing), 16 missing (receipts not idempotent; Works/Meetings/Comms backend; portals), 6 contract, 8 test. Tenant RLS is complete and forced. Next: fix order 1 (authorisation) and 2 (broken screens).
- 2026-11-27: UX-03 (FM screens, step/ux-03-fm-screens, on top of UX-02). Ops Centre and Analytics rebuilt on the ZIP layout from the real /fm/ops-centre and /fm/analytics data (KPI tiles, open-by-status and cost-by-property bars, SLA/compliance alerts). 52-week planner: workload heatmap drawn from the API's own week buckets; property filter is now a dropdown from /fm/work-orders/property-options instead of a typed UUID. Shared DataTable and every FM screen on the vx-* styles (40 class swaps). Evidence: typecheck PASS, lint PASS, shared-ui 12/12, web-platform 26/26, fm-app 21/21 (new: heatmap cells, labels, property filter, axe), strata-app 23/23, both builds PASS. UNVERIFIED: not viewed in a running browser.
- 2026-11-27: UX-02 (Strata screens, step/ux-02-strata-screens, on top of UX-01). Dashboard rebuilt from the ZIP layout on the real /strata/dashboard data: hero, KPI tiles, arrears-ageing bars (amount printed beside each bar), top schemes, needs-attention. Aged Debtors: total tiles and CSV/PDF downloads from the API (format=csv|pdf, parseAs blob). Shared vx-* button, input, table, card and alert styles (theme.css) applied to every Strata screen (85 class swaps, element-aware). No trend chart: the API returns no history. Evidence: typecheck PASS, lint PASS, shared-ui 12/12, strata-app 23/23 (new: ageing buckets, CSV download), strata build PASS. UNVERIFIED: not viewed in a running browser.
- 2026-11-27: UX-01 (UI/UX consolidation, step/ux-01-design-system-shell). Two separately built UI ZIPs inventoried and mapped screen by screen in docs/08-ux/UI_CONSOLIDATION.md (adopt / restyle / defer / reject, with reasons). Shared design tokens (packages/shared-ui/tailwind-preset.js, theme.css), bundled Inter font (CSP font-src self), lucide icons, new shared AppShell (navy sidebar with icons, breadcrumbs, skip link, mobile menu), branded auth screens, restyled shared-ui states/badges/dialog, new KPITile. Evidence: pnpm typecheck PASS, pnpm lint PASS, tests shared-ui 12/12, web-platform 26/26, strata-app 21/21, fm-app 20/20; both app builds PASS (7 local woff2, 0 googleapis refs). UNVERIFIED: not viewed in a running browser (Keycloak stopped). Next: UX-02 Strata screens, UX-03 FM screens.
- 2026-11-27: S2 dispatch + CAPEX. PR #32 merged into integration/main-candidate (1647e95): /app/fm/dispatch (contractor assignment), lifecycle plan detail with publish and CSV/JSON CAPEX export; OPENAPI documents GET /suppliers and the asset-plan detail/publish/export routes; 6 new tests; FM test timeouts match Strata. CI 10/10. Technician assignment, /field and /fm-portal NOT STARTED.
- 2026-11-27: S1 ledger. PR #30 merged into integration/main-candidate (15f3025): /app/strata/ledger with trial balance and lot ledger, gated on strata.ledger.read; OPENAPI documents GET /strata/schemes/{id}/trial-balance; 4 new tests; Strata test timeouts raised (assertions unchanged). CI 10/10. Works, meetings, comms NOT STARTED: no backend API.
- 2026-11-27: S1/S2 progress. PR #28 (screens only from #16, no levy logic) merged into integration/main-candidate: Strata receipts, banking, invoices; six FM screens; OpenAPI documents the served routes; permission gates; 11 new component/axe tests. CI 10/10. PR #16 can be closed as superseded once its owner agrees.
- 2026-11-27: S0 DONE. #20-#24 merged into integration/main-candidate (pushed). CI 10/10 green via draft PR #25. #21 test fix and #24 lockfile fix pushed and green. PERF-03 1,226 ms in CI (PR #26, merged). #16 held (levy-logic conflicts; owner decision). Next: S1.
- 2026-11-26: plan created from audit sessions (M02, VX-012, VX-044+VX-023, VX-063 done on PRs #21-#24).
