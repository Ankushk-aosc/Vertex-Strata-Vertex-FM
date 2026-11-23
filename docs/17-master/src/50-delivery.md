## 22. Developer responsibilities

Ownership follows the Plane lanes (labels DEV1–DEV4) in `docs/16-plane/backlog.json`, which is the execution source of truth. The workspace has no developer members yet, so lanes are labels rather than assignees.

| Lane | Owns | Day 1–4 build items | Day 5 items |
|---|---|---|---|
| **DEV1 — Platform / Backend / Security + AI backend** | API core, authentication, RBAC and scope predicates, tenant-isolation and RBAC negative suites, documents, notifications, approvals engine, security hardening, AI gateway and RAG | VX-003, VX-004, VX-005, VX-007, VX-008, VX-009, VX-010, VX-012, VX-066, VX-068 (+ VX-011 search, unscheduled P2) | VX-091 security validation, VX-094 AI evals, VX-099 Demo Gate (with PO) |
| **DEV2 — Strata domain + baseline schema** | Database schema baseline with RLS, Strata calculation library, scheme register, trust ledger, budgets/levies, payments and bank rec, arrears, invoices and payment batches, Aged Debtors and dashboard | VX-002, VX-020, VX-021, VX-022, VX-023, VX-024, VX-025, VX-026, VX-070 | VX-092 FIN validation, VX-095 regression lead |
| **DEV3 — FM domain + shared suppliers/compliance + async infrastructure** | Audit writer, outbox, BullMQ relay and Clock-based scheduler, FM calculation library, properties/assets, suppliers and compliance gate, requests/WOs/SLA and resident-app webhooks, PPM and planner, client approvals and FM portal tracking, Ops Centre and analytics, lifecycle plan | VX-006, VX-040, VX-041, VX-042, VX-043, VX-044, VX-045, VX-046, VX-047 | VX-093 FM validation, VX-096 traceability, VX-098 perf smoke |
| **DEV4 — Repo/CI, Frontend, PWAs, Mocks, E2E, Demo environment** | Monorepo, compose and CI, web shell and login, UI kit, mock providers (including mock-llm as the AI fallback), Strata and FM staff screens, technician PWA, owner portal PWA, AI panel UI, E2E suite, demo environment | VX-001, VX-060, VX-061, VX-062, VX-063, VX-064, VX-065, VX-067, VX-069, VX-071 | VX-090 smoke and Demo Lite run, VX-097 gap review |
| **PO / SME** | Decisions D-01..D-16, demo gate co-chair, UAT sign-off | — | VX-099 |

> **Reconciliation note.** The brief for this document proposed a slightly different split: DEV1 owning the database, and DEV3 owning notifications. The Plane backlog, which this document follows, gives the **database baseline (VX-002) to DEV2** (it is the Strata ledger's foundation) and **notifications (VX-009) to DEV1**. DEV3 owns background jobs (VX-006) as the brief expected. Changing ownership is a PO/PM decision; Plane would need its labels updated to match.

### 22.1 Responsibility matrix (RACI)

R = responsible · A = accountable · C = consulted · I = informed.

| Area | DEV1 | DEV2 | DEV3 | DEV4 | PO / SME |
|---|---|---|---|---|---|
| Repository, compose, CI | C | I | I | **R/A** | I |
| Database schema, RLS, ledger triggers | C | **R/A** | C | I | I |
| API core, auth, RBAC, tenant isolation | **R/A** | C | C | C | I |
| Audit, outbox, scheduler | C | C | **R/A** | I | I |
| Strata domain | C | **R/A** | I | C | C (⚖ rules) |
| FM domain, suppliers and compliance | C | I | **R/A** | C | C (SLA, compliance types) |
| Documents, notifications, approvals | **R/A** | C | C | I | I |
| AI backend | **R/A** | C | C | C | A (D-15) |
| Frontend, PWAs, AI panel | C | C | C | **R/A** | C |
| Mocks and integrations | C | C | C | **R/A** | A (D-07..09) |
| E2E and demo environment | C | C | C | **R/A** | A (D-16) |
| Security validation | **R/A** | C | C | C | I |
| Financial integrity validation | I | **R/A** | I | I | C |
| Release Readiness / Demo Gate | **R** | C | C | C | **A** |

```mermaid
flowchart LR
    DEV4["DEV4<br/>repo · CI · frontend · PWAs · mocks · E2E · demo env"] --> DEV2["DEV2<br/>schema · Strata"]
    DEV4 --> DEV1["DEV1<br/>API core · auth · RBAC · docs · notifications · approvals · AI"]
    DEV4 --> DEV3["DEV3<br/>audit · outbox · scheduler · FM · suppliers"]
    DEV2 --> DEV3
    DEV3 --> DEV2
    DEV1 --> DEV2
    DEV1 --> DEV3
    DEV2 --> DEV4
    DEV3 --> DEV4
    DEV1 --> DEV4
    PO["PO / SME<br/>decisions D-01..D-16 · demo gate"] -.-> DEV1 & DEV2 & DEV3 & DEV4
```

---

## 23. Implementation plan

Capacity: 6.5 productive hours per developer per day; estimates are for a thin, demo-path implementation, not production completeness. ⚠ marks a lane-day slightly above 6.5 h (mitigated by the Day 5 buffer and the scope-cut order in §27).

```mermaid
gantt
    title Vertex POC — 4 build days + 1 validation day (2026)
    dateFormat YYYY-MM-DD
    axisFormat %a %d %b
    section DEV1
    VX-003 · 004 · 005 API core, auth, RBAC        :d1a, 2026-11-24, 1d
    VX-007 · 008 Scope predicates, documents        :d1b, 2026-11-25, 1d
    VX-009 · 010 · 066 Notifications, approvals, AI :d1c, 2026-11-26, 1d
    VX-068 · 012 RAG, security hardening            :d1d, 2026-11-27, 1d
    section DEV2
    VX-002 · 020 Schema + RLS, Strata calc          :d2a, 2026-11-24, 1d
    VX-021 · 022 Register, trust ledger             :d2b, 2026-11-25, 1d
    VX-023 · 024 Levies, payments + bank rec        :d2c, 2026-11-26, 1d
    VX-025 · 026 · 070 Arrears, invoices, Aged Debtors :d2d, 2026-11-27, 1d
    section DEV3
    VX-040 · 006 FM calc, audit + outbox            :d3a, 2026-11-24, 1d
    VX-041 · 042 Assets, suppliers + gate           :d3b, 2026-11-25, 1d
    VX-043 · 044 Requests/WOs/SLA, PPM              :d3c, 2026-11-26, 1d
    VX-045 · 046 · 047 Approvals, Ops Centre, lifecycle :d3d, 2026-11-27, 1d
    section DEV4
    VX-001 · 060 Monorepo + CI, web shell           :d4a, 2026-11-24, 1d
    VX-061 · 062 UI kit, mocks                      :d4b, 2026-11-25, 1d
    VX-063 · 064 Strata + FM screens, tech PWA      :d4c, 2026-11-26, 1d
    VX-065 · 069 · 067 · 071 Portal, AI UI, E2E, demo env :d4d, 2026-11-27, 1d
    section All
    Day 5 validation, demo, gate (no new features)  :crit, d5, 2026-11-30, 1d
```

| Day | Goal | Exit criterion |
|---|---|---|
| **Day 1 — Foundation** (Tue 24 Nov) | Runnable monorepo; tenant-aware, authenticated, RBAC-guarded API; baseline schema with RLS; web shell login | `docker compose up` → log in → `/me` returns roles → TEN-05 passes in CI |
| **Day 2 — Core domains** (Wed 25 Nov) | Strata register and ledger, FM assets and suppliers, documents, isolation tests, UI kit, mocks | Schemes, lots, ledger and assets queryable via API with isolation tests green; mocks running |
| **Day 3 — Business workflows** (Thu 26 Nov) | Levies, payments and bank rec; WOs, SLA, PPM; notifications and approvals; AI gateway; Strata and FM screens | Levy → payment → rec works via API and UI; resident request → WO → completion works via API; assistant answers a Strata question with citations |
| **Day 4 — Integration and hardening** (Fri 27 Nov) | Arrears, invoices, Aged Debtors, client approvals, Ops Centre, lifecycle, RAG, portal, security hardening, E2E, demo environment | Candidate build on the demo environment; E2E green or with known bug items |
| **Day 5 — Validation and demo** (Mon 30 Nov) | **No new features.** Smoke, security, financial and FM validation, AI evals, regression buffer, traceability, perf smoke, stakeholder demo, Release Readiness / Demo Gate | VX-099 go/no-go recorded |

Progress against the plan: VX-001, VX-002 and VX-003 were built ahead of Day 1 and are implemented locally; their Definition of Done still needs the GitHub remote, CI and merge.

---

## 24. Plane backlog mapping

Project "Vertex Strata - Vertex FM" in Plane, pushed 22–23 Nov 2026 via the Plane MCP. Nothing pre-existing was deleted, renamed or overwritten.

| Object | Count | Notes |
|---|---|---|
| Modules | 12 | M01 Foundation & Platform · M02 Identity, Tenancy & Access · M03 Strata · M04 FM · M05 Workflow, Documents & Notifications · M06 AI & Intelligence · M07 Integrations · M08 Reporting & Analytics · M09 Frontend & UX · M10 Security & Compliance · M11 Testing, Validation & Demo · M12 DevOps & Deployment |
| Cycles | 5 | Day 1 Tue 24 Nov · Day 2 Wed 25 · Day 3 Thu 26 · Day 4 Fri 27 · Day 5 Mon 30 Nov 2026 (13 / 13 / 10 / 12 / 10 items) |
| Epics | 24 | EP-01..EP-24 (Appendix L) |
| Work items | 87 | 39 Day 1–4 engineering (VX), 10 Day 5 validation (VX-090..099), 16 decisions (D-01..D-16), 22 post-Day-5 (FX-01..FX-22). Plane sequence numbers 32–118 |
| Dependencies | 134 | `blocked_by` relations across 66 items |
| Labels | 33 | Domain, P0–P3, type, evidence class, BLOCKED / UNKNOWN, POST-DAY-5, DEV1–DEV4, EPIC |
| Pages | 7 | 01 Charter · 02 Architecture (Proposed) · 03 Execution Plan · 04 Risks/Unknowns/Decisions · 05 Build Readiness · 06 Traceability · 07 Day 5 Demo Plan |

Live states (read from Plane on 23 Nov 2026): **VX-001, VX-002, VX-003 In Progress**; all other project items Backlog or Todo; the one item in a Done state is a Plane onboarding sample, not a project item. Each in-progress item carries evidence comments with commit hashes and test results. All 75 functional requirements map to a work item; the full item list with lanes, cycles, estimates and dependencies is Appendix L.

Rules for keeping Plane honest: an item moves to Done only with a merged PR and passing tests, or a Day 5 validation record; decision items stay `BLOCKED / UNKNOWN` until the owner records a decision and are never converted into confirmed requirements; architecture items stay labelled Proposed.

---

## 25. Critical path

Longest dependency chain by estimated hours: **33 h**.

```mermaid
flowchart LR
    A["VX-001<br/>Monorepo + CI<br/>DEV4 · D1 · 4h"] --> B["VX-002<br/>Schema + RLS<br/>DEV2 · D1 · 4h"]
    B --> C["VX-006<br/>Audit + outbox + scheduler<br/>DEV3 · D1 · 4h"]
    C --> D["VX-021<br/>Scheme register<br/>DEV2 · D2 · 3.5h"]
    D --> E["VX-022<br/>Trust ledger<br/>DEV2 · D2 · 3h"]
    E --> F["VX-024<br/>Payments + bank rec<br/>DEV2 · D3 · 3.5h"]
    F --> G["VX-065<br/>Owner portal PWA<br/>DEV4 · D4 · 2.5h"]
    G --> H["VX-067<br/>E2E suite<br/>DEV4 · D4 · 1.5h"]
    H --> I["VX-090<br/>Smoke + Demo Lite run<br/>DEV4 · D5 · 2h"]
    I --> J["VX-095<br/>Regression buffer<br/>DEV2 · D5 · 4h"]
    J --> K["VX-099<br/>Demo Gate<br/>DEV1 · D5 · 1h"]
    style A fill:#d9f2e3
    style B fill:#d9f2e3
```

| Step | Why the next item depends on it | Status |
|---|---|---|
| VX-001 → VX-002 | Migrations need the monorepo, compose Postgres and CI | VX-001 implemented locally; CI not run |
| VX-002 → VX-006 | The audit writer and outbox write to tables (and grants) created by the baseline | VX-002 implemented locally |
| VX-006 → VX-021 | Scheme provisioning emits `strata.scheme.created` through the outbox and writes audit | Planned |
| VX-021 → VX-022 | Ledger postings need schemes, funds, the chart of accounts and trust accounts | Planned |
| VX-022 → VX-024 | Receipts and reconciliation post to the ledger and respect period locks | Planned |
| VX-024 → VX-065 | The portal's ledger-and-pay flow needs payments and allocation | Planned |
| VX-065 → VX-067 | The E2E suite drives the portal as the last Demo Lite screen set | Planned |
| VX-067 → VX-090 | The Day 5 smoke run executes the E2E suite on the demo environment | Planned |
| VX-090 → VX-095 | Regression fixing works the bug list from the Day 5 run | Planned |
| VX-095 → VX-099 | The demo gate needs validation results and closed P0/P1 bugs | Planned |

Other cross-developer dependencies: mocks (VX-062) feed levies, payments, arrears, invoices and work orders; the approvals engine (VX-010) feeds invoices (VX-026) and client approvals (VX-045); documents (VX-008) feed suppliers (VX-042), RAG (VX-068) and the portal (VX-065); RBAC (VX-005) gates every domain API.

---

## 26. Decisions and blockers

All decision items are `BLOCKED / UNKNOWN` in Plane until the owner records a decision. Every one has a documented default or fallback, so only D-15 and D-16 block a Day 1–5 deliverable.

| ID | Decision | Impact | Required by | Owner | Status | Fallback |
|---|---|---|---|---|---|---|
| D-01 | Levy apportionment and rounding (U-20) ⚖ | Levy amounts | Before UAT | Strata SME | Pending Decision | Default BR-ST-03 |
| D-02 | Penalty / interest and early-payment discount (U-22) ⚖ | Penalty charges | Before UAT | Strata SME | Pending Decision | Default BR-ST-09/10 |
| D-03 | Payment allocation order ⚖ | Which charges a payment settles | Before UAT | Strata SME | Pending Decision | Default BR-ST-05 |
| D-04 | Arrears thresholds, actions and fees (U-21) ⚖ | Escalation timing | Before UAT | Strata SME | Pending Decision | Default 14 / 35 / 60 days |
| D-05 | Meeting notice, quorum, proxy and voting rules (U-24, C-11) ⚖ | Meetings feature | Before FX-01 | Strata SME | Pending Decision | Feature is post-Day-5 |
| D-06 | Trust accounting statutory requirements (G-05) ⚖ | Compliance of the ledger | Before production | Accounting SME | Pending Decision | POC is explicitly not statutory |
| **D-07** | Bank statement formats and matching keys (U-25, G-07) | Real bank integration | Post-POC | PO + bank | **Blocked** (external) | mock-bank; CSV and camt.053 parsers |
| **D-08** | Payment provider and rails for pay-now (C-08) | Real payments | Post-POC | PO | **Blocked** (external) | mock-payments |
| **D-09** | Partner protocols — LevyCollect, StrataVote, Conpago/MyVillage (G-19) | Real partner integrations | Post-POC | PO + partners | **Blocked** (external) | Mocks |
| D-10 | FM SLA priority matrix and business calendars (U-26) | SLA due times | Day 2 (soft) | FM SME | Pending Decision | Default BR-FM-01 |
| D-11 | Asset lifecycle method and benchmark data (U-27) | CAPEX forecast | Post-POC | FM SME | Pending Decision | Illustrative defaults, labelled |
| D-12 | Supplier compliance document types and minimum cover (U-28) | Assignment gate | Day 2 (soft) | FM SME | Pending Decision | Seeded types |
| **D-13** | PO sign-off on conflicts C-01 (AI status), C-04 (owner portal), C-05 (FM app split), C-11 (voting ownership) | Readiness condition | Day 1 | PO | **Pending Decision** | POC design choices recorded |
| D-14 | Authorized product access / staff UI screenshots (G-02, G-03) | Discovery and UX confidence | Any time | PO | Pending Decision | Independent design |
| **D-15** | LLM and embedding provider approval, data-processing terms, API keys | **Live AI demo** | **Day 3 morning** | PO + security | **Pending Decision — blocks live AI** | mock-llm scripted answers |
| **D-16** | Demo hosting target (VM / cloud account) and DNS | **Demo environment** | **Day 4 morning** | PO / IT | **Pending Decision — blocks demo env** | Presenter laptop |

---

## 27. Risks

| # | Risk | Impact | Probability* | Mitigation | Owner (item) | Status |
|---|---|---|---|---|---|---|
| R-01 | Jurisdiction defaults wrong ⚖ | High | Medium | Configurable; SME decisions D-01..06 before UAT | DEV2 (VX-020, VX-025) | Open |
| R-02 | Ledger integrity bugs | High | Medium | DB triggers, FIN property tests, INV jobs | DEV2 (VX-002, VX-022, VX-092) | **Partly mitigated** — balance and period triggers implemented and tested |
| R-03 | Tenant isolation gap | High | Low | RLS + generated TEN tests | DEV1/DEV2 (VX-002, VX-007, VX-091) | **Partly mitigated** — RLS on all tenant tables, TEN-05/12 pass |
| R-04 | RBAC scoping exposes owner data | High | Medium | Scoped repositories, 404 policy, RBAC-N suite | DEV1 (VX-007) | Open |
| R-05 | AI cross-scope leakage | High | Medium | Tools run as the user; SQL-filtered retrieval | DEV1 (VX-066, VX-068) | Open |
| R-06 | Prompt injection | Medium | Medium | Delimiters, no auto-writes, AIT-08 | DEV1 (VX-068) | Open |
| R-07 | AI states wrong amounts | Medium | Medium | Numeric validator (post-Day-5 if no time) | DEV1 (VX-066) | Open |
| R-08 | LLM cost or availability | Medium | Medium | Budget, circuit breaker, mock-llm | DEV1 (VX-066) | Open; tied to D-15 |
| R-09 | Mocks hide real integration complexity | Medium | High | Documented limitation; contract tests | DEV4 (VX-062) | Accepted for POC |
| R-10 | Day 1 foundation slips and everything slips | High | Medium | Skeleton push within 90 min; parallel work against contracts | DEV4 (VX-001) | **Reduced** — VX-001..003 already implemented locally; the remaining risk is the missing GitHub remote and CI |
| R-11 | Bank matching accuracy | Medium | Medium | Rule order + manual match | DEV2 (VX-024) | Open |
| R-12 | Offline sync complexity | Medium | Medium | Online-only fallback | DEV4 (VX-064) | Open |
| R-13 | DST / business-time errors | Medium | Medium | Unit tests incl. Australia/Sydney DST | DEV3 (VX-040) | Open |
| R-14 | Overloaded lane-days (4 above 6.5 h) | Medium | High | Day 5 buffer; scope-cut order | PM | Open |
| R-15 | Scope creep | High | Medium | Demo Lite fixed; everything else post-Day-5 | PM | Open |
| R-16 | UI drifting toward copying Urbanise | Medium | Low | Own design system; no trademarks | DEV4 (VX-060) | Open |
| R-17 | Lifecycle assumptions taken as fact | Low | Medium | Labelled illustrative | DEV3 (VX-047) | Open |
| R-18 | Supplier bank-detail fraud | High | Low | Encryption, step-up MFA (thin) | DEV3 (VX-042) | Open |
| R-19 | Partial OpenAPI → contract drift | Medium | Medium | Each item extends the spec; FX-14 | All | Open |
| R-20 | SME availability for UAT | Medium | Medium | Book SMEs now | PO (D-01..06) | Open |
| R-21 | No GitHub remote: CI, PRs and branch protection cannot run, so no item can reach Done | High | Certain until resolved | Create the remote and push the three stacked branches in order | DEV4 / PO | **New — open** |
| R-22 | Strict RLS hides NULL-tenant system rows from `app_user` (outbox relay, global templates) | Medium | Certain | Design a relay role / template approach in VX-006 and VX-009 | DEV3, DEV1 | **New — open** |

\* Risks R-01..R-20 come from `16-plane/pages/04_RISKS_AND_UNKNOWNS.md`, which does not grade probability or impact. The grades here are the project team's working assessment for prioritisation, not documented facts. R-21 and R-22 were found during implementation.

Scope-cut order if behind: (1) VX-047 lifecycle → post-Day-5; (2) VX-046 analytics → Ops Centre only; (3) offline mode in VX-064; (4) VX-026 payment batch (keep approval); (5) VX-068 RAG (keep record tools).

---

## 28. Scope

### 28.1 Current POC scope — built in Days 1–4 ("Demo Lite")

Foundation (repo, schema + RLS, auth, RBAC, audit, outbox); Strata register → ledger → budget/levies → payments/bank rec → arrears → invoices with committee approval → Aged Debtors and dashboard; FM assets → suppliers/compliance gate → service requests/WOs/SLA → PPM/planner → client approvals → Ops Centre and basic analytics → lifecycle plan; documents, notifications, approvals; AI gateway + RAG with citations; staff screens, owner portal PWA, technician PWA; mocks; E2E; demo environment.

### 28.2 Validation scope — must work on Day 5

The Demo Lite steps (§36): 1, 2, 3, 4, 5, 6, 7, 8–10 (thin: invoices coded manually), 11, 14, 15–18, 19, 20, 23. Plus the Day 5 gate criteria:

1. Every Demo Lite step runs on the demo environment.
2. Zero cross-tenant leaks and zero AI authorization leaks in the security validation run.
3. FIN-01..10 and INV-01..05 pass; Aged Debtors totals equal the ledger.
4. Zero open S1 defects.
5. Decisions D-01..D-16 each have an owner and status; unknowns are not presented as confirmed.
6. Plane reflects reality: nothing Done without recorded evidence.

### 28.3 Future scope — post-Day-5

| Plane item | Scope |
|---|---|
| FX-01 | Meetings, motions, e-voting, proxies and minutes (needs D-05) |
| FX-02 | Comms campaigns |
| FX-03 | Community and committee walls |
| FX-04 | Insurance and compliance register |
| FX-05 | Quotes, comparison and strata work orders (+ escalation to FM) |
| FX-06 | Data import wizard and templates |
| FX-07 | FM inspections and compliance schedules |
| FX-08 | CRM history and dispatch board |
| FX-09 | Scheduled reports and the full Strata report set |
| FX-10 | Full FM analytics and client self-serve reports |
| FX-11 | AI email drafts |
| FX-12 | AI invoice extraction |
| FX-13 | Public API clients and webhook subscription management |
| FX-14 | Complete OpenAPI (~190 operations) and oasdiff gate |
| FX-15 | Full performance suite, ZAP DAST, backup/restore rehearsal |
| FX-16 | Observability stack (OTel → Grafana) |
| FX-17 | Cloud reference deployment and signed release pipeline |
| FX-18 | Full AI evaluation datasets; owner-facing AI |
| FX-19 | Accessibility audit, responsive polish, global search UI, saved views |
| FX-20 | Payment plans self-service, special levies UI, full collections lifecycle |
| FX-22 | Tasks, notes and timeline UI with automation rules |
| FX-21 | Umbrella for BL-01..BL-20 (native apps, real banks, E-Services, term deposits, M365 channels, multi-region…) |
| — | UAT (2 weeks, SMEs) after Day 5 |

Out of scope entirely (`00-discovery/PRODUCT_SCOPE.md`): production banking and real money; legal-grade jurisdiction compliance; native iOS/Android apps (PWA instead); billing; statutory financial statements; live GPS tracking; pixel-copying Urbanise UI; reproducing Urbanise endpoints or private service names; using Urbanise trademarks.

---

## 29. Build readiness

**Documentation readiness: 82/100 — Conditionally Ready** (`00-discovery/BUILD_READINESS_REPORT.md`, 20 Nov 2026).

| Area | Score | Basis |
|---|---|---|
| Product discovery | 70 | 19 public sources incl. 2 observed artefacts; no authorized product access |
| Requirements | 85 | 75 FRs, 20 NFRs, 45 BRs, 49 user stories |
| Strata | 78 | Full module design; jurisdiction rules unvalidated ⚖ |
| FM | 80 | WO/SLA/PPM/assets/lifecycle/compliance specified; SLA and lifecycle methods proposed |
| Shared platform | 88 | Tenancy, identity, RBAC, documents, notifications, audit, search, tasks, imports |
| Architecture | 88 | Modular monolith, ADRs, events, state machines, security architecture |
| Database | 85 | Complete reference DDL with RLS, constraints, triggers, ERDs |
| API | 82 | ~190-operation catalogue; OpenAPI for 45 core operations |
| UX | 72 | 63 screens specified; no wireframes; staff UI unobserved |
| Security | 86 | Threat model, controls, ~60 negative tests |
| AI | 84 | Gateway, 22 tools, RAG, guardrails, eval gates, 25 test cases |
| Integrations | 75 | Adapters and mocks complete; real partner interfaces Unknown |
| Reporting | 82 | 25 KPIs, 19 reports |
| Testing | 85 | 12 test specifications, 260+ test IDs |
| DevOps | 82 | CI/CD, environments, config, secrets, migrations, monitoring, runbooks |
| Traceability | 90 | 53 features traced end to end; 2 accepted gaps |

| Readiness view | Items |
|---|---|
| **Ready** | Every Demo Lite item has a data model, API catalogue entry, permissions, UI spec, business rules, state machine and tests. The foundation (VX-001..003) is implemented locally. |
| **Incomplete** | OpenAPI covers 45 of ~190 operations (enforced per slice; FX-14). Data dictionary comments not generated. CI never run. |
| **Blocked** | D-15 AI keys (Day 3), D-16 demo host (Day 4), the GitHub remote (R-21), real partner integrations (D-07..09). |
| **Unknown** | Urbanise internals (never needed); statutory rules; partner protocols; SLA and lifecycle methods; Urbanise staff UI. |
| **Needs confirmation** | PO sign-off on conflict choices (D-13); SME review of ⚖ defaults before UAT (D-01..06); optional authorized product access (D-14). |

The 82/100 score measures **documentation readiness**, not implementation progress.

---

## 30. Current project status (23 November 2026)

| Area | Status | Evidence | Next step |
|---|---|---|---|
| Research | **Complete** | 19 public sources, 96 evidence rows (`00-discovery`) | Optional authorized access (D-14) |
| Requirements | **Complete** | 75 FRs, 20 NFRs, 45 BRs, 49 stories, 27 workflows | SME review of ⚖ rules before UAT |
| Architecture | **Complete (Proposed design)** | `05-architecture`, 16 ADRs | Implement through Demo Lite items |
| Plane backlog | **Complete** | 24 epics, 87 items, 134 dependencies, 5 cycles, 7 pages | Execute Day 1–5 |
| Repository & CI (VX-001) | **Implemented locally · In Progress** | Commit `4eeac95`; compose stack running; local lint/typecheck/test/build green | Create GitHub remote, push, run CI, branch protection |
| Database foundation (VX-002) | **Implemented locally · In Progress** | Commit `380ad18`; 13 DB tests pass; fresh-DB emulation passes | Push, PR, CI, merge |
| API core (VX-003) | **Implemented locally · In Progress** | Commit `20125bf`; 26 unit + 17 DB tests pass; mutation checks | PR after VX-002 merges, CI, merge |
| Auth, RBAC, audit/outbox (VX-004..007) | **Planned** (Todo) | Plane | Day 1–2 |
| Strata domain | **Planned — not started** | Plane (Todo/Backlog) | VX-020 (Day 1), VX-021 (Day 2) |
| FM domain | **Planned — not started** | Plane (Todo/Backlog) | VX-040 (Day 1), VX-041 (Day 2) |
| Frontend | **Shell only** (Vite app showing API health); screens **Planned** | Commit `4eeac95`; Plane | VX-060 login (Day 1) |
| AI | **Planned · Pending Decision** | Plane; D-15 open | Provider approval and keys by Day 3 morning |
| Mocks | **Stub only** (`/health` + 501 routes) | Commit `4eeac95` | VX-062 (Day 2) |
| E2E | **Planned** | Plane | VX-067 (Day 4) |
| Demo environment | **Planned · Pending Decision** | Plane; D-16 open | Host decision by Day 4 morning |
| Day 5 validation and demo | **Planned** | Day 5 plan (§21.2, §36) | Mon 30 Nov 2026 |

> The Plane package README and pages 05 (Build Readiness) were written before any code existed and say "implementation status 0%". That is now outdated: three foundation items are implemented locally and In Progress in Plane. No item is Done.

---

## 31. Traceability

```mermaid
flowchart TB
    EV["Research evidence<br/>EV-001..EV-118 (96 rows)"] --> REQ["Requirement<br/>FR (75) · NFR (20) · BR (45)"]
    REQ --> FEAT["Product feature<br/>F-SH · F-ST · F-FM · F-AI · F-IN (53)"]
    FEAT --> ARCH["Architecture<br/>ADR · SM · entities · APIs · screens"]
    ARCH --> PLANE["Plane work item<br/>VX · D · FX · EP"]
    PLANE --> DEV["Developer lane<br/>DEV1–DEV4"]
    DEV --> IMPL["Implementation<br/>commit / PR"]
    IMPL --> TEST["Test<br/>FT · API · TEN · FIN · SEC · AIT · E2E…"]
    TEST --> VAL["Validation<br/>Day 5 VX-090..099"]
    VAL --> DEMO["Demo step<br/>DEMO_SCRIPT 1–23"]
```

Worked examples (all links exist in the source documents):

| Evidence | Requirement | Feature | Architecture | Plane | Dev | Implementation | Test | Demo |
|---|---|---|---|---|---|---|---|---|
| EV-015 (Inferred multi-customer SaaS) | FR-SH-01/02, NFR-06 | F-SH-01 Tenancy | ADR-002, RLS policy | VX-002, VX-007 | DEV2, DEV1 | `380ad18` (RLS), `20125bf` (tenant tx) | TEN-05, TEN-12 (pass) | 23 |
| EV-043 (Confirmed trust accounting) | FR-ST-15, NFR-10, BR-ST-12 | F-ST-07 Trust ledger | ADR-004, triggers | VX-002, VX-022 | DEV2 | `380ad18` (triggers) | FIN-03, FIN-09 (pass); FIN-04/08 planned | 2 |
| EV-020/021 (Confirmed budget-driven levies) | FR-ST-04..06, BR-ST-02..04 | F-ST-02/03 | LEVY_ENGINE, SM-01/02/03 | VX-020, VX-023 | DEV2 | — | FIN-01, FT-ST-03/05 | 3, 4 |
| EV-028 (Observed Aged Debtors) | FR-ST-27 | F-ST-15 | RPT-ST-01 | VX-070 | DEV2 | — | FIN-10, FT-ST-31 | 11 |
| EV-040 (Observed committee approval) | FR-ST-16/24, BR-ST-14/15 | F-ST-08, F-ST-12 | Approvals engine, SCR-156 | VX-010, VX-026, VX-065 | DEV1, DEV2, DEV4 | — | FT-ST-17/18, RBAC-N06/16 | 9 |
| EV-078 (Confirmed safeguarding before site) | FR-FM-12, BR-FM-07 | F-FM-09 | Compliance gate | VX-042 | DEV3 | — | FT-FM-13/14 | 16 |
| EV-086 (Confirmed resident-app integration) | FR-FM-06, FR-IN-05 | F-IN-05 | INT-05, WF-26 | VX-043, VX-062 | DEV3, DEV4 | — | INT-T-12/14 | 15, 18 |
| EV-114 (Confirmed partner source-backed AI) | FR-AI-04, BR-AI-03 | F-AI-04 | RAG, citation validator | VX-068 | DEV1 | — | AIT-05..08 | 14 |
| EV-007/008 (Confirmed open API) | FR-SH-13, NFR-11 | F-SH-10 | ADR-007, API core | VX-003, FX-13 | DEV1 | `20125bf` | API-IDEM-01..04, API-PAGE-01/02 (pass) | — |

The feature-level matrix (53 features × evidence, requirement, story, workflow, rule, entity, API, UI, permission, integration, test, demo) is Appendix I. Accepted gaps: F-SH-11 contextual help (no story or demo, Could priority) and F-IN-04 inbound e-voting (API-only parity endpoint).

---

## 32. Evidence register

96 evidence rows from 19 public Urbanise-owned sources (17 web pages, 2 PDFs). Nothing local was supplied; there was no authorized product access.

| Classification | Rows |
|---|---|
| Confirmed (79 plain + 3 announced/roadmap + 2 marketing/partner claims) | 84 |
| Observed (Community flyer screenshots W15, Aged Debtors sample W16) | 7 |
| Inferred | 1 row (EV-015), plus inferences recorded in C-03, C-07 and the domain model |
| Unknown | 2 rows (EV-016 internal architecture, EV-118 AI implementation), expanding to 26 unknown items (U-01..U-12, U-20..U-33) |
| Conflict | 2 rows (EV-011, EV-097); 11 conflict records C-01..C-11. Five remain open: C-01, C-04 and C-05 (Conflict) and C-08 and C-11 (Unknown) |
| **Total** | **96** |

Strongest evidence (Observed): the Aged Debtors report structure (EV-025, EV-028–EV-030) and Community app screens — fund-level financial summary, levy ledger with penalties, committee invoice approval (EV-038–EV-040). These are used directly as acceptance criteria (VX-065, VX-070).

How evidence affects the build:

| Evidence class | Affects requirements as | Affects architecture as | Affects implementation as |
|---|---|---|---|
| Confirmed | Must-have capability (with the source cited) | Never — capability only, not design | Feature built in our own way |
| Observed | Acceptance criterion (layout, fields) | Never | Output must reproduce the observed structure |
| Inferred | Labelled design assumption | Proposed design choice | Configurable where possible |
| Unknown | Configurable default + decision item | Proposed design, labelled | Default values flagged ⚖ or illustrative |
| Conflict | Recorded POC choice; evidence unchanged | Proposed choice (D-13) | Built per the recorded choice |

The register is summarised by source and classification in Appendix H; the full register with claims, confidence and mappings is `00-discovery/EVIDENCE_REGISTER.md`.

---

## 33. Glossary

Canonical terms are used in code, API and documents. Aliases are configurable UI labels per tenant or jurisdiction (`01-product/GLOSSARY.md`).

| Term | Meaning | Product | Module |
|---|---|---|---|
| Tenant | A customer organisation of the Vertex platform (management company or FM provider) | Shared | Tenancy |
| Scheme | Legal entity of lot owners (strata plan, owners corporation, body corporate, community title scheme) | Strata | Register |
| Building | Physical building (block) in a scheme | Strata | Register |
| Lot | Individually owned part of a scheme, with a unit entitlement | Strata | Register |
| Unit entitlement | Weight used to apportion levies (lot liability) | Strata | Levies |
| Owner / Ownership | Contact holding an ownership of a lot, with effective dates | Strata | Register |
| Occupier | Resident of a lot who is not necessarily an owner | Strata | Register |
| Committee member | Owner elected to the strata committee | Strata | Portal, approvals |
| Strata roll | Register of lots, owners and addresses for service | Strata | Register |
| Fund | Pool of money: Admin fund, Capital works (maintenance / sinking) fund | Strata | Ledger |
| Budget | Annual budget by fund and GL account (draft → proposed → approved) | Strata | Budgets |
| Levy | Periodic charge to a lot derived from the budget (contribution) | Strata | Levies |
| Levy schedule / levy run | Planned instalments / batch issue of levy notices for a period | Strata | Levies |
| CRN | Customer reference number on a notice, used to match bank receipts | Strata | Levies, banking |
| Sundry charge | Non-levy charge to a lot or debtor | Strata | Levies |
| Penalty | Interest charged on overdue levies | Strata | Arrears |
| Arrears level | Escalation step in debt recovery (debtor level L0–L3) | Strata | Arrears |
| Debt referral | Hand-off of a debt to a collection agency | Strata | Arrears |
| Trust account | Scheme bank account holding owners' money | Strata | Ledger, banking |
| Journal entry / ledger line | Double-entry posting; debits always equal credits | Strata | Ledger |
| Period / period close | Accounting month; once closed, no postings are accepted | Strata | Ledger |
| Unpresented transaction | Recorded but not yet cleared by the bank | Strata | Banking, reports |
| Reconciliation | Matching statement lines to the ledger; locked at zero difference | Strata | Banking |
| Supplier invoice | Bill from a supplier to a scheme (creditor invoice) | Strata | Payables |
| Budget remaining | Budget line − posted actuals − approved-unpaid commitments | Strata | Payables |
| Payment batch | Group of approved invoices paid to suppliers via the bank | Strata | Payables |
| Meeting / motion | AGM, EGM or committee meeting / item voted on (resolution) | Strata | Meetings |
| Campaign | Bulk communication to an audience | Strata | Comms |
| Wall | Community or committee notice board | Strata | Portal |
| Vertex Owner Portal | Owner, committee and occupier PWA (Vertex's own name; not "Community™") | Strata | Portal |
| Region | Grouping of FM properties | FM | Properties |
| Property | FM-managed site (facility, village, camp, service) | FM | Properties |
| Location | Node in a property's hierarchy (building, floor, room, zone) | FM | Properties |
| Asset | Maintainable equipment item | FM | Assets |
| Asset plan / lifecycle plan | 10-year replacement and CAPEX forecast | FM | Lifecycle |
| Maintenance plan (PPM) | Recurring planned-work definition (iCal RRULE) | FM | PPM |
| 52-week planner | Forward calendar of planned work and workload | FM | PPM |
| Service request | Inbound need from a requester (ticket) | FM, Strata | Service desk |
| Work order (WO) | Unit of maintenance work; "Job" is a configurable UI alias (C-06) | FM | Work orders |
| Assignment | Allocation of a WO to a technician or contractor (dispatch) | FM | Work orders |
| SLA | Response and resolution targets, measured in business time | FM | SLA |
| NTE | Not-to-exceed amount; above it the client must approve | FM | Approvals |
| Variation | Change to scope or cost requiring client approval | FM | Approvals |
| Compliance record | Supplier credential with expiry (insurance, licence, safeguarding check) | Shared | Suppliers |
| Assignment gate | Rule that blocks assigning a non-compliant contractor | Shared | Suppliers |
| Ops Centre | FM live operations dashboard | FM | Ops Centre |
| RLS | Postgres row-level security; enforces tenant isolation in the database | Platform | Database |
| Tenant transaction | Database transaction pinned to one tenant via `SET LOCAL app.tenant_id` | Platform | API core |
| Outbox | Table of events written in the same transaction as the change, then published | Platform | Async |
| Idempotency-Key | Header that makes a retried request safe (no duplicate write) | Platform | API core |
| Problem Details | RFC 9457 error format used by every API error | Platform | API core |
| AI gateway | Single entry point for AI, enforcing permissions, budget, audit and validation | Platform | AI |
| Action proposal | AI-suggested change that a human must confirm (expires in 15 min) | Platform | AI |
| RAG | Retrieval-augmented generation: answering from retrieved documents with citations | Platform | AI |
| PWA | Progressive web app, used instead of native mobile apps | Platform | Frontend |
| Demo Lite | The thin end-to-end slice built in Days 1–4 and validated on Day 5 | Delivery | — |
| ⚖ | Jurisdiction-sensitive rule needing SME validation | — | — |

---

## 34. Final master architecture (client view)

> **Proposed Vertex architecture** — our independent design, not Urbanise's.

```mermaid
flowchart TB
    USERS["USERS<br/>strata staff · owners & committees · FM staff · technicians & contractors · FM clients"]
    USERS --> WEBAPP["VERTEX WEB APPLICATIONS<br/>staff console · owner portal · field app · FM customer portal · pay link"]
    WEBAPP --> SEC["AUTHENTICATION · RBAC · TENANT CONTEXT<br/>Keycloak OIDC / SSO · 13 roles with scopes · tenant pinned per request"]
    SEC --> APIL["VERTEX API /api/v1<br/>errors · pagination · idempotency · locking · audit"]
    APIL --> STR["VERTEX STRATA<br/>register · budgets & levies · payments & bank rec<br/>trust ledger · arrears · invoices · portal · reports"]
    APIL --> FMX["VERTEX FM<br/>assets & lifecycle · PPM & planner · requests & work orders<br/>SLA · technicians · compliance gate · approvals · Ops Centre"]
    STR <--> SHARED["SHARED SERVICES<br/>suppliers & compliance · approvals · documents · notifications · search · tasks"]
    FMX <--> SHARED
    STR --> DATA["DATA LAYER<br/>one tenant transaction per request"]
    FMX --> DATA
    SHARED --> DATA
    DATA --> DB[("POSTGRESQL<br/>row-level security · balanced ledger · closed periods")]
    DATA --> AUDIT[("AUDIT & LOGS<br/>append-only · hash chain · scrubbed JSON logs")]
    DATA --> JOBS["BACKGROUND JOBS<br/>outbox · schedulers · notifications"]
    JOBS --> AIG["AI GATEWAY<br/>user permissions · citations · confirm-before-change"]
    JOBS --> INTEG["INTEGRATIONS<br/>ports & adapters · signed webhooks · retries"]
    AIG --> LLM["AI PROVIDER<br/>Anthropic Claude · or mock"]
    INTEG --> EXT["EXTERNAL SERVICES — mocked in the POC<br/>bank · payments · collections · resident apps · email/SMS · SSO"]
```

---

## 35. Final end-to-end operational flow

```mermaid
flowchart TB
    U["User"] --> L["Login (Keycloak · SSO · MFA)"]
    L --> D["Role-aware home"]
    D --> P{"Licensed product"}
    P -- Strata --> SM["Strata module<br/>e.g. levies, arrears, invoices"]
    P -- FM --> FMM["FM module<br/>e.g. triage, work orders, planner"]
    SM --> A["Create / view / update"]
    FMM --> A
    A --> FV["Frontend validation (Zod)"]
    FV --> API["API (JWT check)"]
    API --> AZ["Authorization (permission + scope)"]
    AZ --> TV["Tenant context (SET LOCAL app.tenant_id · RLS)"]
    TV --> BR["Business rules · state machine · idempotency"]
    BR --> DB[("Database transaction<br/>domain rows + ledger + audit + outbox")]
    DB --> BG["Background processing<br/>notifications · AI indexing · integrations · schedulers"]
    DB --> R["Result (JSON · ETag · X-Request-Id)<br/>or Problem error"]
    BG --> N["Notification · webhook · email"]
    R --> FE["Frontend updates"]
    N --> U
    FE --> U
```

---

## 36. Client demo flow (Day 5, Mon 30 Nov 2026, about 40 minutes)

Narration rule: *"Urbanise publicly describes X; this is our independent implementation."* Never claim knowledge of Urbanise internals. Only Demo Lite steps are shown; everything else is presented as Future.

```mermaid
flowchart LR
    D1["Demo 1 — Platform<br/>SSO login · role-aware dashboard · tenant context"] --> D2["Demo 2 — Vertex Strata<br/>budget → levy → owner pays → bank rec → arrears → committee approval → Aged Debtors"]
    D2 --> D3["Demo 3 — Vertex FM<br/>resident request → triage → compliance gate → technician completes with photo → variation approval → planner & CAPEX"]
    D3 --> D4["Demo 4 — AI<br/>questions with citations · confirmed task · refusal of out-of-scope data"]
    D4 --> D5["Demo 5 — Integration<br/>mock payments · bank · collections · resident app round trip · Mailpit"]
    D5 --> D6["Demo 6 — Validation<br/>audit trail · tenant isolation · test results · go/no-go"]
```

| Demo | Step | Persona | What the client sees | Evidence reflected | Built by |
|---|---|---|---|---|---|
| **1 Platform** | 1 | Maya (strata manager) | SSO login → Strata dashboard KPIs | EV-006, EV-031, EV-059 | VX-004, VX-060, VX-070 |
| **2 Strata** | 2 | Maya | Harbour View: lots, owners, funds, ledger | EV-029, EV-038 | VX-021, VX-022, VX-063 |
| | 3 | Sam (accountant) | Garden Terrace budget → levy preview → approve | EV-020 | VX-020, VX-023 |
| | 4 | Sam | Levy run → notices with pay link (Mailpit) | EV-021, EV-050 | VX-023, VX-009 |
| | 5 | Owner (phone) | Pay via link (mock) → portal ledger updates | EV-034, EV-039, EV-050 | VX-024, VX-065 |
| | 6 | Sam | Bank statement import → auto-match → lock | EV-042, EV-051 | VX-024, VX-063 |
| | 7 | Maya | Arrears L1–L3 → refer lot 11 to collections (mock) | EV-024–EV-026 | VX-025 |
| | 8–10 | Sam → committee (phone) | Invoice coded → committee approves with budget remaining → payment batch (mock bank) | EV-040, EV-052 | VX-026, VX-010, VX-065 |
| | 11 | Maya | Aged Debtors PDF in the observed layout | EV-028 | VX-070 |
| **4 AI** | 14 | Maya | "Which Harbour View lots are at level 2?" and "What do the by-laws say about pets?" → confirm a task | EV-110, EV-113, EV-114 (POC design) | VX-066, VX-068, VX-069 |
| **3 FM / 5 Integration** | 15 | Resident (mock app) | Submit a leaking-tap request with photo | EV-086 | VX-043, VX-062 |
| | 16 | Carl (coordinator) | Ops Centre → triage P2 (warranty flag) → non-compliant contractor blocked → assign technician | EV-071, EV-078, EV-091 | VX-043, VX-042, VX-046, VX-064 |
| | 17 | Tom (technician, phone) | Accept → check-in → photo → complete (offline if stable) | EV-081, EV-085 | VX-064 |
| | 18 | Resident app | Sees completion, photo and timestamp | EV-086 | VX-043 |
| | 19 | Client manager | Approves a variation above NTE | EV-090 | VX-045 |
| | 20 | Fiona (FM manager) | 52-week planner; 10-year CAPEX plan | EV-073, EV-075 | VX-044, VX-047 |
| **6 Validation** | 23 | Admin | Audit trail; a tenant T2 user cannot see T1 | EV-013 | VX-006, VX-007 |
| | — | Team | Validation results: security, FIN, FM, AI evals, E2E; Release Readiness / Demo Gate | — | VX-090..099 |

Error paths shown live: duplicate invoice → 409; non-compliant assignment → 422; out-of-scope record → 404; AI refusing out-of-scope data.

Fallbacks: mock-llm scripted answers if D-15 is unresolved; presenter laptop if D-16 is unresolved; online technician flow if offline sync is unstable.

Not shown (Future): community wall (2a), procurement (7a), AGM and voting (12), campaigns (13), AI email drafts (14a), inspections (20a), CRM (20b), full analytics (21), import wizard (Appendix A of the demo script).

---

## 37. Reconciliation findings

This document was reconciled against the 121 source documents, the Plane package and the code. These are the contradictions, outdated statements and gaps found. Source evidence was not edited.

| # | Finding | Where | Resolution in this document |
|---|---|---|---|
| 1 | Build plan size: 14 slices ≈ 26 team-weeks vs a 5-day POC | `15-build/BUILD_ORDER.md` vs Plane | Not a contradiction: `16-plane/PROJECT_MODEL.md` §4 explains the Demo Lite subset. Both are shown (§1, §23, §28) |
| 2 | Implementation status "0%, nothing built" | `16-plane/README.md`, page 05 | Outdated. VX-001..003 are implemented locally and In Progress (§30) |
| 3 | Strata, FM and frontend shown as "In Progress" in the brief's status table | Brief for this document | Not supported by Plane: they are Todo/Backlog. Shown as Planned (§30) |
| 4 | Developer ownership of the database and notifications | Brief vs Plane lanes | Plane followed (DB = DEV2, notifications = DEV1); noted in §22 |
| 5 | Tech versions: NestJS 10, Keycloak 25, MinIO | `05-architecture/SYSTEM_ARCHITECTURE.md` vs repo | Implemented with NestJS 11, Keycloak 26.1, SeaweedFS; deviations recorded in the README and §5.3 |
| 6 | RLS policy `current_setting('app.tenant_id')::uuid` errors on an empty setting | `04-shared-platform/TENANCY.md`, `09-ai/RAG_ARCHITECTURE.md` | Implemented with `NULLIF` via `platform.current_tenant_id()`; RAG SQL must use it (§14.2) |
| 7 | Strict RLS hides NULL-tenant rows (outbox, global templates) | Found in VX-002 | New risk R-22; design in VX-006/VX-009 (§14.4) |
| 8 | Lifecycle condition 5: WF-22 says "−50% remaining life"; BR-FM-12 and ASSET_LIFECYCLE say −60% (factor 0.4) | `01-product/WORKFLOW_CATALOG.md` WF-22 vs `02-requirements/BUSINESS_RULES.md` | BR-FM-12 / ASSET_LIFECYCLE used (factor 0.4); WF-22 wording should be corrected — **confirmation required** |
| 9 | CI documented with contract, traceability, Semgrep, Playwright, AI-eval jobs | `13-devops/CI_CD.md` vs `ci.yml` | Current `ci.yml` has 4 jobs; the rest arrive with later items (§20.2) |
| 10 | No GitHub remote | Repo | New risk R-21; blocks Done for every item (§27) |
| 11 | OpenAPI specifies 45 of ~190 operations | `07-api/OPENAPI.yaml` | Known and accepted; enforced per slice; FX-14 (§13) |
| 12 | Missing Idempotency-Key or If-Match: the docs name no error code | `07-api/IDEMPOTENCY.md`, `ERROR_MODEL.md` | Implemented as 400 `MALFORMED_REQUEST` with field errors — **confirmation required** |
| 13 | "Contracts" (FM contract management) appeared in the original planning prompt but is not defined in the docs | `16-plane/PROJECT_MODEL.md` §1 | Not included; **not yet defined — confirmation required** |
| 14 | Risk probability and impact not graded in the sources | `16-plane/pages/04` | Working grades added, labelled as such (§27) |
| 15 | Commercial outcomes (pricing, adoption, revenue) | Not in any source | **Not yet defined — confirmation required** (§2.4) |
| 16 | Data dictionary `COMMENT ON` generation | `13-devops/MIGRATIONS.md` | Not done yet (§14.4) |
| 17 | Demo step 23 shows the audit trail, but no Plane item builds the audit-log screen SCR-004 or the `/audit-events` API; VX-006 builds only the writer | `16-plane/pages/07`, `backlog.json` | Gap. Add it to an existing Day 4 item (for example VX-063) or show audit rows another way — **confirmation required** |

---

## 38. Quality audit

| Audit | Check | Result |
|---|---|---|
| Source | Existing generated document (the 7 Plane pages and the Plane README) read completely | ✔ |
| Source | All 121 source documents read; large data files (SCHEMA.sql, OPENAPI.yaml, evidence and web registers, screen inventory) read through their structure and generated into appendices | ✔ |
| Source | Contradictions and missing information identified | ✔ §37 |
| Product | Vertex Strata, Vertex FM and the shared platform explained, with boundaries | ✔ §3, §8, §9 |
| Architecture | System context, component, domain, data, API, security, AI and integration architecture | ✔ §4–§7, §13–§17 |
| Engineering | Database, backend, frontend, APIs, CI/CD, testing, E2E, deployment and demo | ✔ §10, §13, §14, §20, §21 |
| Project | Developers, Plane, dependencies, critical path, decisions, risks, status, Day 5 | ✔ §22–§30 |
| Traceability | Evidence → requirement → feature → architecture → Plane → developer → implementation → test → validation → demo | ✔ §31, Appendix I |
| Labelling | Confirmed / Observed / Inferred / Proposed / Unknown visible; no Urbanise internals claimed; documentation status separate from implementation status | ✔ |
| Client | Could a client understand what we are building? §1–§3 and §36. Could a technical lead understand the architecture? §4–§7, §13–§18. Could a developer see what to build? §22–§25 and Appendix N. Could QA see what to test? §21 and Appendix N. Could the team run the Day 5 demo from this document? §21.2 and §36 | ✔ |

Remaining limitations of this document: it consolidates rather than replaces the source documents (detailed specifications stay in `docs/00`–`docs/15`); 22 of the requested diagram types are included as Mermaid, which renders on GitHub, in most Markdown viewers and in the published HTML version.
