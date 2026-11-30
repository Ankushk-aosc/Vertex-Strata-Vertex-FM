# Real implementation status, 2026-11-30 (AUD-01)

Source: six read-only code reviews of `integration/main-candidate` @ a1b9630, plus checks on 1df5089 (= `main` db7c9a6).
Each review traced UI → API → service → SQL. Findings marked **(checked)** were re-read in the code by the auditor. The
rest come from the reviews and must be re-checked before they are fixed. The code wins over every older status (Plane,
AUDIT_STATE.md, BACKEND_AUDIT.md, the QA workbook).

Status words used here: **Complete** = code, tests and runtime evidence. **Implemented, not verified** = code and tests
exist and agree, but no runtime evidence for this item. **Partial**, **Broken**, **Mocked** (labelled mock provider),
**Missing**, **Blocked** (an external dependency).

## Evidence run on 2026-11-30

| Check | Result |
|---|---|
| `pnpm typecheck`, `pnpm lint`, `pnpm generated:check`, `pnpm build` (a1b9630) | PASS |
| Unit tests (a1b9630) | api 238, web-platform 37, vertex-fm 38, vertex-strata 49, shared-ui 12, domain-kit 19, mocks 11: all pass |
| DB suite | Local baseline invalid (Docker Desktop stopped mid-run, out of memory: 643 MB of 8 GB free); re-run in progress. CI on PR #72 (1df5089 minus the merge): DB job green |
| Live demo (demo-1df5089b8992) | `infra/aws/smoke.sh` 16/16; `live-security-probe.mjs` 14/15 then 15/15 (see EXECUTION_PLAN 2026-11-30) |

## Module status

| Module | Status | What works | Defects / missing | Pri |
|---|---|---|---|---|
| Tenancy, RLS, API core | Implemented, not verified | Forced RLS on every tenant table; app role without BYPASSRLS; problem+json; idempotency; cursor paging | — | — |
| Auth (JWT, MFA, step-up, tenant switch) | Implemented, not verified | RS256, iss/aud/exp; roles from DB; MFA baseline and step-up; live probe: forged/expired/alg:none refused | Logout from the UI never calls `POST /me/logout`; no silent token renew; access token valid up to 10 min after logout | P2 |
| RBAC + scope | Implemented, not verified | API-PERM-01 covers all controllers; scopeOf/scopeWhere; SF-01..SF-14 fixes intact | Tasks have no record scope (any task manager lists/edits all tasks); `fm_client` cannot verify work: `POST /fm/work-orders/:id/transitions` is `@Permission('fm.workorder.read')` **(checked)**; no role-revoke or membership-suspend API | P0/P1 |
| Invites | Partial | Create, accept, one-time, audit | Acceptance does not set the Keycloak `tid` attribute: an invited user's first token may have no tenant (401) (to verify) | P1 |
| AI assistant | Mocked / Partial | Conversations, 2 scoped read tools, labelled mock provider; real Anthropic path behind `ANTHROPIC_API_KEY` | Proposal confirm ignores property scope and FM licence, and inserts `status:'new'`, which the `service_requests` CHECK refuses, so it cannot succeed **(checked)**; provider call inside the DB transaction (pool 10); one-line system prompt; no injection or PII guard; no budget or per-user limit; RAG missing; real provider BLOCKED (D-15) | P0/P1 |
| Documents | Implemented, not verified | Presign, ClamAV, magic bytes, scoped read | ACL table never written (dead branch) | P2 |
| Notifications | Partial | In-app, SMTP email, SSE | SMS mock (labelled); SSE uses one transaction per second per connection, uncapped; no notification centre UI | P2 |
| Search | Implemented, not verified | Per-type permission and reach | Documents not indexed (feature) | P2 |
| Strata register | Partial | Schemes, lots, ownerships, contacts, roll | No trust-account update: a scheme created without one keeps the placeholder BSB 000-000 | P1 |
| Budgets, levies, levy runs | Partial | Budget workflow, apportionment (D-01 default), levy runs, notices | **Create budget from the UI always fails** (posts account 5000, not in the chart) **(checked)**; special levies, discounts, mid-year lots missing; emails sent inside the levy-run transaction | P0 |
| Receipts, pay link, bank | Partial | Manual receipts with allocation; pay link via labelled mock; statement import, auto-match, reconcile, lock | Bank auto-match can record a second receipt after a manual one; empty bank Transaction Id can fail an import with 500; checkout charge choice ignored; no row lock on open charges | P0 (money: owner approval needed) |
| Trust ledger | Partial | Post, reverse, period close, trial balance, lot ledger | Reversals and manual journals do not update charges, so ledger and arrears drift | P1 (money) |
| Arrears | Partial | Policy, levels, penalties, hold, referral (mock collections) | Release has no state guard (a referred case can be re-opened and referred again); payment plans never end | P0 (money) |
| Supplier invoices, payment batches | Partial | Coding, routing, second approver, step-up MFA, $10M limit | **A bank timeout marks a payment rejected and the invoice can be paid again**; bank calls inside the transaction; no idempotency key to the bank | P0 (money) |
| Works, meetings, comms, insurance | Partial | Core flows with tests | Meeting PDFs and inbound results missing; comms send not idempotent; insurance email reminders missing | P2 |
| Strata reports + dashboard | Implemented, not verified | 10 reports JSON/CSV/PDF, equality tests | Fund split "Unassigned" (D-06) | P2 |
| Owner portal + pay page | Partial | Home, ledger, pay whole lot, meetings, votes, wall | Owners land in the staff console with no link to /portal; no portal requests, documents, profile | P1 |
| FM register | Implemented, not verified | Regions, clients, properties, locations, assets | `updateAsset` uses read scope; property create does not check region/client reach | P2 |
| FM work orders + SLA | Partial | State machine, check-in, checklist, evidence, SLA engine | Client `occurredAt` unbounded (SLA can be back-dated); expired variation leaves the WO stuck; no SLA policy API | P1 |
| FM PPM + planner | Partial | Plans, generator, 52-week planner | PPM WOs bypass `createWorkOrder` (no SLA, events); PPM checklists stored as strings; skip-if-open matches by name LIKE | P1 |
| FM lifecycle / CAPEX | Partial | Plans, publish, CSV/JSON export | Missing inputs replaced by made-up defaults; disposed assets included | P1 |
| FM analytics | Partial | Ops Centre, analytics | PPM compliance % counts future occurrences; SLA % counts WOs with no due time as met | P1 |
| Suppliers + compliance | Partial | Records, verify, assignment gate, bank dual control | Daily expiry job never scheduled | P1 |
| FM web app | Partial | Ops, WOs, dispatch, planner, plans, assets, lifecycle, analytics | **Triage button never shows with real data** (checks status `new`) **(checked)**; lists stop at 25 rows | P0/P1 |
| Technician /field | Partial | Job list, queued steps, sync | Not offline-capable (no service worker; needs live `/me`); sync race can drop a step; no optimistic state; "Scheduled" field never filled; queue not encrypted | P1 |
| FM portal | Partial | Requests list/create/detail | Clients cannot verify work (see RBAC) | P1 |
| Shared staff screens | Partial | Approvals, suppliers | Settings menu (users, tenant, imports, audit) are dead links in both apps; no notification centre, documents, tasks, search UI | P1 |
| CI | Partial | lint, typecheck, unit, DB suite, images, gitleaks, infra validators | No Semgrep/OSV/Trivy; no GitHub environments or approval gate | P1 |
| AWS (ECS/RDS) | Implemented, not deployed | CloudFormation, deploy/smoke/probe scripts, prod config checks | Deploy role `iam:PassRole` and `RegisterTaskDefinition` on `*`; one execution role reads every secret; alarms go to nobody; no ALB/VPC logs or CloudTrail; Keycloak single task; KMS missing | P1 |
| Demo (single EC2) | Complete for demo | Runs 1df5089 with labelled mocks | Not production | — |

## External blockers

D-15 LLM key; D-16 hosting sign-off; AWS credentials (operator), domain, ACM certificate, SES production access;
real bank, payments and collections providers (D-07, D-08, D-09) and an SMS carrier; KMS; GitHub branch protection
(Free plan); product decisions D-01..D-14 (defaults used, not signed off).

## Completion estimate

Counted over the 30 module rows above, weighted equally: Complete 1, Implemented-not-verified 8, Partial 20, Mocked 1.
Scoring Complete 1.0, Implemented-not-verified 0.8, Partial 0.5, Mocked/Broken 0.25 gives (1 + 6.4 + 10 + 0.25) / 30 =
**about 59 %** of the documented MVP scope. This is a rough indicator, not a measurement.

## Execution order for today (AUD-01 onwards)

Each fix: own branch `step/<id>`, a test that fails first, gates, PR into integration, merge on green CI.

1. FIX-01 (P0, no money logic): Strata create-budget account codes; FM triage status; `fm_client` verify permission;
   AI proposal confirm (scope, licence, status, route through the services); tasks record scope.
2. FIX-02 (P1): supplier compliance expiry job scheduled; FM analytics PPM and SLA %; PPM work orders through
   `createWorkOrder`; client `occurredAt` bounds; lifecycle placeholder defaults and disposed assets.
3. FIX-03 (P1 UI): owner landing to /portal and role landing for /field and /fm-portal; Settings dead links hidden or
   built; list paging past 25; field-sync race; logout calls `POST /me/logout`.
4. FIX-04 (CI/AWS): Semgrep + OSV + Trivy in CI; deploy-role IAM scoping; alarm subscription required; stale
   AWS_DEPLOYMENT.md statements.
5. Money fixes (payment batch double pay, bank duplicate receipt, arrears release guard, payment plans, ledger drift):
   **need the product owner's go-ahead** (CLAUDE.md: payment and ledger logic).


## Progress since the audit (same day)

| Item | Result | Evidence |
|---|---|---|
| FIX-01 | Merged (PR #90, e9409a1): fm_client can verify work; AI service requests go through the staff request path with reach and FM licence checks; tasks limited to the caller's own unless tenant-wide; budget editors read the scheme chart (strata.ledger.read) | test/db/fix01-api-p0.test.ts 11 (10 fail on the old code); CI 10/10 |
| SEC-19 | Merged (PR #91, 99ff637): tenant administration API (members, roles, deactivate/reactivate, role catalogue, tenant settings, audit log); invites no longer reactivate a deactivated membership | test/db/admin-api.test.ts 12 (A->A, A->B, B->A); TEN-01 covers the new route; CI 10/10 |
| Strata/FM frontend defects | Owned by the frontend sessions (PR #89, PR #92): budget account picker, owner landing, Settings links, paging, field sync | — |
| Live demo staff MFA | **Broken on the demo**: real Keycloak tokens carry amr [] after password + OTP, so every staff request gets 403 MFA_REQUIRED. Being diagnosed by the full-stack session | Reported 2026-11-30 08:20 UTC sign-in |
