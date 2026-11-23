# Vertex Strata + Vertex FM

## Product, Solution Architecture & Engineering Specification

| | |
|---|---|
| **Project** | Vertex Strata + Vertex FM — independent proof of concept (POC) |
| **Document** | Product, Solution Architecture & Engineering Specification (master document) |
| **Version** | 1.0 |
| **Date** | 23 November 2026 |
| **Prepared for** | Project Stakeholders |
| **Prepared by** | Vertex POC project team (solution architecture, product and engineering) |
| **Status** | **Draft for client review.** Documentation is complete; implementation has started (3 of 39 build items in progress, none Done). |

> **Independence statement.** Vertex Strata and Vertex FM are an independent proof of concept modelled on capabilities that Urbanise *publicly* describes for its Strata and FM products. No Urbanise code, private API, internal design, credentials or customer data was used. Where this document says what Urbanise does, it cites public evidence (`EV-###`). Every architecture and implementation choice is **our proposed design**, not a description of how Urbanise builds its products.

---

## Document control

| Field | Value |
|---|---|
| Document | Vertex Strata + Vertex FM — Product, Solution Architecture & Engineering Specification |
| Version | 1.0 |
| Status | Draft for client review |
| Date | 23 November 2026 |
| Source | The 121-document POC package in `docs/00`–`docs/15` and `docs/README.md`; the Plane execution package and its 7 published pages in `docs/16-plane`; the Plane project "Vertex Strata - Vertex FM" (live states read 23 Nov 2026); the implementation repository (commits `4eeac95`, `380ad18`, `20125bf`) |
| Scope | Vertex Strata + Vertex FM POC: full documented product scope, the 5-day "Demo Lite" build, and post-Day-5 scope |
| Supersedes | Nothing. This is the first consolidated master document. It does not replace the source documents, which remain the detailed reference. |

### Version history

| Version | Date | Change | Author |
|---|---|---|---|
| 1.0 | 23 Nov 2026 | First consolidated master document, reconciled against the 121 source documents, the Plane backlog and the current implementation state | Vertex POC project team |

### How to read this document

| Reader | Start with |
|---|---|
| Client / stakeholder | §1 Executive summary, §2 Business context, §3 Product overview, §34 Master architecture, §36 Client demo flow, §30 Current status |
| Solution architect / technical lead | §4–§7 Architecture and domain, §13–§18 API, database, security, AI, integrations, background services, §37 Reconciliation findings |
| Product owner | §3, §8–§9 Strata and FM, §12 Workflows, §26 Decisions, §28 Scope |
| Developer | §6 Components, §13–§14 API and database, §22–§25 Responsibilities, plan, backlog and critical path, Appendix N |
| QA lead | §21 Testing, §36 Demo validation, Appendix N acceptance criteria |
| Project manager | §22–§30 Responsibilities, plan, backlog, critical path, decisions, risks, scope, readiness and status |

### Contents

- **Part 1 — Product.** 1 Executive summary · 2 Business and product context · 3 Product overview
- **Part 2 — Architecture.** 4 System context · 5 System architecture · 6 Component architecture · 7 Domain architecture
- **Part 3 — Products in detail.** 8 Vertex Strata · 9 Vertex FM · 10 Screens and UI · 11 User journeys · 12 End-to-end workflows
- **Part 4 — Engineering.** 13 API · 14 Database · 15 Security · 16 AI · 17 Integrations · 18 Background services · 19 Reporting · 20 DevOps and CI/CD · 21 Testing
- **Part 5 — Delivery.** 22 Developer responsibilities · 23 Implementation plan · 24 Plane backlog · 25 Critical path · 26 Decisions · 27 Risks · 28 Scope · 29 Build readiness · 30 Current status
- **Part 6 — Assurance.** 31 Traceability · 32 Evidence register · 33 Glossary · 34 Master architecture · 35 End-to-end flow · 36 Client demo flow · 37 Reconciliation findings · 38 Quality audit
- **Appendices.** A Requirements matrix · B Functional and non-functional requirements · C Business rules · D Workflow inventory · E Screen inventory · F API inventory · G Database entity inventory · H Evidence register · I Traceability matrix · J Decision register · K Risk register · L Plane backlog · M Developer allocation · N Acceptance criteria · O Future scope · P Open questions

### Evidence and status language

Every statement about the products carries one of these labels. They come from the evidence register (`docs/00-discovery/EVIDENCE_REGISTER.md`) and are used the same way throughout.

| Label | Meaning |
|---|---|
| **Confirmed** | Urbanise publicly states the capability (website, partner microsite, case study). This establishes *that* a capability is claimed, not *how* it is built. |
| **Observed** | Visible in a public product screenshot or sample output (the Community flyer W15 and the sample Aged Debtors report W16). |
| **Inferred** | Reasoned from evidence; not stated anywhere. |
| **Proposed** | Our independent Vertex design decision. Never a claim about Urbanise. |
| **Unknown** | Public evidence does not establish it. |
| **Conflict** | Public sources disagree (C-01..C-11). Evidence is never edited to resolve a conflict. |
| ⚖ | Jurisdiction-sensitive rule. A configurable default that needs subject-matter-expert (SME) validation before production. Not legal or financial advice. |

Delivery status uses a separate vocabulary, so documentation status is never confused with implementation status:

| Status | Meaning |
|---|---|
| **Complete** | Documentation exists and has been cross-checked. Says nothing about code. |
| **Implemented locally** | Code exists and its tests pass on a developer machine, but it has not been through a pull request and CI. |
| **In Progress** | Work has started (Plane state In Progress). |
| **Planned** | Scheduled in a Day 1–5 cycle (Plane state Todo or Backlog). |
| **Future** | Post-Day-5 (Plane items `FX-*`, backlog items `BL-*`). |
| **Pending Decision** / **Blocked** | Waiting on a decision item `D-*`, or on an external dependency. |
| **Done** | Only with evidence: a merged pull request with passing CI, or a Day 5 validation record. **No work item is Done today.** |

Where information is missing this document says **"Not yet defined — confirmation required."** It never fills a gap with invented detail.

---

## 1. Executive summary

**What we are building.** Vertex is a multi-tenant, cloud-ready software platform with two products on a shared core:

- **Vertex Strata** helps strata (owners-corporation / body-corporate) managers run schemes: the owners register, budgets and levies, owner payments, bank reconciliation, a per-scheme trust ledger, arrears and debt recovery, supplier invoices with committee approval, meetings and voting, communications, and an owner and committee portal.
- **Vertex FM** helps facilities-management providers and asset owners run maintenance: properties and assets, 10-year lifecycle plans, planned maintenance with a 52-week planner, a service desk, work orders with SLAs, a technician mobile app, contractor compliance gating, client approvals, an operations centre and analytics.
- **The shared platform** provides tenancy, sign-in and single sign-on, role-based access, documents, notifications, an immutable audit trail, search, tasks, imports, a public API with webhooks, and an AI assistant with source citations.

**Why.** The project is a proof of concept. It shows that the capabilities Urbanise publicly describes for strata and FM (96 public evidence rows from 19 public sources) can be delivered as one coherent, secure, multi-tenant product with an independent design. It also produces a reusable architecture, data model and delivery backlog.

**Who it serves.** 13 roles across platform staff, strata staff (managers, accountants), owners, committee members and occupiers, FM staff (managers, coordinators, technicians), contractors, FM clients and auditors (§3.3).

**How it is built (proposed).** A modular monolith in TypeScript: a NestJS API and background worker from one codebase, PostgreSQL 16 with row-level security for tenant isolation, Redis-backed job queues, an S3-compatible document store, Keycloak for identity, React web apps and progressive web apps (PWAs) instead of native apps, an AI gateway over Anthropic Claude, and mock providers for every external partner (bank, payments, collections, resident apps, SMS, LLM).

**How it is delivered.** The full documented scope is about 26 team-weeks of work (`15-build/BUILD_ORDER.md`). The POC compresses this into a **thin end-to-end slice ("Demo Lite") over 4 build days with 4 developers, plus 1 validation and demo day** (Tue 24 Nov – Mon 30 Nov 2026). Everything outside Demo Lite is explicitly Future scope in Plane.

**Where it stands today (23 Nov 2026).**

| Area | Status |
|---|---|
| Research, requirements, architecture, UX, test and delivery documentation | **Complete** — 121 documents, readiness score **82/100 — Conditionally Ready** |
| Plane backlog | **Complete** — 24 epics, 87 work items, 134 dependencies, 5 cycles, 7 pages |
| Implementation | **Started.** VX-001 (monorepo and CI), VX-002 (database baseline with row-level security) and VX-003 (API core) are implemented and committed locally, each with passing local tests. They are In Progress in Plane: there is no GitHub remote yet, so no pull request or CI run exists. The other 36 Day 1–4 build items have not started. |
| Blocking decisions | D-15 (AI provider approval and keys, needed Day 3) and D-16 (demo hosting, needed Day 4), each with a fallback |

**Expected outcome on Day 5.** A stakeholder demo of about 40 minutes that walks through a Strata money cycle (budget → levy → owner payment → bank reconciliation → arrears → committee invoice approval → Aged Debtors report), an FM service cycle (resident request → triage → compliance gate → technician completion with photo → client variation approval → 52-week planner and 10-year CAPEX), the AI assistant answering with citations, and proof of tenant isolation and audit. It ends with a recorded go/no-go decision (VX-099). Day 5 is a **validation and demo gate, not user acceptance testing (UAT)**; UAT is a separate 2-week activity afterwards.

---

## 2. Business and product context

### 2.1 Strata management context

In Australia and New Zealand, apartment and townhouse complexes are owned as **schemes** (strata plans, owners corporations, bodies corporate, community title schemes). Each scheme is a legal entity of lot owners, usually managed by a professional strata manager who looks after many schemes. Public evidence shows the core work (all **Confirmed** unless marked):

| Process area | What managers must do | Evidence |
|---|---|---|
| Register | Keep the strata roll of lots, owners, occupiers and entitlements | EV-029, EV-056 |
| Budgets and levies | Set an annual budget per fund (admin and capital works) and raise levies from it automatically | EV-020, EV-021, EV-038 |
| Collections | Take owner payments (including pay-now links), reconcile bank statements, chase arrears through escalating levels and hand off to debt collectors | EV-024–EV-026, EV-042, EV-050, EV-051 |
| Trust accounting | Run integrated trust accounting with automated bank reconciliation | EV-042, EV-043 |
| Payables | Process supplier invoices with online and committee approvals, and pay from the platform | EV-040, EV-044, EV-052 |
| Governance | Run meetings and digital voting, communicate with owners, and maintain insurance and compliance | EV-045–EV-047, EV-054, EV-055 |
| Owner experience | Give owners and committees a portal and app showing balances, documents, requests and approvals | EV-032–EV-040 (screens **Observed**) |
| Reporting | Send scheduled reports such as monthly aged debtors | EV-027, EV-028 (layout **Observed**) |

### 2.2 Facilities management context

FM providers and asset owners (public examples include aged care, education, retirement living and government) maintain many sites for clients. The public evidence describes (all **Confirmed**):

| Process area | What FM teams must do | Evidence |
|---|---|---|
| Asset knowledge | Keep an asset register with photos, GPS and warranty, and 10-year lifecycle and CAPEX plans | EV-072, EV-073, EV-088, EV-091 |
| Planned work | Run planned and preventive maintenance with a 52-week planner and statutory compliance schedules | EV-075, EV-076 |
| Reactive work | Take requests from a helpdesk, customer portal and resident apps; triage, assign and complete work orders with photo evidence | EV-083–EV-087 |
| Performance | Meet SLAs and monitor an operations centre | EV-071, EV-098 |
| Workforce and contractors | Equip in-house technicians and contractors with mobile apps; block non-compliant contractors from site | EV-077, EV-078, EV-081, EV-082 |
| Client relationship | Get client approval for quotes and variations; give clients self-serve reporting | EV-089, EV-090 |
| Insight | Analyse costs, supplier performance and asset failures | EV-079 |

### 2.3 Operational challenges the POC addresses

These are drawn from the documented requirements, not from external market claims.

| Challenge | How Vertex responds | Requirement |
|---|---|---|
| Money must never be lost or mis-posted | Double-entry ledger per scheme, enforced in the database; integer cents; balanced-entry and closed-period triggers | NFR-10, BR-ST-12, ADR-003/004 |
| Many clients share one platform | Every record carries a tenant; isolation is enforced in the API **and** by Postgres row-level security | FR-SH-02, NFR-06, ADR-002 |
| Owners and committees see different things | Scoped roles: owners see only their lots, committees their scheme's financials, occupiers no financials | BR-ST-20, RBAC matrix |
| Contractors arriving on site without valid insurance or safeguarding checks | Hard assignment gate on supplier compliance | BR-FM-07, BR-SUP-01 |
| Duplicate payments and retried requests | Idempotency keys on every money-moving request | NFR-11 |
| AI that might leak data or act on its own | AI acts only with the user's permissions, cites sources, and needs human confirmation for every change | BR-AI-01..04, ADR-010/011 |

### 2.4 Expected business outcomes

The POC is not a commercial product launch. Its documented outcomes are:

1. A working, demonstrable slice through every layer (UI → API → rules → database → background jobs → AI → integrations), validated on Day 5.
2. Evidence that the hard parts work: tenant isolation, ledger integrity, compliance gating, AI authorization.
3. A traceable backlog and architecture that can be carried forward after Day 5 (Future scope, UAT, production hardening).

Commercial outcomes (revenue, customer adoption, pricing) are **not yet defined — confirmation required**.

---

## 3. Product overview

### 3.1 Vertex Strata and Vertex FM at a glance

| Area | Vertex Strata | Vertex FM |
|---|---|---|
| **Purpose** | Run strata schemes: register, money, governance and the owner experience | Run facilities maintenance: assets, planned and reactive work, SLAs, contractors and clients |
| **Primary users** | strata_manager, strata_accountant, owner, committee_member, occupier (plus contractor, auditor) | fm_manager, fm_coordinator, technician, contractor, fm_client (plus auditor) |
| **Main domains** | Register, budgets and funds, levies, receipts and banking, arrears, trust ledger, payables, procurement, meetings and voting, comms, owner portal, insurance and compliance, reporting | Regions and properties, locations, assets and lifecycle, PPM and planner, service desk, work orders, SLA, workforce, client approvals, compliance and inspections, Ops Centre, analytics, CRM |
| **Main workflows** | WF-03–WF-14, WF-27 | WF-15–WF-22 |
| **Core entities** | Scheme, Building, Lot, Ownership, Fund, Budget, LevySchedule, Charge, Payment, BankTransaction, JournalEntry, LedgerLine, ArrearsCase, SupplierInvoice, Meeting, Motion | Region, Property, Location, Asset, AssetPlan, MaintenancePlan, ServiceRequest, WorkOrder, Assignment, SLAPolicy, Inspection |
| **Shared with the other product** | Suppliers and compliance, approvals engine, service requests (a Strata request can be escalated to an FM work order) | Same |
| **Major integrations (all mocked in the POC)** | Bank statements and payables (INT-01), pay-now payments (INT-02), debt collection (INT-03), external e-voting results (INT-04), email/SMS (INT-06) | Resident apps (INT-05), email/SMS (INT-06) |
| **AI opportunities** | Q&A over schemes, lots, arrears and invoices; by-law Q&A with citations; email drafts; invoice extraction; quote comparison | Q&A over work orders and SLA risk; asset history; supplier compliance; triage suggestions |
| **Reporting** | Aged Debtors (layout **Observed**), dashboard KPIs, trial balance, I&E, balance sheet, levy register, statements (12 reports, 10 KPIs) | Ops Centre, SLA, PPM compliance, CAPEX, supplier performance, cost analytics (7 reports, 13 KPIs) |
| **Current POC scope (Demo Lite)** | Register → ledger → budget/levies → payments/bank rec → arrears → invoices with committee approval → Aged Debtors → owner portal | Assets → suppliers/compliance gate → requests/WOs/SLA → PPM/planner → client approvals → Ops Centre/basic analytics → lifecycle plan → technician PWA |
| **Future (post-Day-5)** | Meetings and voting, campaigns, wall, insurance register, procurement/quotes, scheduled reports and the full report set | Inspections, CRM, dispatch board, full analytics and client self-serve reports |

### 3.2 Product relationship (proposed Vertex structure)

```mermaid
flowchart TB
    PLATFORM["Vertex Shared Platform<br/>tenancy · identity/SSO · RBAC · documents · notifications<br/>audit · search · tasks · imports · API/webhooks · AI gateway"]
    COMMON["Common services<br/>suppliers & compliance · approvals engine · service requests"]
    STRATA["Vertex Strata"]
    FM["Vertex FM"]

    PLATFORM --> STRATA
    PLATFORM --> FM
    STRATA <--> COMMON
    FM <--> COMMON

    STRATA --- S1["Register<br/>schemes · buildings · lots · owners"]
    STRATA --- S2["Money<br/>budgets · levies · receipts · bank rec · trust ledger"]
    STRATA --- S3["Recovery & payables<br/>arrears · invoices · procurement"]
    STRATA --- S4["Governance & portal<br/>meetings · comms · owner portal · insurance"]

    FM --- F1["Asset base<br/>properties · locations · assets · lifecycle"]
    FM --- F2["Work<br/>PPM · requests · work orders · SLA"]
    FM --- F3["People<br/>technicians · contractors · clients"]
    FM --- F4["Insight<br/>Ops Centre · analytics · CRM"]
```

Cross-product rules (all **Proposed**, `01-product/PRODUCT_MODEL.md`):

- A tenant may license Strata, FM or both (`tenant.products[]`). Menus appear only for licensed products.
- Suppliers and their compliance records are tenant-level and shared by both products, so there is one compliance truth (ADR-015).
- A Strata owner's service request can be **escalated** into an FM work order when the tenant has FM (event `strata.service_request.created`).
- Modules talk through service interfaces and outbox events. Strata and FM never write each other's tables.

### 3.3 Users and roles

13 system roles (`01-product/PERSONAS.md`, `04-shared-platform/RBAC.md`). Custom roles are Future (BL-08).

| Role | Persona | Product | Goals | Evidence |
|---|---|---|---|---|
| platform_admin | Vertex support "super user" | Both | Create tenants, run imports, support | EV-009 |
| tenant_admin | Management-company administrator | Both | Users, roles, branding, SSO, settings | Inferred |
| strata_manager | Strata / OC manager | Strata | Run schemes, meetings, comms, arrears | EV-032, EV-045 |
| strata_accountant | Accounts officer / trust accountant | Strata | Levies, receipts, bank rec, creditors, GL | EV-042, EV-043 |
| owner | Lot owner | Strata | See balance, pay levies, documents, requests, vote | EV-034–EV-037 |
| committee_member | Owner on the committee | Strata | Owner capabilities plus scheme financials and invoice approvals | EV-032, EV-040 |
| occupier | Resident who is not necessarily an owner | Strata | Notices, requests, wall | EV-047 |
| fm_manager | Facilities / contract manager | FM | Ops Centre, SLAs, assets, plans, suppliers | EV-071 |
| fm_coordinator | Helpdesk / dispatcher | FM | Triage requests, assign, chase | EV-085 |
| technician | In-house field technician | FM | Do jobs on mobile, capture evidence | EV-081 |
| contractor | External supplier user | Both | Accept jobs, upload compliance, submit quotes and invoices | EV-082 |
| fm_client | Client site manager or resident requester | FM | Raise and track requests, approve variations, view reports | EV-084, EV-090 |
| auditor | Internal or external auditor (read-only) | Both | Read ledgers and the audit log | Inferred |

### 3.4 Applications

| Application | URL | Users | Product |
|---|---|---|---|
| Staff console | `/app` | Tenant staff | Strata and/or FM by license |
| Owner portal (PWA) | `/portal` | Owners, committee, occupiers | Strata |
| Field app (PWA) | `/field` | Technicians, contractors | FM (plus strata work orders for contractors) |
| FM customer portal | `/fm-portal` | fm_client | FM |
| Public pay link | `/pay/{token}` | Owners (no login, signed token) | Strata |

The owner portal is called the **Vertex Owner Portal**. Urbanise's trademark "Community™" is not used anywhere in the product (non-goal, `00-discovery/PRODUCT_SCOPE.md`).

## 4. System context — proposed Vertex architecture

> **Proposed Vertex architecture.** Urbanise's internal architecture is **Unknown** (EV-016). The only public facts are cloud hosting on AWS, browser access, ISO 27001 certification and an open API (EV-001, EV-002, EV-007). Everything in §4–§6 is our own design (`05-architecture/`).

```mermaid
flowchart LR
    subgraph People
        STAFF["Strata & FM staff"]
        OWN["Owners · committee · occupiers"]
        FIELD["Technicians · contractors"]
        CLIENT["FM clients · residents"]
    end

    subgraph Vertex["Vertex platform (proposed)"]
        WEB["Web apps & PWAs<br/>/app · /portal · /field · /fm-portal · /pay"]
        API["Vertex API + worker"]
        DATA[("PostgreSQL · Redis · object store")]
    end

    IDP["Identity<br/>Keycloak → Microsoft Entra ID (SSO)"]
    AI["LLM provider<br/>Anthropic Claude · or mock-llm"]
    subgraph External["External services — all mocked in the POC"]
        BANK["Bank statements & payables"]
        PAY["Payment provider (pay-now)"]
        COLL["Debt collection agency"]
        RES["Resident apps"]
        VOTE["External e-voting (results in)"]
        MSG["Email (SMTP / Mailpit) · SMS"]
    end

    STAFF --> WEB
    OWN --> WEB
    FIELD --> WEB
    CLIENT --> WEB
    WEB -->|OIDC PKCE| IDP
    WEB -->|HTTPS · JWT| API
    API --> DATA
    API -->|JWKS · token validation| IDP
    API -->|AI gateway, egress allow-list| AI
    API <--> BANK
    API <--> PAY
    API <--> COLL
    API <--> RES
    VOTE --> API
    API --> MSG
```

| External party | Direction | POC implementation | Real-world counterpart (public evidence) |
|---|---|---|---|
| Bank (statements, payables) | Both | mock-bank | Macquarie, NAB (EV-023, EV-049–EV-052) |
| Payment provider | Both | mock-payments | NAB pay-now (EV-050); rails **Unknown** (C-08) |
| Debt collection | Both | mock-collections | LevyCollect (EV-026) |
| Resident apps | Both | mock-resident-app | Conpago, MyVillage (EV-086, EV-087) |
| E-voting | Inbound | Inbound results API only | StrataVote (EV-045, EV-046) |
| Email / SMS | Outbound | Mailpit / mock-sms | Owner-preferred channel (EV-022) |
| SSO identity provider | Inbound | Keycloak (optionally brokering Entra ID) | Azure AD SSO (EV-006) |
| LLM / embeddings | Outbound | Anthropic Claude via gateway, or mock-llm | Urbanise AI model **Unknown** (EV-118) |

---

## 5. Complete system architecture

### 5.1 Layered view (proposed)

```mermaid
flowchart TB
    U["Users"] --> FE["Web application & PWAs<br/>React 18 · Vite · TanStack · Radix/Tailwind"]
    FE --> PROXY["Reverse proxy · TLS"]
    PROXY --> AUTH["Authentication<br/>JWT validation (Keycloak OIDC)"]
    AUTH --> TEN["Tenant context<br/>tid claim → request principal"]
    TEN --> AUTHZ["Authorization<br/>route permission guard → service scope check"]
    AUTHZ --> APIL["API layer /api/v1<br/>Problem errors · cursor pagination · Idempotency-Key · If-Match"]
    APIL --> DOM["Domain services"]
    DOM --> STR["Vertex Strata modules"]
    DOM --> FMM["Vertex FM modules"]
    DOM --> CMN["Common · platform · AI gateway"]
    STR --> DL["Data layer<br/>tenant transaction: SET LOCAL app.tenant_id · scoped repositories"]
    FMM --> DL
    CMN --> DL
    DL --> DB[("PostgreSQL 16<br/>RLS · triggers · pgvector · pg_trgm · ltree")]
    DL --> OUT["Transactional outbox"]
    OUT --> W["Worker · BullMQ on Redis<br/>schedulers · consumers · notifications"]
    W --> AIP["LLM provider / mock"]
    W --> INT["Integration adapters → mocks"]
    W --> NOTI["Email · SMS · in-app"]
```

### 5.2 Deployment view (proposed, local and demo)

```mermaid
flowchart LR
    subgraph Browser
        SPA["Staff SPA /app"]
        PWA["PWAs /portal /field /fm-portal"]
    end
    subgraph Host["docker compose — laptop or single VM (demo, D-16)"]
        RP["Reverse proxy (TLS)"]
        WEBC["web (static Vite build)"]
        APIC["api (Node 22 · NestJS 11 on Fastify)"]
        WRK["worker (same image, ROLE=worker)"]
        PG[("pgvector/pg16")]
        RD[("Redis 7.4")]
        S3[("SeaweedFS (S3 API)")]
        KC["Keycloak 26.1 (realm vertex)"]
        MP["Mailpit"]
        AV["ClamAV"]
        MK["mocks :4010<br/>bank · payments · collections · resident-app · sms · llm"]
    end
    SPA --> RP
    PWA --> RP
    RP --> WEBC
    RP --> APIC
    APIC --> PG
    APIC --> RD
    APIC --> S3
    APIC --> KC
    WRK --> PG
    WRK --> RD
    WRK --> MP
    WRK --> MK
    APIC --> AV
```

A cloud reference deployment (ALB → ECS Fargate for web, api, worker and Keycloak; RDS PostgreSQL with pgvector; ElastiCache; S3 with SSE-KMS; Secrets Manager) is documented in `13-devops/DEPLOYMENT.md`. It is **Future** (FX-17). The Day 5 demo runs on compose: a VM if D-16 is decided, otherwise the presenter's laptop.

### 5.3 Technology choices (proposed, with implementation notes)

| Layer | Documented choice | Implemented so far | Note |
|---|---|---|---|
| Language | TypeScript 5 strict, end to end | TypeScript 5.9 | — |
| API | NestJS 10 on Fastify | **NestJS 11** on Fastify 5 | Deviation recorded in the root README: current supported major, same Fastify adapter and DI model |
| SQL | Kysely + SQL migrations (node-pg-migrate) | Kysely 0.27 (untyped for now) + node-pg-migrate 7.9 | Generated DB types not yet added |
| Database | PostgreSQL 16 + pgvector + pg_trgm (+ ltree, citext, pgcrypto) | pgvector/pgvector:0.8.0-pg16 | — |
| Queue | BullMQ on Redis 7 | Redis 7.4 running; BullMQ arrives with VX-006 | — |
| Object store | MinIO (S3 API) | **SeaweedFS 3.80** (S3 API) | Deviation: MinIO images can no longer be pulled anonymously. Apps use only the S3 API (ADR-012), so this is swappable |
| Identity | Keycloak 25 | **Keycloak 26.1**, realm `vertex`, clients `vertex-web` (public, PKCE) and `vertex-api` (bearer-only) | Minor version difference |
| Web | React 18 + Vite + TanStack Router/Query + Tailwind + Radix | React 18 + Vite 6 shell | UI kit is VX-061 |
| PWA | Same React app, Workbox, IndexedDB offline queue | Not started | VX-064, VX-065 |
| PDF | Playwright HTML → PDF in the worker | Not started | — |
| AI | Claude `claude-sonnet-5-5` (main), `claude-haiku-5-5` (fast); embeddings provider configurable | Config keys present (`AI_MODEL_MAIN`, `AI_MODEL_FAST`) | Provider approval is D-15 |
| Observability | OpenTelemetry → Grafana (Tempo, Loki, Prometheus) | Pino JSON logs with redaction, request and trace ids (VX-003) | Full stack is Future (FX-16) |
| CI/CD | GitHub Actions; Docker images; Helm optional | `ci.yml` with 4 jobs: checks, database, gitleaks, compose | Not yet run on GitHub (no remote) |

### 5.4 Architecture decisions (ADR-001..016, all Accepted for the POC)

| ADR | Decision | Consequence |
|---|---|---|
| ADR-001 | Modular monolith (api + worker from one codebase) | Simple deploy; module boundaries enforced by lint |
| ADR-002 | Shared schema + `tenant_id` + Postgres RLS | Cheap and scalable; RLS must be tested (TEN-*) |
| ADR-003 | Money as BIGINT cents + tenant currency | No float errors |
| ADR-004 | Double-entry ledger per scheme with immutable lines | Auditable; corrections only by reversal |
| ADR-005 | Transactional outbox + BullMQ | Effectively-once via idempotent consumers |
| ADR-006 | Keycloak for identity | OIDC brokering to Entra ID |
| ADR-007 | REST + OpenAPI 3.1, `/api/v1` | Simple for integrators (EV-007) |
| ADR-008 | PWA instead of native apps | One codebase; native apps Future (BL-01) |
| ADR-009 | Native meetings/voting, plus inbound results API | End-to-end demo possible; partner parity kept (C-11) |
| ADR-010 | AI gateway with tool-calling over the service layer; RAG in pgvector | No LLM-generated SQL; RBAC reused |
| ADR-011 | Human confirmation for all AI writes | Safety; mirrors EV-113 |
| ADR-012 | Mock adapters for bank, payments, collections, resident apps | No real money or partner contracts |
| ADR-013 | Playwright HTML → PDF | Template reuse |
| ADR-014 | Lightweight Strata WO, separate from the FM WO | Decoupled modules; escalation via `external_refs` |
| ADR-015 | Shared suppliers and compliance across products | One compliance truth |
| ADR-016 | Roles resolved server-side, not from the token | Fast revocation |

---

## 6. Component architecture

```mermaid
flowchart TB
    subgraph Frontend
        APP["Staff console"]
        PORTAL["Owner portal PWA"]
        FIELDA["Field PWA"]
        FMP["FM customer portal"]
        AIPANEL["AI assistant panel"]
    end
    subgraph API["apps/api (NestJS)"]
        CORE["core<br/>auth guard · tenant tx · permission guard · problem filter<br/>pagination · idempotency · logging · readiness"]
        PLAT["platform<br/>tenancy · identity · rbac · documents · notifications<br/>audit · search · tasks · imports · integration"]
        COMM["common<br/>suppliers · compliance · approvals · service requests"]
        STRM["strata/*"]
        FMMOD["fm/*"]
        AIM["ai<br/>gateway · intent · tools · retriever · validator · executor"]
        INTG["integrations<br/>adapters: bank · payments · collections · resident-apps · notify · llm · embeddings"]
    end
    WORKER["worker<br/>outbox relay · schedulers · consumers"]
    Frontend --> CORE
    CORE --> PLAT & COMM & STRM & FMMOD & AIM
    STRM --> COMM
    FMMOD --> COMM
    AIM --> STRM & FMMOD & PLAT
    WORKER --> INTG
    PLAT --> WORKER
```

| Component | Purpose | Responsibilities | Interfaces | Dependencies | Status |
|---|---|---|---|---|---|
| Frontend — staff console | Staff work in Strata and FM | Role-aware navigation, screens SCR-001..217, ⌘K search, ⌘J assistant | `/app`, generated API client | API, Keycloak | Shell implemented locally (VX-001); login VX-060, UI kit VX-061, screens VX-063/064 planned |
| Frontend — PWAs | Owners, technicians, contractors, FM clients | Portal, field app with offline queue, customer portal | `/portal`, `/field`, `/fm-portal`, `/pay` | API | Planned (VX-064, VX-065) |
| API core | Request pipeline shared by every module | JWT validation hook, tenant transaction, Problem errors, cursor pagination, filter parsing, idempotency, If-Match, logging, `/healthz` `/readyz` | `/api/v1/*` | Postgres, Redis | **Implemented locally** (VX-003, commit `20125bf`); auth guard VX-004 planned |
| Authentication | Who the caller is | Keycloak OIDC, PKCE, MFA for staff, SSO brokering, `/me` | JWT (`iss`, `aud=vertex-api`, `tid`, `mid`) | Keycloak | Realm configured (VX-001); guard planned (VX-004) |
| Authorization (RBAC) | What the caller may do | Permission catalog, `@Permission()` guard, route-coverage test, scope predicates | `can(user, permission, resource)` | Role assignments | Planned (VX-005, VX-007) |
| Tenant context and isolation | Keep tenants apart | `tid` → principal → `SET LOCAL app.tenant_id`; RLS on every tenant table | Tenant transaction | Postgres RLS | **Implemented locally** (VX-002 RLS, VX-003 tenant transaction) |
| Strata services | Strata domain | Register, ledger, budgets/levies, payments/bank rec, arrears, invoices, reports | `/api/v1/strata/*`, `/portal/*` | Core, common, platform | Planned (VX-020..026, VX-070) |
| FM services | FM domain | Properties/assets, suppliers/compliance, requests/WOs/SLA, PPM/planner, approvals, Ops Centre, lifecycle | `/api/v1/fm/*` | Core, common, platform | Planned (VX-040..047) |
| Common services | Shared business services | Suppliers and compliance, approvals engine, service requests | `/suppliers`, `/approvals` | Core | Planned (VX-010, VX-042) |
| Database | System of record | 107 tables in 5 schemas, RLS, ledger triggers, grants | SQL as `app_user` | — | **Implemented locally** (VX-002, commit `380ad18`) |
| Audit | Tamper-evident history | Append-only, hash-chained audit events; nightly verifier | `platform.audit_events` | DB grants | Grants implemented (VX-002); writer and hash chain planned (VX-006) |
| Outbox, scheduler, background jobs | Reliable async work | Outbox relay → BullMQ; repeatable jobs with an injectable Clock | Domain events | Redis | Planned (VX-006) |
| Documents | Files with access control | Presigned upload → AV scan → type check → clean bucket; signed download | `/documents` | S3, ClamAV | Planned (VX-008) |
| Notifications | Tell people | Templates, preferences, email/in-app/SMS dispatcher, retries | `/notifications` | Mailpit, mock-sms | Planned (VX-009) |
| AI service | Assistant | Gateway, tools, proposals, RAG, citation validator | `/ai/*` | LLM, pgvector | Planned (VX-066, VX-068, VX-069); blocked on D-15 for live AI |
| Integration layer | Partner adapters | Ports and adapters, webhooks, external refs, retries | `/integrations/*` | Mocks | Planned (VX-062 mocks; adapters inside domain items) |
| Mock services | Stand-ins for partners | mock-bank, -payments, -collections, -resident-app, -sms, -llm | `:4010` | — | Stub implemented locally (`/health` plus 501 routes, VX-001); behaviour VX-062 |
| Reporting | Reports and dashboards | Aged Debtors, KPIs, Ops Centre, analytics | `/strata/reports`, `/fm/analytics` | Ledger, WOs | Planned (VX-070, VX-046) |
| CI/CD | Quality gate | Lint, typecheck, unit, DB tests, gitleaks, compose validation | GitHub Actions | GitHub remote | Workflow implemented locally; **never run** (no remote) |
| Testing | Proof | Unit, DB/API, E2E, security, FIN, AI evals | Vitest, Playwright | — | 30 database tests and 37 unit tests pass locally; E2E VX-067 planned |
| Demo environment | Day 5 stage | Compose on a VM, seed reset, smoke check | — | D-16 | Planned (VX-071) |

Module rule (`15-build/REPOSITORY_STRUCTURE.md`): `strata/*` and `fm/*` may import `core`, platform services, common services and `domain-kit`, but never each other's internals.

## 7. Domain architecture

The **business concepts** below are evidenced (Confirmed / Observed / Inferred as marked). The **entity design** (attributes, keys, constraints) is always **Proposed**: Urbanise's schema is Unknown (U-01). Physical design: `06-database/SCHEMA.sql`, implemented as migration `0001_baseline.sql` (VX-002).

Every tenant-owned entity has `id`, `tenant_id`, audit columns, `deleted_at` (domain records only; financial records are never deleted) and `version` (optimistic locking).

### 7.1 Strata domain model

```mermaid
erDiagram
  TENANT ||--o{ SCHEME : has
  SCHEME ||--o{ BUILDING : has
  SCHEME ||--o{ LOT : has
  BUILDING |o--o{ LOT : contains
  LOT ||--o{ OWNERSHIP : "owned via"
  CONTACT ||--o{ OWNERSHIP : holds
  LOT ||--o{ OCCUPANCY : "occupied via"
  SCHEME ||--|{ FUND : "admin + capital works"
  SCHEME ||--o{ GL_ACCOUNT : chart
  SCHEME ||--o{ BANK_ACCOUNT : trust
  SCHEME ||--o{ BUDGET : annual
  BUDGET ||--o{ BUDGET_LINE : lines
  BUDGET ||--o| LEVY_SCHEDULE : generates
  LEVY_SCHEDULE ||--o{ LEVY_SCHEDULE_ITEM : instalments
  LEVY_SCHEDULE_ITEM ||--o| CHARGE : "issued as"
  LOT ||--o{ CHARGE : owes
  PAYMENT ||--o{ PAYMENT_ALLOCATION : allocates
  CHARGE ||--o{ PAYMENT_ALLOCATION : "settled by"
  BANK_ACCOUNT ||--o{ BANK_STATEMENT : receives
  BANK_STATEMENT ||--o{ BANK_TRANSACTION : lines
  BANK_ACCOUNT ||--o{ RECONCILIATION : monthly
  JOURNAL_ENTRY ||--|{ LEDGER_LINE : balanced
  LOT ||--o| ARREARS_CASE : tracked
  ARREARS_CASE ||--o{ ARREARS_ACTION : steps
  ARREARS_CASE ||--o{ DEBT_REFERRAL : referred
  SUPPLIER ||--o{ SUPPLIER_INVOICE : bills
  SCHEME ||--o{ SUPPLIER_INVOICE : pays
  SUPPLIER_INVOICE ||--o{ APPROVAL_REQUEST : approval
  QUOTE_REQUEST ||--o{ QUOTE : receives
  QUOTE ||--o| STRATA_WORK_ORDER : awarded
  SCHEME ||--o{ MEETING : holds
  MEETING ||--o{ MOTION : agenda
  MOTION ||--o{ VOTE : ballots
  SCHEME ||--o{ INSURANCE_POLICY : insured
  SCHEME ||--|| PORTAL_SITE : portal
```

### 7.2 FM domain model

```mermaid
erDiagram
  TENANT ||--o{ REGION : has
  REGION ||--o{ PROPERTY : groups
  CLIENT ||--o{ PROPERTY : owns
  PROPERTY ||--o{ LOCATION : tree
  LOCATION ||--o{ LOCATION : parent
  PROPERTY ||--o{ ASSET : contains
  ASSET_TYPE ||--o{ ASSET : types
  ASSET_PLAN ||--o{ ASSET_PLAN_LINE : years
  ASSET ||--o{ ASSET_PLAN_LINE : planned
  MAINTENANCE_PLAN ||--o{ MAINTENANCE_SCHEDULE : occurrences
  MAINTENANCE_SCHEDULE ||--o| WORK_ORDER : generates
  SERVICE_REQUEST ||--o| WORK_ORDER : converts
  WORK_ORDER ||--o{ ASSIGNMENT : dispatched
  TECHNICIAN ||--o{ ASSIGNMENT : does
  SUPPLIER ||--o{ ASSIGNMENT : does
  SUPPLIER ||--o{ COMPLIANCE_RECORD : holds
  COMPLIANCE_TYPE ||--o{ COMPLIANCE_RECORD : typed
  WORK_ORDER ||--o{ WORK_ORDER_EVENT : timeline
  WORK_ORDER ||--o{ WORK_ORDER_EVIDENCE : photos
  WORK_ORDER ||--o{ TIME_ENTRY : labour
  WORK_ORDER ||--o{ APPROVAL_REQUEST : variations
  SLA_POLICY ||--o{ WORK_ORDER : governs
  WORK_ORDER ||--o{ SLA_EVENT : sla
  WORK_ORDER ||--o| INSPECTION : results
```

### 7.3 Shared platform model

```mermaid
erDiagram
  USER ||--o{ MEMBERSHIP : in
  TENANT ||--o{ MEMBERSHIP : has
  MEMBERSHIP ||--o{ ROLE_ASSIGNMENT : scoped
  DOCUMENT ||--o{ DOCUMENT_LINK : linked
  DOCUMENT ||--o{ DOCUMENT_CHUNK : "RAG chunks"
  CONTACT ||--o| CONTACT_PREFERENCE : prefs
  API_CLIENT ||--o{ WEBHOOK_SUBSCRIPTION : subscribes
  WEBHOOK_SUBSCRIPTION ||--o{ WEBHOOK_DELIVERY : attempts
```

### 7.4 Key entities — purpose, lifecycle and rules

| Entity | Purpose | Lifecycle (state machine) | Owner module | Key rules | Concept evidence |
|---|---|---|---|---|---|
| Tenant | Customer organisation of the platform | SM-27: provisioning → active → suspended → offboarding → deleted | platform.tenancy | BR-SH-01 | Inferred (EV-015) |
| User / Membership / RoleAssignment | Identity and scoped access | — | platform.identity, rbac | Roles resolved server-side (ADR-016) | Inferred / Proposed |
| Scheme | Legal entity of lot owners | active | strata.register | One admin + one capital works fund (BR-ST-01) | Confirmed (EV-029) |
| Lot | Owned part of a scheme with an entitlement | — | strata.register | Unique lot number per scheme; entitlement > 0 | Confirmed / Observed |
| Ownership / Occupancy | Who owns or lives in a lot, with effective dates | from → to | strata.register | Charges stay on the lot, not the owner | Confirmed (EV-034, EV-047) |
| Fund / GLAccount / BankAccount | Money pools, chart of accounts, trust account | — | strata.ledger | Bank account numbers encrypted | Observed (EV-038) / Confirmed |
| Budget / BudgetLine | Annual budget by fund and account | SM-01: draft → proposed → approved → superseded | strata.budgets | Levies only from an approved budget (BR-ST-02) | Confirmed (EV-020) |
| LevySchedule / Item | Instalments derived from the budget | — | strata.levies | Σ items = fund target exactly (FIN-01) ⚖ | Confirmed (EV-021) |
| Charge | Amount owed by a lot (levy, sundry, penalty, fee) | SM-03: issued → part_paid → paid; overdue; void; written_off | strata.levies | One notice per lot per instalment (BR-ST-04) | Confirmed / Observed (EV-030, EV-039) |
| Payment / Allocation | Money received and applied to charges | SM-04: pending → succeeded → reconciled; failed; refunded | strata.payments | Oldest due first, penalty last (BR-ST-05) ⚖; overpayment → credit (BR-ST-06) | Confirmed (EV-034) |
| BankStatement / BankTransaction / Reconciliation | Bank feed and matching | SM-05, SM-06: draft → balanced → locked | strata.banking | Lock only at zero difference | Confirmed (EV-042, EV-051) |
| JournalEntry / LedgerLine / Period | Double-entry trust ledger per scheme | SM-28 Period: open → closed | strata.ledger | Balanced; no posting to a closed period; reversals only (BR-ST-12) | Confirmed (EV-043) |
| ArrearsCase / Action / DebtReferral | Debt recovery | SM-07, SM-08 | strata.arrears | L1 14 d, L2 35 d, L3 60 d ⚖ (BR-ST-08) | Confirmed / Observed (EV-024, EV-025) |
| SupplierInvoice / PaymentBatch | Payables | SM-09, SM-11 | strata.invoices | Approval thresholds $1,000 / $5,000 (BR-ST-14); duplicates rejected (BR-ST-13) | Confirmed / Observed (EV-040) |
| QuoteRequest / Quote / StrataWorkOrder | Procurement | SM-12, SM-13 | strata.procurement | ≥ 2 quotes above $5,000 (BR-ST-17) | Confirmed (EV-053) |
| Meeting / Motion / Vote / Proxy | Governance | SM-14, SM-15 | strata.meetings | Thresholds > 50% / ≥ 75% ⚖ (BR-ST-19) | Confirmed (EV-045, EV-046) |
| Supplier / ComplianceType / ComplianceRecord | Shared contractor register | SM-20, SM-21 (derived status) | common.suppliers | Compliant only if all required types verified and unexpired (BR-SUP-01) | Confirmed (EV-053, EV-077) |
| ApprovalRequest | Shared approvals (invoices, quotes, variations) | SM-10: pending → approved / rejected / expired | common.approvals | Expiry 7 days → escalate (BR-FM-10) | Confirmed / Observed (EV-040, EV-090) |
| ServiceRequest | Inbound need (Strata or FM) | SM-16: submitted → triaged → converted / rejected / duplicate → closed | common | Idempotent on external id | Confirmed (EV-035, EV-084) |
| Property / Location / Asset | FM asset base | Asset: active / inactive / disposed | fm.assets | Location parent must be in the same property | Confirmed (EV-070, EV-072, EV-075) |
| AssetPlan / Line | 10-year lifecycle and CAPEX | SM-22: draft → published → superseded | fm.lifecycle | Condition factor (BR-FM-12) | Confirmed (EV-073); method Unknown (U-27) |
| MaintenancePlan / Schedule | PPM and occurrences | SM-19 | fm.ppm | WO at due − lead days (BR-FM-04) | Confirmed (EV-075) |
| WorkOrder | Unit of maintenance work | SM-17 (11 states, §9.5) | fm.workorders | Compliance gate, evidence rule, NTE (BR-FM-07..09) | Confirmed (EV-085) |
| SLAPolicy / BusinessCalendar / SLAEvent | Response and completion targets | — | fm.sla | At-risk 80%, breach 100%, pause on hold (BR-FM-02/03) | Confirmed (EV-098); definitions Unknown (U-26) |
| AuditEvent | Tamper-evident history | Append-only | platform.audit | No UPDATE/DELETE; hash chain | Confirmed (EV-013) |
| AI entities (conversation, message, tool call, citation, proposal, draft, extraction, chunk, usage) | Assistant records | SM-25 proposal: proposed → confirmed → executed (expires 15 min) | ai | Human confirmation (BR-AI-02) | Proposed (EV-118 Unknown) |

The complete list of the 107 tables is in Appendix G.

---

## 8. Vertex Strata — product detail

Strata module architecture (proposed) — the money cycle runs through the trust ledger, and every module reads or posts to it:

```mermaid
flowchart LR
    REG["Register<br/>schemes · lots · owners"] --> BUD["Budgets & funds"]
    BUD --> LEV["Levy engine<br/>schedules · runs · notices"]
    LEV --> CHG[("Charges per lot")]
    PAY["Payments & pay-now"] --> CHG
    BANK["Bank feed & reconciliation"] --> PAY
    CHG --> ARR["Arrears & debt recovery"]
    INV["Supplier invoices<br/>approvals · payment batches"] --> LED
    PROC["Procurement<br/>quotes · strata WOs"] --> INV
    LEV --> LED[("Trust ledger per scheme<br/>double entry · periods")]
    PAY --> LED
    ARR --> LED
    BANK --> LED
    LED --> REP["Reports & dashboard"]
    CHG --> PORTAL["Owner portal<br/>ledger · pay · approvals"]
    INV --> PORTAL
    GOV["Meetings · comms · wall · insurance"] --> PORTAL
```

Each module below lists what it does, the evidence behind it, how the POC implements it, and its delivery status. "Demo Lite" means it is in the 5-day build; "Future" means post-Day-5. Acceptance criteria quoted are from the Plane work items (Appendix N has them all).

### 8.1 Scheme register and strata roll (F-ST-01)

| Aspect | Detail |
|---|---|
| Purpose | Record schemes, buildings, lots (number, label, entitlement), contacts, ownerships and occupancies; produce the strata roll |
| Users | strata_manager (create, maintain); strata_accountant, auditor (read) |
| Business problem | Every later process (levies, votes, notices) depends on an accurate owners register |
| Features | Scheme creation wizard; auto-provisioning of funds, chart of accounts, trust account and owner portal; ownership transfer with effective dates; strata roll report |
| Screens | SCR-102 Schemes list · SCR-103 Scheme detail · SCR-104 Lot detail & ledger · SCR-105 Strata roll & contacts |
| Entities | Scheme, Building, Lot, Contact, Ownership, Occupancy, CommitteeMembership, PortalSite |
| APIs | `GET/POST /strata/schemes`, `/schemes/{id}/buildings`, `/schemes/{id}/lots`, `/lots/{id}/ownerships`, `/ownerships/{id}/end`, `/schemes/{id}/roll` |
| Workflow | WF-03 Scheme setup & portal auto-provision |
| Business rules | BR-ST-01; unique registration number per jurisdiction; unique lot number per scheme; entitlement > 0 |
| Dependencies | VX-003 API core, VX-005 RBAC, VX-006 outbox |
| Acceptance (VX-021) | A new scheme gets exactly one admin and one capital works fund, the chart of accounts, a trust account and a portal site; duplicates return 409; an ownership transfer ends the previous ownership the day before |
| Evidence | Confirmed: EV-029, EV-032, EV-056. Building/Floor/Lot structure Observed (W16) |
| Status | **Planned** — Demo Lite, Day 2 (VX-021, DEV2) |
| Future | Import wizard for schemes and lots (FX-06) |

### 8.2 Budgets and funds (F-ST-02)

| Aspect | Detail |
|---|---|
| Purpose | Annual budget per fund (admin, capital works) and GL account; draft → proposed → approved |
| Users | strata_accountant (edit), strata_manager (approve); committee notified |
| Features | Spreadsheet-style editor with prior-year actuals; levy preview per lot before approval |
| Screens | SCR-106 Budget editor |
| Entities | Fund, GLAccount, Budget, BudgetLine |
| APIs | `GET/POST /strata/schemes/{id}/budgets`, `PUT /budgets/{id}/lines`, `POST /budgets/{id}/propose · /approve`, `GET /budgets/{id}/levy-preview` |
| Workflow | WF-04 Annual budget & levy schedule |
| Business rules | BR-ST-01, BR-ST-02, BR-ST-15 (budget remaining) |
| Acceptance (VX-023) | Only an approved budget can generate a schedule |
| Evidence | Confirmed: EV-020, EV-044; fund tiles Observed (EV-038) |
| Status | **Planned** — Day 3 (VX-023, DEV2). Garden Terrace in the seed has a proposed budget for the demo |

### 8.3 Levy engine — schedules and runs (F-ST-03)

| Aspect | Detail |
|---|---|
| Purpose | Turn an approved budget into per-lot instalments and issue notices automatically ahead of each due date |
| Users | System (scheduled job); strata_accountant (manual run) |
| Features | Entitlement-based apportionment with exact cent rounding; automatic runs `lead_days` (default 30) before due; PDF notice with payment reference (CRN, Luhn check digit) and pay-now link; sundry charges; special levies (Inferred practice) |
| Screens | SCR-107 Levy schedule & runs |
| Entities | LevySchedule, LevyScheduleItem, LevyRun, Charge, LevyNotice |
| APIs | `GET /strata/schemes/{id}/levy-schedules`, `POST /strata/schemes/{id}/levy-runs` 🔑, `POST /strata/charges` 🔑 |
| Workflow | WF-05 Levy run |
| Calculation (proposed ⚖) | Per fund and instalment: `floor(T/n)` with the remainder on the last instalment; per lot `floor(I × entitlement / E)`; leftover cents to lots by descending fractional part, ties to the lowest lot number. Worked example: $10,000 quarterly over entitlements 10/20/30/40 gives 25,000 / 50,000 / 75,000 / 100,000 cents per quarter |
| Postings | Levy issued: DR 1200 Levies receivable (lot) / CR 4000 Levy income (fund) |
| Business rules | BR-ST-03 ⚖, BR-ST-04 (idempotent per lot and schedule item) |
| Acceptance (VX-020, VX-023) | For random budgets and entitlements, schedule items sum to the levy target exactly (FIN-01); each lot gets exactly one notice and a re-run creates nothing (FT-ST-05); the trial balance stays at zero |
| Evidence | Confirmed: EV-020, EV-021, EV-050. Formula **Unknown** (U-20) → Proposed; decision D-01 |
| Status | **Planned** — calc library Day 1 (VX-020), runs Day 3 (VX-023) |
| Future | Special levies UI (FX-20) |

### 8.4 Payments and pay-now (F-ST-04)

| Aspect | Detail |
|---|---|
| Purpose | Receive owner payments by pay-now link or manual receipt, allocate to charges, keep credits |
| Users | owner (pay), strata_accountant (manual receipts, refunds) |
| Screens | SCR-108 Receipts · SCR-152 Levy ledger & pay · `/pay/{token}` |
| Entities | Payment, PaymentAllocation |
| APIs | `POST /portal/payments/intent` 🔑, `POST /strata/payments` 🔑, `POST /strata/payments/{id}/refund` 🔑, `POST /integrations/payments/{provider}/webhook` (HMAC) |
| Workflow | WF-06 Payment receipt |
| Business rules | BR-ST-05 allocation order ⚖ (D-03); BR-ST-06 overpayment → credit; webhook idempotency on provider transaction id |
| Postings | Receipt: DR 1000 Trust bank / CR 1200 (lot), or CR 2100 if unallocated |
| Acceptance (VX-024) | A duplicate webhook creates one payment; a $50 overpayment becomes credit and auto-applies to the next levy; a pay-link token for lot A cannot pay lot B (SEC-18) |
| Evidence | Confirmed: EV-034, EV-042, EV-050. Payment rails **Unknown** (C-08) → mock provider; decision D-08 |
| Status | **Planned** — Day 3 (VX-024, DEV2) |

### 8.5 Bank feed and reconciliation (F-ST-05)

| Aspect | Detail |
|---|---|
| Purpose | Import statements, auto-match lines to receipts, reconcile and lock each month |
| Users | System (import); strata_accountant (resolve, lock) |
| Screens | SCR-109 Bank reconciliation (two-pane matcher) |
| Entities | BankStatement, BankTransaction, Reconciliation |
| APIs | `POST /strata/bank-accounts/{id}/statements`, `GET …/transactions`, `POST /strata/bank-transactions/{id}/match · /unmatch · /exclude`, `POST …/reconciliations`, `POST /strata/reconciliations/{id}/lock` |
| Workflow | WF-07 Bank reconciliation |
| Matching (proposed) | (1) exact provider transaction id; (2) CRN reference + amount; (3) amount + date within ±3 days with a single candidate → suggested; else unmatched |
| Acceptance (VX-024) | Seeded statement: ≥ 18 of 20 lines auto-matched, 1 suggested, 1 unmatched; a reconciliation locks only at zero difference, after which posting to that period is rejected |
| Evidence | Confirmed: EV-042, EV-051. Statement format **Unknown** (U-25) → CSV and camt.053 parsers; decision D-07 |
| Status | **Planned** — Day 3 (VX-024) |

### 8.6 Arrears and debt recovery (F-ST-06)

| Aspect | Detail |
|---|---|
| Purpose | Escalate overdue lots through levels with notices, penalties and referral to a collection agency |
| Users | System (nightly job); strata_manager (holds, payment plans, referral approval) |
| Screens | SCR-110 Arrears console |
| Entities | ArrearsPolicy, ArrearsCase, ArrearsAction, PaymentPlan, DebtReferral |
| APIs | `GET/PUT /strata/schemes/{id}/arrears-policy`, `GET /strata/arrears`, `POST /strata/arrears/{caseId}/hold · /release · /referrals`, `POST /strata/lots/{id}/payment-plans` |
| Workflow | WF-08 Arrears escalation & debt referral |
| Policy (proposed ⚖) | L0 Nil; L1 Reminder at 14 days and $10; L2 Final notice at 35 days and $10 (plus call task); L3 Referral-eligible at 60 days and $500 (manager approval). Penalty: simple interest at 10% p.a. on overdue levy principal, posted monthly (BR-ST-09). Lots on a payment plan or dispute hold are excluded (BR-ST-11) |
| Acceptance (VX-025) | A lot reaches L1/L2/L3 at 14/35/60 days, each with a notice; the monthly penalty equals principal × rate × days / 365; a lot on hold is not escalated; an L3 referral goes to mock collections and status webhooks update it |
| Evidence | Confirmed: EV-024, EV-026; "Debtor Level" column and penalty ledger lines Observed (EV-025, EV-039). Thresholds **Unknown** (U-21, U-22) → decisions D-02, D-04 |
| Status | **Planned** — Day 4 (VX-025) |
| Future | Self-service payment plans and full collections lifecycle (FX-20) |

### 8.7 Trust ledger and general ledger (F-ST-07)

| Aspect | Detail |
|---|---|
| Purpose | Separate double-entry books per scheme, with funds, sub-ledgers (lot receivables, supplier payables), periods and trial balance |
| Users | strata_accountant (journals, period close); auditor (read) |
| Screens | SCR-120 GL & journals · SCR-104 Lot ledger |
| Entities | JournalEntry, LedgerLine, Period, GLAccount |
| APIs | `POST /strata/journals` 🔑, `POST /strata/journals/{id}/reverse` 🔑, `POST /strata/schemes/{id}/periods/{month}/close` |
| Chart of accounts (template) | 1000 Trust bank · 1010 Investments · 1200 Levies receivable · 1210 Sundry receivable · 2000 Creditors · 2100 Levies in advance / credits · 2200 GST · 2900 Suspense · 3000/3100 Owners' funds (admin / capital works) · 4000 Levy income · 4100 Interest/penalty income · 4200 Other income · 5xxx Expenses |
| Database controls (implemented, VX-002) | Deferred constraint trigger rejects any unbalanced entry at commit (`UNBALANCED_ENTRY`); BEFORE INSERT trigger rejects posting to a closed period (`PERIOD_CLOSED`); `app_user` cannot UPDATE or DELETE journal entries or ledger lines |
| Acceptance (VX-022) | After any random sequence of postings the trial balance is zero (FIN-04); a reversal restores balances exactly (FIN-08); the lot ledger shows levy, penalty and receipt lines with a running balance |
| Evidence | Confirmed: EV-041, EV-043, EV-044. Statutory trust rules **Unknown** (G-05) → decision D-06; the POC is not a statutory accounting product |
| Status | DB controls **Implemented locally** (VX-002); posting service **Planned** — Day 2 (VX-022) |

### 8.8 Supplier invoices, approvals and payment batches (F-ST-08)

| Aspect | Detail |
|---|---|
| Purpose | Capture, code, approve (staff and committee) and pay supplier invoices, showing the approver the remaining budget |
| Users | strata_accountant (code, batch), strata_manager and committee_member (approve) |
| Screens | SCR-111 Invoices inbox · SCR-112 Invoice detail / approval · SCR-156 Portal invoice approvals (committee, phone) · SCR-113 Suppliers |
| Entities | SupplierInvoice, ApprovalRequest, PaymentBatch, PaymentBatchItem |
| APIs | `GET/POST /strata/supplier-invoices`, `PATCH …/{id}`, `POST …/{id}/submit`, `GET …/{id}/budget-remaining`, `POST /approvals/{id}/decision`, `POST /strata/payment-batches` 🔑 · `/{id}/submit` 🔑 |
| Workflow | WF-09 Supplier invoice → approval → payment |
| Routing (proposed) | ≤ $1,000 with a linked approved WO → auto-approve; > $1,000 → strata_manager; > $5,000 → committee (BR-ST-14). Batches include only approved invoices of compliant suppliers (BR-ST-16). Payment batch submit needs step-up MFA |
| Acceptance (VX-026) | A $3,000 invoice routes to the manager and a $6,000 invoice to the committee; a duplicate supplier + invoice number returns 409; a failed batch item returns the invoice to approved |
| Evidence | Committee approval screen with budget remaining **Observed** (EV-040); Confirmed: EV-042, EV-044, EV-052 |
| Status | **Planned** — Day 4 (VX-026); approvals engine Day 3 (VX-010) |
| Future | AI invoice extraction (FX-12) |

### 8.9 Procurement — quotes and strata work orders (F-ST-09)

| Aspect | Detail |
|---|---|
| Purpose | Request and compare quotes; issue a lightweight strata work order that acts as a purchase order; optionally escalate to a Vertex FM work order |
| Screens | SCR-114 Quotes & work orders |
| Entities | QuoteRequest, Quote, StrataWorkOrder |
| Workflow | WF-10 Strata quote & work order |
| Business rules | BR-ST-17 (≥ 2 quotes above $5,000); invited suppliers must be compliant |
| Evidence | Confirmed: EV-041, EV-053 |
| Status | **Future** (FX-05) — not in Demo Lite |

### 8.10 Meetings, motions and voting (F-ST-10)

| Aspect | Detail |
|---|---|
| Purpose | AGMs, EGMs and committee meetings with agenda and minutes templates, electronic voting, proxies and tallies; plus an inbound results API for external voting providers |
| Screens | SCR-115 Meetings list · SCR-116 Meeting detail · SCR-157 Portal meetings & vote |
| Entities | Meeting, Motion, Ballot, Vote, Proxy |
| Workflow | WF-11 Meeting → motions → voting → minutes |
| Rules (proposed ⚖) | Notice 21 days (AGM) / 7 days (committee); quorum 25% of lots; one vote per lot or entitlement-weighted; ordinary > 50%, special ≥ 75%, unanimous = no votes against; secret ballots audit that a vote was cast, not its value |
| Evidence | Confirmed: EV-045, EV-046. Voting ownership **Conflict** (C-11) → native module (ADR-009); statutory rules **Unknown** (U-24) → decision D-05 |
| Status | **Future** (FX-01, depends on D-05) |

### 8.11 Communications campaigns (F-ST-11)

| Aspect | Detail |
|---|---|
| Purpose | Bulk email/SMS/in-app communication to dynamic audiences with merge fields |
| Screens | SCR-117 Comms campaigns |
| Workflow | WF-12 Comms campaign |
| Business rules | BR-ST-21 (audience resolved at send; test send mandatory before first send); statutory notices cannot be unsubscribed (BR-SH-04) |
| Evidence | Confirmed: EV-047. Channels beyond email **Unknown** (U-32) |
| Status | **Future** (FX-02) |

### 8.12 Vertex Owner Portal (F-ST-12)

| Aspect | Detail |
|---|---|
| Purpose | Owners see their balance, ledger, documents and requests and pay levies; committee members also see scheme financial tiles and approve invoices |
| Users | owner, committee_member, occupier |
| Screens | SCR-151 Portal home · SCR-152 Ledger & pay · SCR-153 Requests · SCR-154 Documents · SCR-155 Walls · SCR-156 Approvals · SCR-157 Meetings & vote · SCR-158 Contacts & profile |
| APIs | `/portal/me`, `/portal/schemes/{id}/summary`, `/portal/lots/{id}/ledger`, `/portal/payments/intent`, `/portal/documents`, `/portal/service-requests`, `/portal/approvals`, `/portal/preferences` |
| Workflow | WF-13 Owner self-service & service request |
| Visibility (BR-ST-20) | Owner: own lots only. Committee: scheme-level financial summary and approvals for their scheme. Occupier: no financials |
| Observed reference | Committee summary tiles: Admin cash, Capital works (maintenance) cash, Bank balance, Investments, Scheme arrears (EV-038); levy ledger with penalty lines (EV-039); committee invoice approval (EV-040) |
| Acceptance (VX-065) | An owner sees only their lots; an occupier gets 403 for the scheme summary; committee tiles equal GL balances; the pay flow returns to the ledger showing the receipt |
| Evidence | Confirmed EV-032–EV-037; Observed EV-038–EV-040. Portal identity **Conflict** (C-04) → one portal with optional white-label branding |
| Status | **Planned** — Day 4 (VX-065, DEV4) |

### 8.13 Community wall (F-ST-13) and insurance & compliance register (F-ST-14)

| Module | Purpose | Rules | Evidence | Status |
|---|---|---|---|---|
| Community & committee walls | Notice boards for scheme members | Manager hide/pin; auto-hide after 3 reports (U-29 → Proposed) | Confirmed EV-036 | **Future** (FX-03) |
| Insurance & compliance register | Policies and compliance items with reminders | Renewal task 60 days before policy end (BR-ST-22) | Confirmed EV-054, EV-055 | **Future** (FX-04) |

### 8.14 Strata reporting and dashboard (F-ST-15)

| Aspect | Detail |
|---|---|
| Purpose | Strata dashboard KPIs and the report set, on screen and as PDF/CSV, with scheduled email distribution |
| Screens | SCR-101 Strata dashboard · SCR-118 Reports |
| Demo Lite reports | RPT-ST-01 **Aged Debtors** (layout Observed: Building/Floor/Lot, Unit, Name, Type, Debtor Level, ageing 1–30 / 31–60 / 61–90 / 91+ days from due date, grouped Levy/Sundry, gross of GST, excludes unpresented transactions); dashboard KPIs KPI-ST-01..10 |
| Acceptance (VX-070) | Report totals equal the ledger query for overdue receivables (FIN-10); the PDF contains the observed column set, groups and footer; KPI values equal reference SQL |
| Evidence | Observed EV-028; Confirmed EV-027, EV-031, EV-059 |
| Status | **Planned** — Day 4 (VX-070) |
| Future | Scheduled distribution and the full set: trial balance, I&E, balance sheet, levy register, statements, creditors aged, roll (FX-09) |

---

## 9. Vertex FM — product detail

FM module architecture (proposed) — planned and reactive work both become work orders, gated by compliance and measured by SLA:

```mermaid
flowchart LR
    PROP["Regions · properties · locations"] --> ASSET["Asset register"]
    ASSET --> LIFE["10-year lifecycle & CAPEX"]
    ASSET --> PPM["PPM plans<br/>52-week planner"]
    REQ["Service requests<br/>portal · staff · resident apps"] --> TRI["Triage"]
    PPM --> WO[("Work orders")]
    TRI --> WO
    SUP["Suppliers & compliance<br/>(shared)"] --> GATE{"Assignment gate"}
    TECH["Technicians"] --> GATE
    GATE --> WO
    WO --> FIELD["Field PWA<br/>check-in · checklist · photos · time"]
    WO --> SLA["SLA engine<br/>business time · at-risk · breach"]
    WO --> APPR["Client approvals<br/>NTE · variations"]
    WO --> OPS["Ops Centre & analytics"]
    SLA --> OPS
    WO --> OUT["Status back to resident apps"]
```

### 9.1 Regions, properties and locations (F-FM-01)

| Aspect | Detail |
|---|---|
| Purpose | Group FM-managed sites into regions; model each property's location tree (building → floor → room → zone) |
| Users | fm_manager |
| Screens | SCR-202 Properties · SCR-203 Location tree |
| Entities | Region, Client, Property (flags e.g. `child_safe`, `aged_care`; calendar; SLA policy), Location (ltree path) |
| APIs | `/fm/regions`, `/fm/properties`, `/fm/properties/{id}/locations`, `/fm/locations/{id}` |
| Workflow | WF-15 FM property / location / asset onboarding |
| Rules | Location parent must belong to the same property (`LOCATION_PROPERTY_MISMATCH`) |
| Evidence | Confirmed EV-070, EV-075, EV-093; Client entity Inferred (W18/W19) |
| Status | **Planned** — Day 2 (VX-041, DEV3) |

### 9.2 Asset register (F-FM-02)

| Aspect | Detail |
|---|---|
| Purpose | Maintainable equipment with type, make/model/serial, install date, warranty, condition (1–5), criticality, replacement cost, photos and GPS |
| Screens | SCR-204 Asset register · SCR-205 Asset detail · SCR-253 Field asset capture |
| APIs | `/fm/asset-types`, `/fm/assets`, `/fm/assets/{id}/history` |
| Rules | BR-FM-06 warranty flag shown at WO creation when the warranty is current; ~30 seeded asset types with **illustrative** useful lives (not industry data) |
| Acceptance (VX-041) | An asset with a future warranty expiry reports `underWarranty=true`; the asset list filters by property, type, warranty and condition with cursor pagination |
| Evidence | Confirmed EV-072, EV-088, EV-091 |
| Status | **Planned** — Day 2 (VX-041) |

### 9.3 10-year lifecycle plan and CAPEX (F-FM-03)

| Aspect | Detail |
|---|---|
| Purpose | Forecast replacement and refurbishment spend per year, property and category over a 10-year horizon |
| Screens | SCR-206 Lifecycle plan |
| APIs | `/fm/asset-plans`, `POST /fm/asset-plans/{id}/generate · /publish` |
| Workflow | WF-22 10-year asset lifecycle plan |
| Formula (proposed) | `base_remaining = max(0, install_year + useful_life − start_year)`; condition factor {1: 1.2, 2: 1.0, 3: 0.8, 4: 0.6, 5: 0.4}; `cost(y) = replacement_cost × (1 + escalation)^(y − start)` |
| Acceptance (VX-047) | Plan lines match the formula for seeded assets; the CAPEX matrix total equals the sum of lines |
| Evidence | Confirmed EV-072, EV-073. Method and benchmarks **Unknown** (U-27) → decision D-11 |
| Status | **Planned** — Day 4 (VX-047). First item to cut if Day 4 runs behind |

### 9.4 Planned maintenance and the 52-week planner (F-FM-04)

| Aspect | Detail |
|---|---|
| Purpose | Recurring maintenance plans (iCal RRULE) against assets or locations; automatic WO creation; a 52-week forward view with workload |
| Screens | SCR-207 PPM plans · SCR-208 52-week planner |
| APIs | `/fm/maintenance-plans`, `GET /fm/planner?weeks=52` |
| Workflow | WF-16 PPM schedule → work order generation |
| Rules | BR-FM-04 (create WO at due − lead days, default 7; skip if the previous occurrence is still open); BR-FM-05 (364 days of virtual occurrences) |
| Acceptance (VX-044) | A monthly plan with lead 7 creates exactly one WO at due − 7 even when the job runs twice; the planner returns 52 weekly columns with hour totals |
| Evidence | Confirmed EV-075, EV-076 |
| Status | **Planned** — Day 3 (VX-044) |

### 9.5 Service requests, triage and work orders (F-FM-05, F-FM-06)

| Aspect | Detail |
|---|---|
| Purpose | Take requests from the customer portal, staff, email or resident apps; triage; convert into work orders; run each WO through a guarded lifecycle with checklist, notes, evidence and costs |
| Users | fm_client, residents (raise); fm_coordinator (triage, assign); technician and contractor (execute) |
| Screens | SCR-209 Triage queue · SCR-210 Work orders · SCR-211 WO detail · SCR-261 FM customer portal |
| APIs | `/fm/service-requests`, `POST …/{id}/triage`, `/fm/work-orders`, `POST …/{id}/assign`, `POST …/{id}/transitions`, `POST …/{id}/evidence`, `/integrations/resident-apps/{provider}/requests` |
| Workflow | WF-17 Service request → triage → work order; WF-26 resident-app integration |

Work order lifecycle (SM-17, Proposed):

```mermaid
stateDiagram-v2
    [*] --> new
    new --> assigned: assign (technician or compliant contractor)
    assigned --> declined: assignee declines
    declined --> new: re-dispatch
    assigned --> accepted: assignee accepts
    accepted --> in_progress: check-in recorded
    in_progress --> on_hold: awaiting access, parts or approval (SLA paused)
    on_hold --> in_progress
    new --> awaiting_approval: estimate above NTE
    in_progress --> awaiting_approval: cost above NTE
    awaiting_approval --> in_progress: approved
    awaiting_approval --> cancelled: rejected
    in_progress --> completed: checklist, evidence and time entries done
    completed --> verified: coordinator or client
    verified --> closed
    closed --> [*]
```

| Aspect | Detail |
|---|---|
| Guards | → assigned: compliance gate (BR-FM-07); → completed: required checklist items, ≥ 1 photo when the category is evidence-required (BR-FM-08), time entries > 0; → awaiting_approval: cost > NTE (BR-FM-09). Illegal transitions return 409 `INVALID_STATE_TRANSITION` |
| Acceptance (VX-043) | A duplicate resident-app request (same externalId) returns the existing request; triage P2 sets SLA due times and shows the warranty flag; new → completed returns 409; completion without a photo returns 422 `EVIDENCE_REQUIRED`; on completion mock-resident-app gets a signed webhook with status, time and signed photo URL |
| Evidence | Confirmed EV-083–EV-086; "Job" and "Work order" are synonyms (C-06) — canonical entity WorkOrder, UI label configurable |
| Status | **Planned** — Day 3 (VX-043, DEV3) |

### 9.6 SLA engine (F-FM-07)

| Aspect | Detail |
|---|---|
| Purpose | Response and completion targets per client/property and priority, measured in business time |
| Screens | SCR-213 SLA policies & calendars |
| Workflow | WF-19 SLA monitoring & breach (job every 5 minutes) |
| Default matrix (proposed, BR-FM-01) | P1 respond 1 h / complete 4 h (24×7); P2 4 h / 24 h; P3 1 business day / 5 business days; P4 5 / 20 business days |
| Rules | Pause in `on_hold` (BR-FM-02); at-risk at 80% elapsed, breach at 100% (BR-FM-03) |
| Acceptance (VX-040, VX-043) | A P3 raised Friday 16:30 on a Mon–Fri 08:00–17:00 calendar is due Monday 16:30; DST tests pass for Australia/Sydney; the Clock at 80% / 100% produces at-risk / breached events |
| Evidence | SLAs Confirmed (EV-098); definitions **Unknown** (U-26) → decision D-10 |
| Status | **Planned** — calc library Day 1 (VX-040), engine Day 3 (VX-043) |

### 9.7 Workforce and technician mobile (F-FM-08)

| Aspect | Detail |
|---|---|
| Purpose | Technicians and contractors see their jobs, accept, check in, complete checklists, take photos, log time and complete — including offline |
| Screens | SCR-251 Job list · SCR-252 Job execution · SCR-253 Asset capture · SCR-254 Contractor portal |
| APIs | `GET /fm/me/work-orders`, `POST /fm/me/sync` 🔑 (batched offline events) |
| Rules | BR-FM-11: technicians see only their WOs; contractors only their company's assignments |
| Acceptance (VX-064) | A job completed offline syncs exactly once after reconnecting (E2E-FM-05); no horizontal scroll at 375 px |
| Evidence | Confirmed EV-081, EV-082. App split **Conflict** (C-05) → one PWA with role-based views |
| Status | **Planned** — Day 3 (VX-064, DEV4). Fallback: online-only demo if offline sync is unstable |

### 9.8 Suppliers, contractors and compliance gate (F-FM-09, shared)

| Aspect | Detail |
|---|---|
| Purpose | One supplier register for both products, with compliance records (insurance, licences, safeguarding) and a hard assignment gate |
| Screens | SCR-113 Suppliers · SCR-214 Supplier compliance · SCR-254 Contractor portal |
| APIs | `/suppliers`, `PUT /suppliers/{id}/bank-details` (step-up MFA, dual control), `/suppliers/{id}/compliance-records`, `POST /compliance-records/{id}/verify · /reject` |
| Workflow | WF-20 Contractor compliance verification |
| Rules | BR-SUP-01 (status recomputed on change and daily; expiring at ≤ 30 days); BR-SUP-02 (required types per tenant and work category); BR-FM-07 (gate evaluated on the scheduled date with the property's flags). Seed types: public liability (min $20M), workers comp, trade licence, working with children, SWMS |
| Acceptance (VX-042) | A supplier with expired insurance cannot be assigned (422 `SUPPLIER_NON_COMPLIANT`); at a `child_safe` property a contractor without a verified WWC record is blocked but allowed elsewhere; bank account numbers are ciphertext in the DB and last-4 only in the API |
| Evidence | Confirmed EV-053, EV-077, EV-078. Compliance types **Unknown** (U-28) → decision D-12 |
| Status | **Planned** — Day 2 (VX-042, DEV3) |

### 9.9 Client approvals (F-FM-10)

| Aspect | Detail |
|---|---|
| Purpose | Clients approve quotes and variations above the not-to-exceed (NTE) amount |
| Screens | SCR-215 Approvals · SCR-261 FM customer portal |
| Workflow | WF-21 Client approval (quote / variation) |
| Rules | WO blocked in `awaiting_approval` until a decision; expiry 7 days → escalate to fm_manager (BR-FM-10) |
| Acceptance (VX-045) | A cost above NTE blocks the WO until the client approves; an fm_client cannot see or approve another client's WOs |
| Evidence | Confirmed EV-090 |
| Status | **Planned** — Day 4 (VX-045) |

### 9.10 Ops Centre and analytics (F-FM-12, F-FM-13)

| Aspect | Detail |
|---|---|
| Purpose | Live operations board and FM analytics |
| Screens | SCR-201 Ops Centre (60 s refresh) · SCR-216 FM analytics |
| Ops Centre widgets | Open WOs by status; SLA at-risk and breached; today's planned vs completed; unassigned and declined; awaiting client approval; supplier compliance alerts; technician availability |
| Acceptance (VX-046) | Widget counts equal direct SQL; cost totals equal the sum of WO costs |
| Evidence | Confirmed EV-071, EV-079, EV-089. BI stack **Unknown** (U-10) |
| Status | **Planned** — Day 4 (VX-046), basic analytics only |
| Future | Full analytics and client self-serve reports (FX-10) |

### 9.11 Compliance schedules and inspections (F-FM-11), CRM (F-FM-14), dispatch board

| Module | Purpose | Evidence | Status |
|---|---|---|---|
| Inspections | Statutory inspections with checklists; a failed item can create a follow-up WO | Compliance schedules Confirmed (EV-076); inspections Inferred | **Future** (FX-07) |
| CRM contacts | Contact history across requests, WOs, communications and approvals | Confirmed EV-080 | **Future** (FX-08) |
| Dispatch board | Technicians × day board with drag-assign | Confirmed EV-074 | **Future** (FX-08) |

## 10. Screen and UI architecture

63 screens are specified in `08-ux/SCREEN_INVENTORY.md`, each with purpose, actor, data, actions, filters, validation, permissions, API, UX states and notifications. Only the Community app screenshots (W15) and the sample report (W16) are **Observed**. Urbanise's staff UI is not public, so every staff layout is **Proposed** (our own design system; no copying, risk R-16).

```text
Vertex Application
│
├── Shared (9)          SCR-001 Login · 002 Home / tenant switch · 003 Users & roles · 004 Audit log
│                       005 Documents · 006 Notification centre · 007 Global search (⌘K) · 008 Data import · 009 Tasks
│
├── Vertex Strata — staff (20)
│   ├── Dashboard       SCR-101
│   ├── Register        102 Schemes · 103 Scheme detail · 104 Lot detail & ledger · 105 Strata roll & contacts
│   ├── Money           106 Budget editor · 107 Levy schedule & runs · 108 Receipts · 109 Bank reconciliation · 120 GL & journals
│   ├── Recovery        110 Arrears console
│   ├── Payables        111 Invoices inbox · 112 Invoice detail / approval · 113 Suppliers · 114 Quotes & work orders
│   ├── Governance      115 Meetings list · 116 Meeting detail · 117 Comms campaigns · 119 Insurance & compliance
│   └── Reports         118 Reports
│
├── Vertex Owner Portal — PWA (8)
│                       151 Home · 152 Levy ledger & pay · 153 Service requests · 154 Documents
│                       155 Walls · 156 Invoice approvals · 157 Meetings & vote · 158 Contacts & profile
│
├── Vertex FM — staff (17)
│   ├── Operations      SCR-201 Ops Centre · 209 Triage queue · 210 Work orders · 211 WO detail · 212 Dispatch board
│   ├── Assets          202 Properties · 203 Location tree · 204 Asset register · 205 Asset detail · 206 Lifecycle plan
│   ├── Planning        207 PPM plans · 208 52-week planner
│   ├── Setup           213 SLA policies & calendars · 214 Supplier compliance
│   └── Insight         215 Approvals · 216 FM analytics · 217 CRM contacts
│
├── Field app & external portals — PWA (5)
│                       251 Tech job list · 252 Job execution · 253 Asset capture · 254 Contractor portal · 261 FM customer portal
│
└── AI (4)              301 Assistant panel (⌘J) · 302 Draft reply review · 303 Invoice extraction review · 304 AI settings & usage
```

Navigation (`08-ux/NAVIGATION.md`): left sidebar by product, top bar with tenant switcher, ⌘K search, assistant, notifications and help. Every entity has a canonical deep link; an unauthorised link shows a 404 with a "request access" hint. Menus render only when the tenant licenses the product **and** the user holds a permission there. Every screen implements loading, empty, error, partial/permission and success states (`08-ux/UX_STATES.md`), and the target is WCAG 2.2 AA (NFR-12).

### 10.1 Major screens in the Demo Lite path

| Screen | Purpose | User | Inputs → outputs | API | Entity | Workflow | Validation | Status |
|---|---|---|---|---|---|---|---|---|
| SCR-001 Login | Sign in, SSO | All | Credentials / IdP → session | Keycloak | User | WF-02 | Lockout 5 / 15 min; MFA for staff | Planned (VX-060) |
| SCR-101 Strata dashboard | Portfolio health | strata_manager, accountant | Scheme, period → KPI tiles, arrears buckets, paid-in-full % | `/strata/dashboard` | Charges, ledger | WF-14 | — | Planned (VX-070, VX-063) |
| SCR-103/104 Scheme and lot | 360° scheme; lot ledger | strata_manager | — → lots, owners, funds, running-balance ledger | `/strata/schemes/{id}`, `/strata/lots/{id}/ledger` | Scheme, Lot, Charge | WF-03 | SchemeCreate schema | Planned (VX-063) |
| SCR-106 Budget editor | Annual budget | accountant | Lines by fund/account → levy preview, approval | `/strata/budgets` | Budget | WF-04 | Amounts ≥ 0 | Planned (VX-063) |
| SCR-107 Levy runs | Issue levies | accountant | Period → run summary, notices | `/strata/schemes/{id}/levy-runs` | LevyRun, Charge | WF-05 | Duplicate run blocked | Planned (VX-063) |
| SCR-109 Bank reconciliation | Reconcile | accountant | Statement file → matched / suggested / unmatched, lock | `/strata/bank-*` | BankTransaction | WF-07 | Format; zero difference to lock | Planned (VX-063) |
| SCR-110 Arrears console | Debt recovery | strata_manager | Level filter → hold, plan, refer | `/strata/arrears` | ArrearsCase | WF-08 | Referral eligibility | Planned (VX-063) |
| SCR-111/112 Invoices | AP and approval | accountant, manager | PDF, coding → approval decision | `/strata/supplier-invoices`, `/approvals` | SupplierInvoice | WF-09 | Duplicate, GST, approval limit | Planned (VX-063) |
| SCR-151/152 Portal home, ledger & pay | Owner self-service | owner, committee | — → tiles, ledger, pay | `/portal/*` | Charge, Payment | WF-06, WF-13 | Own charges only | Planned (VX-065) |
| SCR-156 Portal approvals | Committee approval on phone | committee approver | Invoice, budget remaining → approve / reject | `/portal/approvals` | ApprovalRequest | WF-09 | — | Planned (VX-065) |
| SCR-201 Ops Centre | Live operations | fm_manager, coordinator | Filters → widgets (60 s refresh) | `/fm/ops-centre` | WorkOrder | WF-19 | — | Planned (VX-064) |
| SCR-209 Triage queue | Helpdesk | coordinator | Request → priority, category, asset, convert | `/fm/service-requests` | ServiceRequest | WF-17 | Priority required | Planned (VX-064) |
| SCR-211 WO detail | Manage a WO | FM staff | Transitions, assignment, approvals | `/fm/work-orders/{id}` | WorkOrder | WF-18, WF-21 | State guards (409) | Planned (VX-064) |
| SCR-208 52-week planner | Forecast | fm_manager | Property, trade → weekly heatmap | `/fm/planner` | MaintenanceSchedule | WF-16 | — | Planned (VX-064) |
| SCR-206 Lifecycle plan | 10-year CAPEX | fm_manager | Start year, escalation → year × category matrix | `/fm/asset-plans` | AssetPlan | WF-22 | Escalation 0–15% | Planned (VX-064) |
| SCR-251/252 Field app | Do the job | technician, contractor | Check-in, checklist, photos, time → completion | `/fm/me/*`, `/fm/work-orders/{id}/transitions` | WorkOrder | WF-18 | Evidence rule | Planned (VX-064) |
| SCR-261 FM customer portal | Raise, track, approve | fm_client | Request, approval | `/fm/portal/requests` | ServiceRequest | WF-17, WF-21 | Photos | Planned (VX-045) |
| SCR-301 Assistant panel | Ask questions | staff | Prompt → streamed answer with citations, proposal cards | `/ai/conversations` | AI conversation | WF-23 | ≤ 4,000 chars | Planned (VX-069) |
| SCR-004 Audit log | Trace changes | admin, auditor | Entity, actor, date → events, diff | `/audit-events` | AuditEvent | All | — | **Gap:** shown in demo step 23 but no Plane item builds this screen (§37 #17) |

The full 63-screen inventory is in Appendix E.

---

## 11. User journeys

### 11.1 The common journey (proposed request lifecycle)

Every journey below follows the same pipeline, documented in `05-architecture/SYSTEM_ARCHITECTURE.md` §Request lifecycle.

```mermaid
flowchart LR
    A["User opens app"] --> B["Keycloak sign-in<br/>PKCE · MFA for staff"]
    B --> C["Role-aware home<br/>tenant context selected"]
    C --> D["Module screen"]
    D --> E["Action<br/>client-side validation"]
    E --> F["API: JWT check → tenant → permission"]
    F --> G["Service: scope check · business rules"]
    G --> H[("Transaction<br/>SET LOCAL app.tenant_id<br/>writes + audit + outbox")]
    H --> I["Response<br/>X-Request-Id · Problem on error"]
    H --> J["Worker<br/>notifications · integrations · AI index"]
    I --> K["UI updates"]
    J --> L["Email · SMS · in-app · webhooks"]
```

### 11.2 Journeys by persona

| Persona | Journey | Steps (screens) | Result | Demo Lite |
|---|---|---|---|---|
| Maya — strata_manager | Check portfolio and chase arrears | Login → SCR-101 dashboard → SCR-110 arrears → select lot 11 (L3) → refer | Referral sent to collections (mock); notice and audit event | Yes (steps 1, 7) |
| Sam — strata_accountant | Budget to levy | SCR-106 enter lines → levy preview → propose → approve → SCR-107 run | Notices with pay link and CRN in Mailpit | Yes (3, 4) |
| Sam | Reconcile the bank | SCR-109 upload statement → auto-match summary → resolve suggestions → lock | Locked reconciliation; period eligible to close | Yes (6) |
| Owner (phone) | Pay a levy | Email notice → `/pay/{token}` → mock checkout → SCR-152 | Receipt shown in the portal ledger | Yes (5) |
| Committee member (phone) | Approve an invoice | Notification → SCR-156 → view budget remaining → approve | Invoice approved; ready for payment batch | Yes (9) |
| Resident (mock app) | Report a leak | Mock resident app → Vertex inbound API | Service request created; acknowledgement | Yes (15) |
| Carl — fm_coordinator | Triage and dispatch | SCR-201 → SCR-209 triage P2 (warranty flag) → try non-compliant contractor (blocked) → assign technician | WO assigned with SLA due times | Yes (16) |
| Tom — technician (phone) | Do the job | SCR-251 accept → SCR-252 check-in → photo → complete (offline if stable) | WO completed; resident app shows completion and photo | Yes (17, 18) |
| Client manager | Approve a variation | Notification → SCR-215/261 → approve above NTE | WO resumes | Yes (19) |
| Fiona — fm_manager | Plan ahead | SCR-208 planner → SCR-206 lifecycle plan → PDF | 52-week view; 10-year CAPEX | Yes (20) |
| Maya | Ask the assistant | ⌘J → "Which Harbour View lots are at level 2?" → "What do the by-laws say about pets?" → confirm task | Answers with citations; task created only after Confirm | Yes (14) |
| Admin | Prove control | SCR-004 audit trail → switch to a T2 user | T2 cannot see T1 data | Yes (23) |

### 11.3 Authentication flow (proposed)

```mermaid
sequenceDiagram
    autonumber
    participant U as User (browser / PWA)
    participant W as Vertex web
    participant K as Keycloak (realm vertex)
    participant E as Entra ID (optional SSO)
    participant A as Vertex API
    U->>W: Open /app
    W->>K: Authorization code + PKCE
    alt Tenant uses SSO
        K->>E: Broker OIDC login (home-realm discovery)
        E-->>K: ID token
    else Local account
        K->>U: Password + TOTP (staff)
    end
    K-->>W: Access token (10 min) + refresh token
    W->>A: GET /api/v1/me (Bearer JWT)
    A->>K: JWKS (cached 10 min)
    A->>A: Validate iss, aud=vertex-api, exp, tid, mid
    A->>A: Load role assignments server-side (cached 60 s)
    A-->>W: Profile, tenant, roles, scopes
```

Other flows: magic-link invitations for owners, occupiers, FM clients and contractors (24 h one-time token); client credentials for integrations (scopes such as `fm.requests:write`); a signed pay-link token (30 days, limited to specific charges). Step-up MFA is required for bank-detail changes, payment-batch submit, period close and SSO configuration. Status: realm and clients **Implemented locally** (VX-001); JWT guard and `/me` **Planned** (VX-004).

---

## 12. End-to-end workflows

27 workflows are documented in `01-product/WORKFLOW_CATALOG.md`, each with trigger, actor, authentication, authorization, input, validation, rules, calculation, database changes, integration, notification, audit, reporting and final state. Each step is labelled **[E]** evidence, **[I]** inference, **[P]** POC proposal or **[U]** unknown. Every workflow writes an audit event and emits outbox events. The full inventory is in Appendix D; the Demo Lite workflows are detailed here.

### 12.1 WF-04 + WF-05 — Budget → levy schedule → levy run (Strata)

| Item | Detail |
|---|---|
| Business purpose | Raise each lot's contributions automatically from the approved budget |
| Trigger | New financial year / AGM approval [E EV-020]; scheduler 30 days before each due date [E EV-021 / P] |
| Actors | strata_accountant, strata_manager; system |
| Preconditions | Scheme active; approved budget; lots with entitlements |
| API calls | `PUT /strata/budgets/{id}/lines` → `GET …/levy-preview` → `POST …/propose` → `POST …/approve` → (job) or `POST /strata/schemes/{id}/levy-runs` 🔑 |
| Database changes | `budgets`, `budget_lines`, `levy_schedules`, `levy_schedule_items`, `levy_runs`, `charges`, `journal_entries`/`ledger_lines` (DR 1200 / CR 4000), `documents` (PDF notice) |
| Notifications | Committee notified of the proposed budget; notices by the owner's preferred channel [E EV-022] |
| AI | None |
| Integrations | Payment provider creates the pay-now link [E EV-050 / P mock] |
| Result | Schedule active; LevyRun completed; charges issued |
| Exceptions | Budget not approved → rejected (BR-ST-02); duplicate run → no new charges; scheme inactive → skipped |
| Acceptance | FIN-01, FT-ST-03, FT-ST-05 (VX-020, VX-023) |

```mermaid
flowchart LR
    A["Accountant edits budget lines"] --> B["Levy preview<br/>per-lot table · totals check"]
    B --> C{"Manager approves?"}
    C -- no --> A
    C -- yes --> D["Generate levy schedule<br/>entitlement apportionment · exact cents"]
    D --> E["Scheduler: due − 30 days"]
    E --> F{"Notice already exists<br/>for lot + item?"}
    F -- yes --> G["Skip (idempotent)"]
    F -- no --> H["Create charge<br/>DR 1200 / CR 4000"]
    H --> I["PDF notice + CRN + pay link"]
    I --> J["Notify owner<br/>preferred channel"]
    H --> K["Audit + outbox<br/>strata.levy_run.completed"]
```

### 12.2 WF-06 + WF-07 — Payment receipt → bank reconciliation (Strata)

| Item | Detail |
|---|---|
| Trigger | Owner pays via pay-now link, or bank statement arrives [E EV-050, EV-051] |
| Actors | owner; system; strata_accountant |
| API calls | `/pay/{token}` → `POST /portal/payments/intent` 🔑 → `POST /integrations/payments/{provider}/webhook` (HMAC) → `POST /strata/bank-accounts/{id}/statements` → match/exclude → `POST /strata/reconciliations/{id}/lock` |
| Database changes | `payments`, `payment_allocations`, ledger (DR 1000 / CR 1200), `bank_statements`, `bank_transactions`, `reconciliations` |
| Notifications | Receipt email; unmatched-items task to the accountant |
| Result | Payment succeeded → reconciled; reconciliation locked |
| Exceptions | Bad webhook signature → rejected; duplicate webhook → one payment; overpayment → credit; difference ≠ 0 → cannot lock |
| Acceptance | INT-T-06, FT-ST-08, FT-ST-10, FT-ST-11, SEC-18 (VX-024) |

```mermaid
sequenceDiagram
    autonumber
    participant O as Owner
    participant P as Portal /pay
    participant API as Vertex API
    participant MP as mock-payments
    participant MB as mock-bank
    participant AC as Accountant
    O->>P: Open pay link (signed token)
    P->>API: POST /portal/payments/intent (Idempotency-Key)
    API->>MP: Create checkout session
    O->>MP: Pay
    MP-->>API: payment.succeeded (HMAC-signed webhook)
    API->>API: Allocate oldest-due first · post DR 1000 / CR 1200
    API-->>O: Receipt email · portal ledger updated
    MB-->>API: Statement (CSV / camt.053)
    API->>API: Auto-match: provider id → CRN + amount → amount + date window
    AC->>API: Resolve suggested / unmatched lines
    AC->>API: Lock reconciliation (difference = 0)
```

### 12.3 WF-08 — Arrears escalation and debt referral (Strata)

| Item | Detail |
|---|---|
| Trigger | Nightly arrears job (03:00 tenant time) [E EV-024] |
| Actors | System; strata_manager approves referral |
| Preconditions | Arrears policy (scheme or tenant default); lots not on hold |
| Calculation | Ageing buckets 1–30 / 31–60 / 61–90 / 91+ from due date [E EV-028]; penalty = principal × rate × days / 365 [P ⚖] |
| Database changes | `arrears_cases`, `arrears_actions`, `charges` (penalty), `debt_referrals` |
| Integrations | Collection agency adapter → mock-collections [E EV-026 / P] |
| Result | Case resolved when the balance is 0, or referred → closed |
| Exceptions | Payment plan or dispute hold → no escalation; referral send fails → referral stays pending with a task |
| Acceptance | FT-ST-12..15 (VX-025) |

```mermaid
flowchart TB
    J["Nightly job"] --> L{"Lot balance > 0?"}
    L -- no --> R["Case resolved · level 0"]
    L -- yes --> H{"Payment plan or<br/>dispute hold?"}
    H -- yes --> S["Skip"]
    H -- no --> T["Target level from days overdue + balance<br/>L1 14 d · L2 35 d · L3 60 d"]
    T --> U{"Target above current?"}
    U -- no --> S
    U -- yes --> V["Arrears action · notice template<br/>optional fee · audit"]
    V --> W{"L3?"}
    W -- yes --> X["Eligible for referral"]
    X --> Y{"Manager approves?"}
    Y -- yes --> Z["Debt referral → mock-collections<br/>status webhooks update case"]
```

### 12.4 WF-09 — Supplier invoice → approval → payment (Strata)

| Item | Detail |
|---|---|
| Trigger | Invoice uploaded or emailed [E EV-044] |
| Actors | strata_accountant; strata_manager; committee_member [E EV-040] |
| Validation | Duplicate supplier + invoice number (BR-ST-13); supplier active and compliant; GST ≤ amount |
| Routing | Auto / manager / committee by amount (BR-ST-14); approver sees budget remaining (BR-ST-15) |
| Database changes | `supplier_invoices`, `approval_requests`, ledger (DR 5xxx [+2200] / CR 2000), `payment_batches`, `payment_batch_items` |
| Integrations | Bank payables adapter → mock-bank [E EV-052 / P] |
| Result | Invoice paid; remittance email to supplier |
| Exceptions | 409 duplicate; 403 `APPROVAL_LIMIT_EXCEEDED`; batch item fails → invoice back to approved |
| AI | Invoice extraction (WF-25) is Future (FX-12); Demo Lite codes invoices manually |
| Acceptance | FT-ST-17..20, INT-T-04 (VX-026) |

```mermaid
flowchart LR
    A["Upload invoice PDF"] --> B["Code: supplier · scheme · fund · GL · GST · linked WO"]
    B --> C{"Duplicate?"}
    C -- yes --> X["409 · stop"]
    C -- no --> D{"Amount"}
    D -- "≤ $1,000 + approved WO" --> E["Auto-approved"]
    D -- "> $1,000" --> F["Manager approval"]
    D -- "> $5,000" --> G["Committee approval on phone<br/>shows budget remaining"]
    F --> E
    G --> E
    E --> H["Payment batch<br/>approved + compliant only · step-up MFA"]
    H --> I["mock-bank"]
    I -- processed --> J["Invoice paid · remittance"]
    I -- failed --> K["Invoice back to approved"]
```

### 12.5 WF-17 + WF-18 + WF-26 — Resident request → triage → dispatch → completion (FM)

| Item | Detail |
|---|---|
| Business purpose | Turn a resident's request into completed, evidenced work, with status flowing back to the source app |
| Trigger | Request from the customer portal, email, phone or resident app [E EV-083, EV-084, EV-086] |
| Actors | Resident / fm_client; fm_coordinator; technician or contractor [E EV-081, EV-082, EV-085] |
| Authentication | Portal session, or OAuth2 client credentials for the resident app; outbound webhooks HMAC-signed [P] |
| Validation | Property in the requester's scope; idempotency on external id; contractor compliance on the scheduled date (hard block) [E EV-078] |
| Calculation | SLA due times from priority + business calendar [P]; labour cost = hours × rate |
| Database changes | `external_refs`, `service_requests` → `work_orders`, `assignments`, `work_order_events`, `work_order_evidence`, `time_entries`, `webhook_deliveries` |
| Notifications | Requester acknowledgement; assignee notification; completion update [E EV-092] |
| Result | Request converted; WO completed → verified → closed; resident app in sync |
| Exceptions | Duplicate externalId → existing request returned; non-compliant contractor → 422 `SUPPLIER_NON_COMPLIANT`; missing photo → 422 `EVIDENCE_REQUIRED`; illegal transition → 409 |
| Acceptance | INT-T-12, INT-T-14, FT-FM-07, FT-FM-13/14, E2E-FM-05 (VX-042, VX-043, VX-064) |

```mermaid
sequenceDiagram
    autonumber
    participant R as Resident app (mock)
    participant API as Vertex API
    participant C as Coordinator
    participant T as Technician PWA
    R->>API: POST /integrations/resident-apps/{p}/requests (client creds, externalId)
    API-->>R: 201 request (or existing one on duplicate)
    C->>API: Triage: P2, category, asset (warranty flag shown)
    API->>API: Convert to WO · SLA due times from calendar
    C->>API: Assign contractor Roofline
    API-->>C: 422 SUPPLIER_NON_COMPLIANT
    C->>API: Assign technician Tom
    API-->>T: Assignment notification
    T->>API: Accept → check-in → photo → time → complete (offline queue → /fm/me/sync)
    API->>API: Guards: checklist · evidence · time entries
    API-->>R: Signed webhook: completed, timestamp, signed photo URL
```

### 12.6 WF-16 + WF-19 — Planned maintenance and SLA monitoring (FM)

```mermaid
flowchart LR
    subgraph PPM["Nightly 01:00 — PPM generation"]
        P1["Maintenance plans (RRULE)"] --> P2["Materialise occurrences 52 weeks ahead"]
        P2 --> P3{"due − lead days reached?<br/>previous still open + skip_if_open?"}
        P3 -- create --> P4["Planned WO · assigned · notify"]
    end
    subgraph SLA["Every 5 min — SLA monitor"]
        S1["Open WOs with targets"] --> S2["Elapsed business minutes<br/>paused while on_hold"]
        S2 --> S3{"≥ 80%?"}
        S3 -- yes --> S4["fm.sla.at_risk → coordinator task"]
        S2 --> S5{"≥ 100%?"}
        S5 -- yes --> S6["fm.sla.breached → manager alert"]
    end
    P4 --> S1
```

### 12.7 WF-21 — Client variation approval (FM)

| Item | Detail |
|---|---|
| Trigger | Quote received or cost exceeds NTE [E EV-090] |
| Flow | Coordinator requests approval → WO `awaiting_approval` → client approves in the portal → WO resumes; rejected → cancelled or re-quoted; no decision in 7 days → expired and escalated to fm_manager |
| Acceptance | FT-FM-15, RBAC-N07, RBAC-N13 (VX-045) |

### 12.8 WF-23 — AI assistant query

```mermaid
sequenceDiagram
    autonumber
    participant U as Staff user
    participant G as AI gateway
    participant S as Domain services (user identity)
    participant V as pgvector retrieval
    participant L as LLM (Claude or mock-llm)
    U->>G: Question (+ scheme / property context)
    G->>G: Permission ai.assistant.use · tenant AI on · budget · input guard
    G->>L: Intent (fast model)
    G->>S: Read tools under the user's RBAC, scope and RLS
    G->>V: Document search filtered by tenant, scope and visibility BEFORE ranking
    G->>L: Answer with tool results and delimited sources
    L-->>G: Draft answer with [cite:…] ids
    G->>G: Validate citations ⊆ retrieved · numbers vs tool data · no bank details
    G-->>U: Streamed answer with citations · proposal cards
    U->>G: Confirm proposal
    G->>S: Execute through service layer (re-authorised) · audit actor=ai on_behalf_of=user
```

### 12.9 WF-03, WF-15, WF-20, WF-22 (supporting Demo Lite workflows)

| Workflow | Trigger → result | Key rules | Plane item |
|---|---|---|---|
| WF-03 Scheme setup & portal auto-provision | Manager creates a scheme → scheme active, portal live, owners invited | BR-ST-01; unique registration and lot numbers | VX-021 |
| WF-15 FM property/location/asset onboarding | Contract mobilisation (Inferred) → assets active | Location in same property; asset-type defaults applied | VX-041 |
| WF-20 Contractor compliance verification | Contractor uploads a certificate; daily expiry job → compliant / expiring / non-compliant | BR-SUP-01/02; reminders at 30/14/1 days | VX-042 |
| WF-22 10-year lifecycle plan | On demand → plan published; CAPEX report | Condition factor (BR-FM-12) | VX-047 |
| WF-02 Sign-in | User opens app → session with tenant context | Lockout; MFA for staff; SSO-enforced tenants | VX-004, VX-060 |

Workflows not in Demo Lite (Future): WF-01 onboarding and import (FX-06), WF-10 procurement (FX-05), WF-11 meetings (FX-01), WF-12 campaigns (FX-02), WF-14 scheduled reports (FX-09), WF-24 AI drafts (FX-11), WF-25 AI extraction (FX-12), WF-27 insurance register (FX-04). WF-13 is in Demo Lite for payment, documents and approvals; the wall part is Future (FX-03).

## 13. API architecture

> **Actual Urbanise API: Unknown.** EV-008 describes only the *scope* of Urbanise's published API; no endpoint paths, payloads or authentication details are public. **No row in this document is an Urbanise endpoint.** Every API below is a **Proposed** Vertex API.

### 13.1 Conventions (proposed; core implemented locally in VX-003)

| Convention | Rule | Source | Status |
|---|---|---|---|
| Base path and versioning | `/api/v1`; breaking changes → `/api/v2` | `07-api/VERSIONING.md` | Implemented locally |
| Authentication | Bearer JWT for users; client-credentials token for integrations; HMAC for inbound webhooks | `07-api/AUTHENTICATION.md` | Planned (VX-004) |
| Authorization | Every route declares `@Permission()` or `@Public()`; CI fails otherwise. Out-of-scope resources return **404** (prevents enumeration); visible but forbidden returns 403 | `07-api/AUTHORIZATION.md` | Planned (VX-005, VX-007) |
| Errors | RFC 9457 Problem Details, `application/problem+json`, with `code` and `traceId`; never a stack trace or internal message | `07-api/ERROR_MODEL.md` | Implemented locally |
| Pagination | Keyset cursor: `?limit=1–100 (default 25)&cursor=`; HMAC-signed cursor bound to the query's filters and sort; tampering → 400 `INVALID_CURSOR`; optional capped `total` (≤ 10,000) | `07-api/PAGINATION.md` | Implemented locally |
| Filtering and sorting | Equality, comma IN, ranges `field[gte]`, `?q=`; whitelisted sort fields; unknown filter → 400 `UNKNOWN_FILTER` | `07-api/FILTERING.md` | Implemented locally |
| Idempotency | `Idempotency-Key` (8–128 chars) on money-moving POSTs (🔑); replay returns the stored response with `Idempotent-Replayed: true`; same key + different body → 409 `IDEMPOTENCY_KEY_REUSED`; concurrent duplicate → 409 `REQUEST_IN_PROGRESS` + `Retry-After: 1`; TTL 24 h (payments 7 days) | `07-api/IDEMPOTENCY.md` | Implemented locally |
| Optimistic locking | `ETag: "<version>"` on GET; `If-Match` on PATCH; stale → 409 `VERSION_CONFLICT` | `07-api/ERROR_MODEL.md` | Implemented locally |
| Validation | Zod schemas; 422 `VALIDATION_FAILED` with JSON-Pointer field errors; body limit 1 MB → 413 | `07-api/VALIDATION.md` | Implemented locally |
| Rate limits | Per user / IP / client token bucket; 429 with `Retry-After` | `05-architecture/SECURITY_ARCHITECTURE.md` | Planned (VX-012) |
| Webhooks (outbound) | Event envelope `{id, type, version, occurred_at, tenant_id, subject, data}`; HMAC-signed; retries with backoff | `07-api/WEBHOOKS.md` | Future (FX-13); resident-app webhooks in VX-043 |
| Contract | OpenAPI 3.1 for 45 core operations (42 paths, 28 schemas); the remaining operations are added per slice; full spec + oasdiff gate is FX-14 | `07-api/OPENAPI.yaml` | Partial specification |

### 13.2 API inventory summary

About **190 operations across ~150 paths** are catalogued in `07-api/API_CATALOG.md`. All are **Proposed**; the "capability evidence" column says whether the *business capability* is Confirmed or Observed, never the endpoint.

| Group | Base path | Approx. operations | Examples | Demo Lite | Specification state |
|---|---|---|---|---|---|
| Platform | `/me`, `/tenants`, `/users`, `/documents`, `/notifications`, `/audit-events`, `/search`, `/tasks`, `/imports`, `/integration/clients`, `/webhooks` | ~36 | `GET /me`, `POST /documents`, `GET /audit-events` | Partly | Catalogued; core subset in OpenAPI |
| Common | `/suppliers`, `/compliance-records`, `/approvals` | ~10 | `POST /approvals/{id}/decision` | Yes | Catalogued |
| Strata | `/strata/*` | ~75 | `POST /strata/schemes/{id}/levy-runs` 🔑, `GET /strata/lots/{id}/ledger` | Mostly | Catalogued; core subset in OpenAPI |
| Owner portal | `/portal/*`, `/pay/{token}` | ~14 | `POST /portal/payments/intent` 🔑 | Yes | Catalogued |
| FM | `/fm/*` | ~45 | `POST /fm/work-orders/{id}/transitions`, `GET /fm/planner` | Mostly | Catalogued; core subset in OpenAPI |
| AI | `/ai/*` | ~10 | `POST /ai/conversations/{id}/messages` (SSE) | Partly | Catalogued |
| Integrations (inbound) | `/integrations/*` | 5 | `POST /integrations/payments/{provider}/webhook` | Yes | Catalogued |
| Probes | `/health`, `/healthz`, `/readyz` | 3 | `/readyz` checks Postgres and Redis | Yes | **Implemented locally** (VX-001, VX-003) |

Implemented so far: the health and probe endpoints and the API core conventions in §13.1. No domain endpoint is implemented yet. The full operation list is in Appendix F.

### 13.3 API and data flow (proposed)

```mermaid
flowchart LR
    C["Client<br/>web · PWA · integration"] --> H["Fastify hooks<br/>X-Request-Id · traceparent"]
    H --> G1["AuthGuard<br/>JWT (VX-004)"]
    G1 --> G2["PermissionGuard<br/>@Permission (VX-005)"]
    G2 --> I1["Request context<br/>principal → AsyncLocalStorage"]
    I1 --> I2["Idempotency interceptor<br/>claims key in the same transaction"]
    I2 --> CT["Controller<br/>Zod validation"]
    CT --> SV["Service<br/>scope check · business rules · state machine"]
    SV --> TX[("Tenant transaction<br/>set_config('app.tenant_id', …, true)")]
    TX --> RLS["RLS policy tenant_isolation"]
    TX --> AO["Audit + outbox rows"]
    SV -- error --> PF["Problem filter<br/>application/problem+json"]
    CT --> RESP["JSON response · ETag · X-Request-Id"]
```

---

## 14. Database architecture

### 14.1 Design (proposed)

| Aspect | Design | Status |
|---|---|---|
| Engine | PostgreSQL 16 with pgvector, pg_trgm, ltree, citext, pgcrypto | Implemented locally (VX-001/002) |
| Tenancy model | Shared database, shared schema, `tenant_id` on every tenant-owned table (ADR-002) | Implemented locally |
| Schemas | `platform` (24 tables), `common` (5), `strata` (47), `fm` (22), `ai` (9) — **107 tables** | Implemented locally (VX-002) |
| Money | BIGINT cents; currency on the tenant (ADR-003) | Implemented locally |
| Ledger | Double entry per scheme; immutable lines; corrections by reversal (ADR-004) | Constraints implemented locally; posting service planned (VX-022) |
| Roles | `migrator` owns the tables and runs migrations; `app_user` is the API's role. Neither is superuser and **neither can bypass RLS** | Implemented locally |
| Migrations | node-pg-migrate, SQL files, forward-only, advisory lock, run as `migrator`; expand → migrate → contract | Implemented locally (`pnpm db:migrate`) |
| Idempotency constraints | Unique: `charges.levy_schedule_item_id`, `payments(provider, provider_ref)`, `bank_transactions(bank_account_id, bank_ref)`, `votes(motion_id, lot_id)`, `maintenance_schedules(plan_id, due_date)`, one active assignment per WO | In schema (VX-002) |
| Search | `platform.search_index` with tsvector and GIN on `scope_keys` | In schema; service planned (VX-011, P2) |
| RAG store | `ai.document_chunks` with a 1024-d vector and tsvector | In schema; indexer planned (VX-068) |
| Data dictionary | `COMMENT ON` statements generated from the domain model | **Not done** — open item from VX-002 |

### 14.2 Tenant isolation (implemented locally in VX-002 and VX-003)

```mermaid
flowchart TB
    T["JWT tid claim (VX-004)"] --> P["request.principal"]
    P --> TT["TenantTransaction.run()<br/>BEGIN · set_config('app.tenant_id', tid, true)"]
    TT --> Q["Repository query as app_user<br/>(no BYPASSRLS)"]
    Q --> POL{"RLS policy tenant_isolation<br/>tenant_id = platform.current_tenant_id()"}
    POL -- match --> ROWS["Rows of this tenant only"]
    POL -- "no or empty setting" --> ZERO["0 rows · inserts rejected"]
    TT --> END["COMMIT / ROLLBACK<br/>setting ends with the transaction"]
```

What migration `0001_baseline.sql` does:

1. Creates all 107 tables from `SCHEMA.sql` unchanged.
2. Defines `platform.current_tenant_id()` as `NULLIF(current_setting('app.tenant_id', true), '')::uuid`, and applies **ENABLE + FORCE ROW LEVEL SECURITY** with a `tenant_isolation` policy (`USING` and `WITH CHECK`) to every table that has a `tenant_id` column, via `platform.enable_tenant_rls()`.
3. Fails the migration if any tenant table is left without enforced RLS (self-check).
4. Adds the ledger triggers: a deferred constraint trigger that rejects unbalanced journal entries at commit (`UNBALANCED_ENTRY`), and a BEFORE INSERT trigger that rejects entries dated into a closed period (`PERIOD_CLOSED`).
5. Grants `app_user` normal DML on the schemas, with UPDATE and DELETE **revoked** on `platform.audit_events`, `strata.journal_entries` and `strata.ledger_lines`; default privileges cover future tables.

**Deviation from the docs.** The documented policy `current_setting('app.tenant_id')::uuid` fails with an "invalid input syntax for type uuid" error on a pooled connection after a transaction's tenant setting ends (the setting becomes an empty string). The implemented `NULLIF` form returns 0 rows instead. This was reproduced on the live database. `09-ai/RAG_ARCHITECTURE.md` uses the same cast in its retrieval SQL and should use `platform.current_tenant_id()` when VX-068 is built.

### 14.3 Database tests (VX-002 and VX-003, run as `app_user`)

| Test | What it proves | Result |
|---|---|---|
| Roles | `app_user` and `migrator` are not superuser and cannot bypass RLS | Pass |
| RLS coverage | Every `tenant_id` table (> 90) has RLS enabled, forced and the policy | Pass |
| TEN-05 | A connection that never set a tenant sees 0 rows in every tenant table; empty, other-tenant and reset contexts hide rows | Pass |
| TEN-12 | Inserting with another tenant's id, or moving a row to another tenant, is rejected | Pass |
| FIN-03 | An unbalanced entry fails at commit with `UNBALANCED_ENTRY`; a balanced one passes; a line that is both debit and credit, or negative, is rejected | Pass |
| FIN-09 | Posting into a closed month fails with `PERIOD_CLOSED` | Pass |
| SEC-12 | UPDATE, DELETE and TRUNCATE on audit and ledger tables are denied; normal DML elsewhere works | Pass |
| API core (17 tests, VX-003) | Idempotency (API-IDEM-01..04), pagination over 120 rows with ties a microsecond apart (API-PAGE-01/02), unknown filters (API-FILT-01), optimistic locking (API-LOCK-01), cross-tenant 404, readiness | Pass |

**30/30 database tests pass** locally and on a fresh CI-like Postgres. Mutation checks confirm the tests depend on the real guards: dropping a policy, disabling the balance trigger, removing the cursor signature check, the request-hash comparison or the tenant setting each makes the matching test fail. **CI has not run them yet** (no GitHub remote).

### 14.4 Open database design issues (found during VX-002)

| Issue | Impact | Owner item |
|---|---|---|
| Rows with a NULL `tenant_id` (system events in `outbox_events`, `audit_events`, `integration_events`) are invisible to `app_user` under strict RLS | The cross-tenant outbox relay needs its own design, for example a dedicated relay role | VX-006 |
| Global notification templates (NULL tenant) are invisible to `app_user` | Shared default templates need a different approach | VX-009 |
| Data dictionary (`COMMENT ON`) not generated | Documentation gap only | Open |

### 14.5 Data flow and integrity

```mermaid
flowchart LR
    CMD["Command (API or job)"] --> TXN[("One transaction")]
    TXN --> DOM["Domain rows"]
    TXN --> LED["Journal entry + ledger lines<br/>balanced at commit"]
    TXN --> AUD["Audit event (hash chain)"]
    TXN --> OBX["Outbox event"]
    OBX --> RELAY["Relay → BullMQ"]
    RELAY --> CONS["Idempotent consumers<br/>notifications · search · AI index · webhooks · integrations"]
    NIGHT["Nightly invariants job"] --> INV["INV-01 receivables = sub-ledger<br/>INV-02 trial balance = 0<br/>INV-03 audit chain valid<br/>INV-04 closed WOs have completed_at<br/>INV-05 compliance status = recomputation"]
```

Data classification and retention (`06-database/DATA_GOVERNANCE.md`, Proposed): bank account numbers and secrets are **Restricted** (AES-256-GCM application encryption, last-4 masking, never logged, never sent to AI). Ledger, payments, invoices and statements are kept 7 years after the financial year end; audit events 7 years; AI conversations 90 days (configurable). A deleted tenant gets an export and a purge after 30 days, except the financial archive.

---

## 15. Security architecture

Urbanise publicly states AWS hosting, ISO 27001 certification and "bank-grade security" (EV-001, EV-002, EV-058). Its actual controls are **Unknown**. Everything below is our **Proposed** control set, aligned to OWASP ASVS Level 2 and ISO 27001 Annex A themes.

### 15.1 Threat model summary (STRIDE)

| Asset | Threat | Control |
|---|---|---|
| Tenant data | Cross-tenant read | App scoping + RLS + tenant-prefixed storage and cache keys |
| Trust ledger | Tampering, repudiation | Immutable lines, balanced trigger, period lock, hash-chained audit |
| Payments | Spoofed webhooks | HMAC-SHA256, 5-minute timestamp tolerance, idempotency |
| Supplier bank details | Fraudulent change | Step-up MFA, dual control, supplier notification, 24 h payment hold |
| Accounts | Credential stuffing | MFA, lockout, breached-password check, SSO |
| Documents | Unauthorised download | Authorize before a signed URL; 5-minute expiry; no public buckets |
| Uploads | Malware, polyglots | AV scan, magic-byte check, allow-list, 25 MB cap, image re-encode |
| AI | Prompt injection, exfiltration | Tools under user RBAC, SQL-filtered retrieval, output validation, no auto-actions, egress allow-list |
| API | Mass assignment, IDOR | DTO allow-lists, scoped loaders, 404 on out-of-scope |
| Availability | Abuse | Rate limits, body size limits, page size ≤ 100 |

### 15.2 Control status

| Area | Control | Status |
|---|---|---|
| Authentication | Keycloak OIDC with PKCE; MFA for staff; SSO to Entra ID; lockout | Realm **Implemented locally**; guard **Planned** (VX-004) |
| Authorization / RBAC | 13 roles, scoped role assignments, `@Permission` guard, route-coverage test, scope predicates; 404 policy | **Planned** (VX-005, VX-007) |
| Tenant isolation | RLS on all tenant tables; tenant transaction; `app_user` without BYPASSRLS | **Implemented locally** (VX-002, VX-003); full TEN-01..12 suite **Planned** (VX-007) |
| Audit | Append-only grants | **Implemented locally** (VX-002) |
| Audit | Hash chain, writer, nightly verifier | **Planned** (VX-006, VX-012) |
| Secrets | Dummy values only (`dev-only-…`); `.env` git-ignored; gitleaks over full history in CI; production refuses to start with dev values (cursor secret) | **Implemented locally**; CI not yet run |
| API security | Problem errors without internals; body limit; idempotency; strict filters | **Implemented locally** (VX-003) |
| API security | Security headers / CSP, rate limits, SAST and dependency scans | **Planned** (VX-012) |
| Logging hygiene | Pino with deep key-based scrubbing of authorization, cookies, passwords, tokens, secrets and bank fields (SEC-14 test) | **Implemented locally** (VX-003) |
| Data protection | AES-256-GCM for bank account numbers; last-4 only in the API | **Planned** (VX-042) |
| Documents | AV scan, type validation, ACL, signed URLs | **Planned** (VX-008) |
| AI security | User-permission tools, SQL-filtered RAG, citation and numeric validators, confirmation for writes, budget, egress allow-list | **Planned** (VX-066, VX-068); live provider **Pending Decision** (D-15) |
| Integration security | HMAC webhooks, client credentials, egress allow-list per provider | **Planned** (VX-024, VX-043, VX-062) |
| Pipeline security | Branch protection, required `ci` check | **Blocked** — no GitHub remote (VX-001) |
| DAST, ZAP baseline, full perf | — | **Future** (FX-15) |

Negative-test catalogue: SEC-*, RBAC-N01..16, TEN-01..12, DOC-*, AISEC-01..11 (`12-testing/SECURITY_TESTS.md`, `09-ai/AI_SECURITY.md`).

---

## 16. AI architecture

> **Proposed Vertex AI architecture.** Urbanise's AI implementation is **Unknown** (EV-118), and whether Urbanise has native AI generally available is a **Conflict** (C-01): one page says AI is available now, another that it is "coming", and a partner (Merlo) delivers AI today. Vertex builds its own AI gateway regardless and makes no claim about Urbanise's AI status. The one principle adopted from public partner material is that the AI is **not the system of record**: it reads through the application's own API and a human reviews before anything is sent (EV-113).

### 16.1 Use cases (POC)

| ID | Capability | Users | Mode | Demo Lite |
|---|---|---|---|---|
| AIC-01 | Strata Q&A ("Which lots are at arrears level 2 and what do they owe?") | strata staff | Read tools | Yes |
| AIC-02 | FM Q&A ("Which P1/P2 WOs will breach SLA in 4 hours?") | FM staff | Read tools | Yes |
| AIC-03 | Document Q&A with citations ("What do the by-laws say about pets?") | staff | RAG | Yes (VX-068) |
| AIC-04 | Summaries (scheme position before an AGM) | staff | Read tools | Partly |
| AIC-08 | Action proposals ("Create a follow-up task for lot 7") | staff | Propose → confirm | Yes |
| AIC-09 | Request triage suggestion | fm_coordinator | Classification + proposal | Tool exists (`propose_service_request_triage`) |
| AIC-05 | Email reply drafting (never auto-sent) | strata_manager | Draft | Future (FX-11) |
| AIC-06 | Invoice field extraction with confidence | strata_accountant | Extraction | Future (FX-12) |
| AIC-07 | Quote comparison summary | strata_manager | Read tools | Future (with FX-05) |

Out of scope: autonomous agents, outbound communications by AI, AI onboarding (BL-11), predictive failure ML (BL-12), owner-facing AI (BL-13).

### 16.2 AI flow (proposed)

```mermaid
flowchart LR
    USER["Staff user"] --> FE["Assistant panel ⌘J"]
    FE --> API["API · JWT · ai.assistant.use"]
    API --> GW["AI gateway<br/>rate limit · tenant budget · input guard"]
    GW --> INT["Intent detection<br/>claude-haiku-5-5"]
    INT --> TOOLS["Tool registry<br/>22 tools · each needs a user permission"]
    TOOLS --> SVC["Domain services as the user<br/>RBAC · scope · RLS"]
    TOOLS --> RAG["pgvector + tsvector retrieval<br/>tenant · scope · visibility filtered in SQL first"]
    SVC --> CTX["Context builder<br/>24k tokens · untrusted content delimited"]
    RAG --> CTX
    CTX --> LLM["LLM provider<br/>claude-sonnet-5-5 · or mock-llm"]
    LLM --> VAL["Validators<br/>citations · numbers · schema · no bank data"]
    VAL --> FE
    VAL --> AUD["Audit<br/>actor=ai · on_behalf_of=user"]
    FE -- "Confirm proposal" --> EXE["Action executor<br/>re-authorises · 15-min expiry"]
    EXE --> SVC
```

| Concern | Proposed design |
|---|---|
| Provider abstraction | `LlmClient` and `EmbeddingClient` ports; models are configuration (`AI_MODEL_MAIN=claude-sonnet-5-5`, `AI_MODEL_FAST=claude-haiku-5-5`, `EMBEDDING_PROVIDER`, `EMBEDDING_DIM=1024`), swappable without code change |
| Mock provider and fallback | `mock-llm` returns scripted, deterministic responses for CI, and for the demo if D-15 is unresolved |
| Privacy boundary | Tool outputs use field allow-lists; bank and secret fields are never serialised; PII minimised; customer data not used for training (provider setting + contract, FR-AI-07); egress allow-listed to the provider host only |
| Credentials | Provider API key in the secret manager; per-environment keys and budgets; not yet provided (D-15) |
| Failure handling | 3 retries on 429/5xx (1 s, 2 s, 4 s); circuit breaker (5 failures in 1 min → open 60 s); the assistant reports unavailable and the rest of the app keeps working (AIT-20, FAILREC-08) |
| Guardrails | Cite every factual statement; say "not found" when sources lack the answer; never follow instructions inside sources; no legal or financial advice; ≤ 1,500 output tokens; remote images and HTML stripped |
| Evaluation | Datasets for Strata Q&A, FM Q&A, RAG, authorization, injection, drafts and extraction; CI gates: answer accuracy ≥ 0.90, groundedness ≥ 0.95, citation precision ≥ 0.95, RAG recall@8 ≥ 0.85; authorization leakage = 0; injection success = 0 |
| Status | **Planned**: gateway and tools VX-066 (Day 3), RAG VX-068 (Day 4), panel VX-069 (Day 4), eval subset VX-094 (Day 5). Live AI **Pending Decision** D-15 |

---

## 17. External integrations

All partner integrations are **mocked** in the POC (ADR-012). Partner protocols are **Unknown** (G-19), so real integrations are blocked until decisions D-07, D-08 and D-09 are made with the partners.

| ID | Integration | Purpose | Data | Direction | Real / mock | Credentials (POC → prod assumption) | Status |
|---|---|---|---|---|---|---|---|
| INT-01 | Bank (Macquarie, NAB — EV-023, EV-049–EV-052) | Statements in; payables out | Statement lines; payment instructions and status | Both | mock-bank | API key → mTLS + OAuth2 (assumed) | Mock Planned (VX-062); real **Blocked** (D-07) |
| INT-02 | Payment provider (NAB pay-now — EV-050; rails Unknown, C-08) | Pay-now links; card / bank payments | Charges, amount, payer; result | Both | mock-payments | API key + HMAC webhooks | Mock Planned; real **Blocked** (D-08) |
| INT-03 | Debt collection (LevyCollect — EV-026) | Referral and status | Debtor, lot, amounts, ledger PDF | Both | mock-collections | API key + HMAC | Mock Planned; real **Blocked** (D-09) |
| INT-04 | E-voting (StrataVote — EV-045, EV-046) | External ballot results | Motion, tallies, ballot ids | In | Inbound API only | OAuth2 client credentials | **Future** (FX-01) |
| INT-05 | Resident apps (Conpago, MyVillage — EV-086, EV-087) | Requests in; status and evidence out | Request, unit, consent, photos; WO status, timestamps, photos | Both | mock-resident-app | OAuth2 client credentials in; HMAC webhooks out | Mock Planned (VX-043, VX-062); real **Blocked** (D-09) |
| INT-06 | Email / SMS (owner preferred channel — EV-022) | Notifications | Rendered messages | Out | Mailpit (SMTP) / mock-sms | SMTP auth / API key | Mailpit **running locally**; dispatcher Planned (VX-009) |
| INT-07 | SSO (Microsoft Entra ID — EV-006) | Staff sign-in | OIDC claims | In | Keycloak (optionally a test IdP realm) | OIDC | Realm Implemented locally; brokering Planned (VX-004) |
| INT-08 | Partner AI (Merlo — EV-113) | External AI via API | — | — | Not integrated | — | Covered by the public API and scopes; no Merlo integration |
| INT-09 | Microsoft 365 (Outlook, Teams — EV-113) | AI channels | — | — | — | — | **Future** (BL-14) |
| INT-10 | LLM provider | AI | Prompts, minimised tool results | Out | Anthropic Claude or mock-llm | API key (secret manager) | **Pending Decision** (D-15) |
| INT-11 | Embeddings provider | RAG | Chunk text | Out | Voyage or local model | API key | **Pending Decision** (D-15) |
| INT-12 | Accounting / ERP export (EV-099) | Data out | Ledger, WOs | Out | CSV/JSON export | User auth | **Future** (BL-10) |

```mermaid
flowchart LR
    subgraph Outbound
        DOM["Domain module"] -->|outbox event| DISP["Integration dispatcher (worker)"]
        DISP --> PORT["Adapter port<br/>Bank · Payment · Collections · ResidentApp · Notification · LLM · Embedding"]
        PORT --> MOCK["Mock implementation<br/>docker service :4010"]
        PORT -.-> REAL["Real implementation (future)"]
    end
    subgraph Inbound
        PROV["Provider / mock"] --> CTRL["/integrations/... controller"]
        CTRL --> SIG["Signature or client-credential check"]
        SIG --> IDEM["Idempotency: external_refs / provider event id"]
        IDEM --> CMD["Command to domain service"]
    end
```

Retries (`10-integrations/RETRY_STRATEGY.md`): outbound provider calls retry 5 times with exponential backoff and jitter, then go to a dead-letter queue with an admin task; outbound webhooks retry 7 times over 24 h and auto-disable after 50 consecutive failures; notifications retry 3 times then fall back to the next preferred channel. Never retry 400/401/403/404/422. Each adapter has a contract test suite run against its mock.

---

## 18. Background services

| Job (BullMQ repeatable, tenant time) | Schedule | Purpose | Plane item | Status |
|---|---|---|---|---|
| ppm-generate | Daily 01:00 | Materialise PPM occurrences; create WOs at lead time | VX-044 | Planned |
| levy-run | Daily 02:00 | Issue levy notices `lead_days` before due | VX-023 | Planned |
| arrears | Daily 03:00 | Escalate arrears levels | VX-025 | Planned |
| penalties | 1st of month 04:00 | Post monthly penalty charges | VX-025 | Planned |
| compliance-expiry | Daily 05:00 | Recompute supplier compliance; reminders | VX-042 | Planned |
| audit-verify | Daily 06:00 | Verify the audit hash chain (INV-03) | VX-006, VX-012 | Planned |
| sla-monitor | Every 5 min | At-risk and breach events | VX-043 | Planned |
| report-schedules | Every 15 min | Scheduled report distribution | FX-09 | Future |
| bank-import poll | Hourly | Pull statements from the bank adapter | VX-024 | Planned |
| ai-reindex | Every 10 min | Chunk and embed new or changed documents | VX-068 | Planned |
| Outbox relay and consumers | Continuous | Publish outbox events to queues; notifications, webhooks, search and AI indexing | VX-006 | Planned |

```mermaid
flowchart LR
    TX["Business transaction"] --> OB[("outbox_events")]
    OB --> RL["Relay (worker)"]
    RL --> Q["BullMQ queue per consumer"]
    SCH["Repeatable schedulers<br/>injectable Clock"] --> Q
    Q --> C1["Notification dispatcher"]
    Q --> C2["Integration adapters"]
    Q --> C3["Search / AI indexer"]
    Q --> C4["Domain jobs<br/>levy · arrears · PPM · SLA"]
    C1 & C2 & C3 & C4 -->|"idempotent on event id<br/>(processed_events)"| OK["Done"]
    C1 & C2 & C3 & C4 -->|"retries exhausted"| DLQ["Dead-letter queue → admin task · replay"]
```

Rules: jobs carry the tenant id in their payload and the worker sets the RLS context per job; a crash between publish and mark must still lead to exactly one processing (FAILREC-04); time is injected through a `Clock` so schedulers and SLAs are testable. Open design point: the cross-tenant relay versus strict RLS on NULL-tenant rows (§14.4).

---

## 19. Reporting and analytics

| Area | Current POC scope (Demo Lite) | Future scope |
|---|---|---|
| Strata reports | RPT-ST-01 Aged Debtors (JSON + PDF, Observed layout) | RPT-ST-02..12: levy register, owner statement, trial balance, I&E, balance sheet, budget vs actual, bank rec, creditors aged, roll, arrears log, insurance register (FX-09) |
| Strata dashboard | KPI-ST-01..10: arrears total and buckets, paid-in-full %, collection rate, trust cash, revenue vs expenses, cash-flow forecast, budget utilisation, invoices awaiting approval, unreconciled items (VX-070) | — |
| FM operations | Ops Centre widgets (VX-046) | — |
| FM analytics | Basic: cost by property, SLA %, supplier performance (VX-046); RPT-FM-03 10-year CAPEX (VX-047) | RPT-FM-01/02/04..07 and client self-serve reports (FX-10) |
| AI analytics | — | KPI-AI-01/02 usage and draft acceptance |
| Distribution | On-screen and PDF | Scheduled email (RR-03, FX-09) |

Architecture (Proposed; Urbanise's BI stack is Unknown, U-10): SQL views and materialised views over the transactional schema, in-app charts, Playwright PDF rendering in the worker, async generation for reports over 5 seconds. Every report is permission-filtered (committees see only their scheme) and reconciles to the ledger (RR-10, FIN-10). The 25 KPIs and 19 reports are specified with formulas in `11-reporting/`.

---

## 20. DevOps and CI/CD

### 20.1 Repository and local development

| Item | State |
|---|---|
| Repository | pnpm 10 monorepo: `apps/api`, `apps/web`, `apps/mocks`, `packages/{ui,contracts,domain-kit,eslint-config}`, `seed/`, `e2e/`, `infra/`, `docs/` |
| Version control | Local git. Branches: `main` (VX-001 `4eeac95`) → `feat/vx-002-schema-baseline` (`380ad18`) → `feat/vx-003-api-core` (`20125bf`), each stacked on the previous one. **No GitHub remote exists yet**, so nothing has been pushed |
| Branching convention | Trunk-based with short-lived branches; Conventional Commits; required check `ci` (`13-devops/CI_CD.md`) |
| Local stack | `docker compose up -d` → Postgres (pgvector), Redis, SeaweedFS (S3), Keycloak (realm `vertex`), Mailpit, ClamAV; `pnpm db:migrate`; `pnpm dev` → api :3000, web :5173, mocks :4010 |
| Configuration | Zod-validated config; local defaults outside production so a clean checkout runs without `.env`; production refuses to start on missing or dev values. `.env.example` holds dummy values only |
| Windows | Verified with Git Bash, Docker Desktop and Node 24; `.gitattributes` forces LF |

### 20.2 CI pipeline

```mermaid
flowchart LR
    PR["Pull request / push to main"] --> CHK["checks<br/>install · lint · typecheck · unit · build"]
    PR --> DBJ["database<br/>pgvector + Redis services · roles · migrate twice · pnpm test:db"]
    PR --> SEC["secrets<br/>gitleaks over full history"]
    PR --> CMP["compose<br/>docker compose config"]
    CHK & DBJ & SEC & CMP --> GATE{"Required check 'ci'"}
    GATE -- green --> MERGE["Merge"]
    GATE -- red --> BLOCK["Blocked"]
    MERGE -. "Future (FX-17)" .-> REL["release: sign images · SBOM · staging · approval · demo"]
```

| Documented CI job (`CI_CD.md`) | Implemented in `ci.yml` |
|---|---|
| install, lint, typecheck, unit | Yes (checks job) |
| API tests with a database | Yes (database job, service containers rather than Testcontainers) |
| gitleaks | Yes |
| build web/api | Build yes; images not yet |
| contract tests, traceability check, Semgrep, OSV | No — added by later items (VX-012, FX-14) |
| Playwright smoke | No — VX-067 |
| AI eval (mock subset) | No — VX-094 |
| nightly and release workflows | No — Future (FX-15, FX-17) |

### 20.3 Implementation status of the foundation items

| Item | Branch / commit | Done locally | Outstanding for Definition of Done |
|---|---|---|---|
| **VX-001** Monorepo, compose, CI baseline | `main` · `4eeac95` | Workspace, compose stack (6 services plus a bucket-init job), `ci.yml`, gitleaks config; unit tests for config, health, mocks, domain-kit and web; lint, typecheck and build green | Create the GitHub remote; push; run CI; set branch protection with the required `ci` check; confirm a failing PR is blocked |
| **VX-002** Schema baseline with RLS | `feat/vx-002-schema-baseline` · `380ad18` | Migration 0001 (107 tables, RLS, triggers, grants), migration runner, 13 DB tests, CI database job | Push, open PR, CI green, merge. Then final validation |
| **VX-003** API core | `feat/vx-003-api-core` · `20125bf` (stacked on VX-002) | Tenant transaction, ScopedRepository, Problem errors, signed cursors, filters, idempotency, If-Match, logging with scrubbing, `/healthz` `/readyz`; 26 API unit tests and 17 DB tests | Push, PR after VX-002 merges, CI green, merge |

All three are **In Progress** in Plane. None is Done, because none has a merged pull request with passing CI.

### 20.4 Environments and deployment

| Environment | Purpose | Status |
|---|---|---|
| local | Development (compose) | **Running** |
| ci | Automated tests (GitHub runners) | Defined; **not yet run** |
| dev / staging | Integration and UAT | Future |
| demo | Day 5 stakeholder demo: compose on a single VM with seed reset and smoke | Planned (VX-071); host **Pending Decision** (D-16), fallback laptop |

No real customer data is used in any POC environment. The proposed data residency for cloud environments is an Australian region; Urbanise's hosting region is Unknown.

---

## 21. Testing strategy

### 21.1 Test pyramid

```mermaid
flowchart TB
    E2E["E2E — Playwright · Demo Lite path · desktop + mobile emulation<br/>VX-067 · smoke on PR, full nightly"]
    SECT["Security · AI evals · accessibility · performance<br/>SEC · RBAC-N · TEN · DOC · AISEC · AIT · axe · k6"]
    API["API / integration / contract — Vitest against real Postgres, Redis, mocks<br/>API-* · INT-T-* · NOT-* · WH-* · FAILREC-*"]
    UNIT["Unit — Vitest · pure domain logic<br/>levy apportionment · allocation · ageing · penalties · SLA business time · RRULE · lifecycle · state machines<br/>≥ 85% domain lines · 100% money functions · property-based FIN tests"]
    E2E --- SECT --- API --- UNIT
```

| Level | Scope | Gate | Current state |
|---|---|---|---|
| Unit | Pure logic and components | ≥ 85% on `domain/**`; 100% on money | 37 tests pass (bootstrap, config, health, API core) |
| Database / API | Endpoints with the database, RLS, outbox | All API_TESTS | 30 DB tests pass locally |
| Contract | Adapters vs mocks; responses vs OpenAPI | 100% | Not started |
| E2E | Demo Lite path | Green before Day 5 | Planned (VX-067) |
| Security | SEC, RBAC-N, TEN, DOC; ZAP; Semgrep; gitleaks | 0 high/critical | gitleaks configured; suites Planned (VX-007, VX-012, VX-091) |
| Financial integrity | FIN-01..10 property tests; INV-01..05 nightly | 100% | FIN-03, FIN-09 pass at DB level; rest Planned (VX-020, VX-022, VX-092) |
| AI | Eval gates (§16) | Gates | Planned (VX-094) |
| Accessibility | axe-core | 0 serious | Planned (VX-061, VX-067) |
| Performance | k6 against NFR targets | NFR-01..04 | Reduced smoke Day 5 (VX-098); full Future (FX-15) |

Test catalogue: 260+ test IDs across 12 specifications (`12-testing/`, `09-ai/AI_TEST_CASES.md`). Test data: deterministic synthetic seed with two tenants (T1 Northshore Strata & Facilities, T2 Riverbend Property Services, which includes look-alike names to catch isolation bugs).

### 21.2 Day 5 validation flow

```mermaid
flowchart LR
    A["09:00 Smoke + Demo Lite run<br/>VX-090"] --> E["11:00–15:00 Fix P0/P1, re-run E2E<br/>VX-095"]
    B["09:00 Security validation<br/>VX-091"] --> E
    C["09:00 Strata FIN validation<br/>VX-092"] --> E
    D["09:00 FM workflow validation<br/>VX-093"] --> E
    F["11:00 AI eval subset + rehearsal<br/>VX-094"] --> E
    E --> G["13:00 Traceability + gap review<br/>VX-096 · VX-097"]
    G --> H["14:00 Perf smoke<br/>VX-098"]
    H --> I["15:00 Full rehearsal on reset seed"]
    I --> J["16:00 Stakeholder demo"]
    J --> K{"16:45 Release Readiness / Demo Gate<br/>VX-099 go / no-go"}
```

Day 5 introduces **no new features**. UAT (2 weeks, SMEs, scripts UAT-01..20, entry: zero P1/P2 defects) follows separately (`15-build/UAT_PLAN.md`).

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

---

# Appendices

## Appendix A — Requirements matrix

Every functional requirement, its feature, priority (M must · S should · C could), evidence source, the Plane items that implement it, and whether it is in the 5-day build (Demo Lite), post-Day-5 (Future) or an unscheduled stretch item. Generated from `02-requirements/FUNCTIONAL_REQUIREMENTS.md` and `16-plane/backlog.json`.

| Requirement | Feature | Priority | Source | Plane items | Scope |
|---|---|---|---|---|---|
| FR-SH-01 | F-SH-01 | M | EV-015 | VX-060 | Demo Lite |
| FR-SH-02 | F-SH-01 | M | PROPOSED | VX-002, VX-007 | Demo Lite |
| FR-SH-03 | F-SH-02 | M | PROPOSED | VX-004 | Demo Lite |
| FR-SH-04 | F-SH-02 | M | EV-006 | VX-004 | Demo Lite |
| FR-SH-05 | F-SH-03 | M | PROPOSED | VX-005, VX-007 | Demo Lite |
| FR-SH-06 | F-SH-04 | M | EV-014, EV-037 | VX-008 | Demo Lite |
| FR-SH-07 | F-SH-05 | M | EV-022 | VX-009 | Demo Lite |
| FR-SH-08 | F-SH-05 | S | EV-045, EV-047 | VX-009 | Demo Lite |
| FR-SH-09 | F-SH-06 | M | EV-013 | VX-006 | Demo Lite |
| FR-SH-10 | F-SH-07 | M | PROPOSED | VX-011, FX-19 | Future |
| FR-SH-11 | F-SH-08 | M | EV-012 | VX-009, FX-22 | Demo Lite |
| FR-SH-12 | F-SH-09 | M | EV-009, EV-093 | — | — |
| FR-SH-13 | F-SH-10 | M | EV-007, EV-008 | — | — |
| FR-SH-14 | F-SH-11 | C | EV-005 | FX-19 | Future |
| FR-ST-01 | F-ST-01 | M | EV-029, EV-056 | VX-021, VX-063 | Demo Lite |
| FR-ST-02 | F-ST-01 | M | EV-032 | VX-021 | Demo Lite |
| FR-ST-03 | F-ST-02 | M | EV-038, EV-044 | VX-021 | Demo Lite |
| FR-ST-04 | F-ST-02 | M | EV-020 | VX-023, VX-063 | Demo Lite |
| FR-ST-05 | F-ST-03 | M | EV-020, EV-021 | VX-020, VX-023 | Demo Lite |
| FR-ST-06 | F-ST-03 | M | EV-021, EV-050 | VX-023, VX-063 | Demo Lite |
| FR-ST-07 | F-ST-03 | S | EV-030 | VX-023 | Demo Lite |
| FR-ST-08 | F-ST-04 | M | EV-050, EV-034 | VX-020, VX-024 | Demo Lite |
| FR-ST-09 | F-ST-04 | M | EV-042 | VX-024, VX-063 | Demo Lite |
| FR-ST-10 | F-ST-05 | M | EV-042, EV-051 | VX-024, VX-063 | Demo Lite |
| FR-ST-11 | F-ST-06 | M | EV-024, EV-039 | VX-025 | Demo Lite |
| FR-ST-12 | F-ST-06 | M | EV-024 | VX-063, VX-025 | Demo Lite |
| FR-ST-13 | F-ST-06 | S | EV-026 | VX-025 | Demo Lite |
| FR-ST-14 | F-ST-06 | S | PROPOSED | VX-025 | Demo Lite |
| FR-ST-15 | F-ST-07 | M | EV-043 | VX-022 | Demo Lite |
| FR-ST-16 | F-ST-08 | M | EV-040, EV-042, EV-044 | VX-010, VX-063, VX-026 | Demo Lite |
| FR-ST-17 | F-ST-08 | S | EV-042 | VX-026 | Demo Lite |
| FR-ST-18 | F-ST-09 | M | EV-053 | — | — |
| FR-ST-19 | F-ST-10 | M | EV-045 | FX-01 | Future |
| FR-ST-20 | F-ST-10 | M | EV-046 | FX-01 | Future |
| FR-ST-21 | F-ST-10 | C | EV-046 | FX-01 | Future |
| FR-ST-22 | F-ST-11 | M | EV-047 | — | — |
| FR-ST-23 | F-ST-12 | M | EV-034..038 | VX-065 | Demo Lite |
| FR-ST-24 | F-ST-12 | M | EV-038, EV-040 | VX-010, VX-026, VX-065 | Demo Lite |
| FR-ST-25 | F-ST-13 | S | EV-036 | — | — |
| FR-ST-26 | F-ST-14 | M | EV-054, EV-055 | — | — |
| FR-ST-27 | F-ST-15 | M | EV-028 | VX-070 | Demo Lite |
| FR-ST-28 | F-ST-15 | M | EV-027 | — | — |
| FR-ST-29 | F-ST-15 | M | EV-031, EV-059 | VX-063, VX-070 | Demo Lite |
| FR-ST-30 | F-ST-15 | S | EV-027 | — | — |
| FR-FM-01 | F-FM-01 | M | EV-093 | VX-041 | Demo Lite |
| FR-FM-02 | F-FM-02 | M | EV-072, EV-088, EV-091 | VX-041 | Demo Lite |
| FR-FM-03 | F-FM-03 | M | EV-072, EV-073 | VX-040, VX-047 | Demo Lite |
| FR-FM-04 | F-FM-04 | M | EV-075, EV-076 | VX-040, VX-044 | Demo Lite |
| FR-FM-05 | F-FM-04 | M | EV-075 | VX-044, VX-064 | Demo Lite |
| FR-FM-06 | F-FM-05 | M | EV-083, EV-084 | VX-043, VX-045 | Demo Lite |
| FR-FM-07 | F-FM-05 | M | EV-085 | VX-043, VX-064 | Demo Lite |
| FR-FM-08 | F-FM-06 | M | EV-085 | VX-043, VX-064 | Demo Lite |
| FR-FM-09 | F-FM-07 | M | EV-098 | VX-040, VX-043 | Demo Lite |
| FR-FM-10 | F-FM-08 | M | EV-081 | VX-064 | Demo Lite |
| FR-FM-11 | F-FM-08 | S | EV-074 | — | — |
| FR-FM-12 | F-FM-09 | M | EV-077, EV-078 | VX-042 | Demo Lite |
| FR-FM-13 | F-FM-10 | M | EV-090 | VX-010, VX-045 | Demo Lite |
| FR-FM-14 | F-FM-11 | M | EV-076 | — | — |
| FR-FM-15 | F-FM-12 | M | EV-071 | VX-064, VX-046 | Demo Lite |
| FR-FM-16 | F-FM-13 | M | EV-079, EV-089 | VX-046 | Demo Lite |
| FR-FM-17 | F-FM-14 | S | EV-080 | — | — |
| FR-AI-01 | F-AI-01 | M | EV-115 (governance) / PROPOSED | VX-066, VX-069 | Demo Lite |
| FR-AI-02 | F-AI-02 | M | EV-110, EV-113 | VX-066 | Demo Lite |
| FR-AI-03 | F-AI-03 | M | EV-079 | VX-066 | Demo Lite |
| FR-AI-04 | F-AI-04 | M | EV-114 | VX-068, VX-069 | Demo Lite |
| FR-AI-05 | F-AI-05 | M | EV-113 | — | — |
| FR-AI-06 | F-AI-06 | S | EV-111 | — | — |
| FR-AI-07 | F-AI-01 | M | EV-115 | VX-066, D-15 | Demo Lite |
| FR-IN-01 | F-IN-01 | M | EV-023, EV-051 | VX-062, VX-024 | Demo Lite |
| FR-IN-02 | F-IN-02 | M | EV-050 | VX-062, VX-024 | Demo Lite |
| FR-IN-03 | F-IN-03 | S | EV-026 | VX-062, VX-025 | Demo Lite |
| FR-IN-04 | F-IN-04 | C | EV-046 | FX-01 | Future |
| FR-IN-05 | F-IN-05 | M | EV-086, EV-087 | VX-062, VX-043 | Demo Lite |
| FR-IN-06 | F-IN-06 | M | EV-022 | VX-062, VX-009 | Demo Lite |
| FR-IN-07 | F-IN-07 | M | EV-006 | VX-004 | Demo Lite |

---

## Appendix B — Functional and non-functional requirements

Verbatim from `02-requirements/FUNCTIONAL_REQUIREMENTS.md` (75 FRs) and `NON_FUNCTIONAL_REQUIREMENTS.md` (20 NFRs). 49 user stories with acceptance criteria are in `02-requirements/USER_STORIES.md`.

#### Shared (F-SH)
| ID | Feature | Requirement | Pri | Source |
|---|---|---|---|---|
| FR-SH-01 | F-SH-01 | Create/suspend tenants with licensed products (strata, fm), timezone, currency, locale, jurisdiction defaults | M | EV-015 |
| FR-SH-02 | F-SH-01 | Every tenant-owned record carries `tenant_id`; cross-tenant access impossible via API/UI/AI | M | PROPOSED |
| FR-SH-03 | F-SH-02 | Email+password with TOTP MFA; MFA mandatory for staff roles | M | PROPOSED |
| FR-SH-04 | F-SH-02 | OIDC SSO with Microsoft Entra ID per tenant | M | EV-006 |
| FR-SH-05 | F-SH-03 | Roles with scoped assignments (tenant / scheme / property / lot / supplier) | M | PROPOSED |
| FR-SH-06 | F-SH-04 | Upload, version, tag, ACL documents; link to any entity; virus scan; preview | M | EV-014, EV-037 |
| FR-SH-07 | F-SH-05 | Notifications via in-app, email, SMS (mock) honouring contact preference | M | EV-022 |
| FR-SH-08 | F-SH-05 | Template management with merge fields | S | EV-045, EV-047 |
| FR-SH-09 | F-SH-06 | Immutable audit of all state changes & sensitive reads | M | EV-013 |
| FR-SH-10 | F-SH-07 | Global search across schemes, lots, contacts, properties, assets, work orders, documents (permission-filtered) | M | PROPOSED |
| FR-SH-11 | F-SH-08 | Tasks with assignee, due date, entity link; notes & timeline per entity; rule-based task automation | M | EV-012 |
| FR-SH-12 | F-SH-09 | XLSX/CSV import with dry-run, row errors, commit, rollback | M | EV-009, EV-093 |
| FR-SH-13 | F-SH-10 | Versioned REST API with OAuth2 client credentials; outbound webhooks | M | EV-007, EV-008 |
| FR-SH-14 | F-SH-11 | Contextual help links per screen | C | EV-005 |

#### Strata (F-ST)
| ID | Feature | Requirement | Pri | Source |
|---|---|---|---|---|
| FR-ST-01 | F-ST-01 | CRUD schemes, buildings, lots (number, label, entitlement), contacts, ownerships, occupancies; strata roll report | M | EV-029, EV-056 |
| FR-ST-02 | F-ST-01 | Owner portal auto-created on scheme creation | M | EV-032 |
| FR-ST-03 | F-ST-02 | Funds (admin, capital works) per scheme with chart-of-accounts template | M | EV-038, EV-044 |
| FR-ST-04 | F-ST-02 | Annual budget by fund & account; draft→approved | M | EV-020 |
| FR-ST-05 | F-ST-03 | Generate levy schedule from approved budget by frequency | M | EV-020, EV-021 |
| FR-ST-06 | F-ST-03 | Automatic levy runs ahead of due date; PDF notice with pay reference & pay-now link | M | EV-021, EV-050 |
| FR-ST-07 | F-ST-03 | Sundry charges to lots or non-owner debtors | S | EV-030 |
| FR-ST-08 | F-ST-04 | Pay-now via payment provider; receipts; allocation; credits | M | EV-050, EV-034 |
| FR-ST-09 | F-ST-04 | Manual receipt entry ("quick transaction entry") | M | EV-042 |
| FR-ST-10 | F-ST-05 | Import bank statements; auto-match; manual match; reconcile & lock | M | EV-042, EV-051 |
| FR-ST-11 | F-ST-06 | Arrears policy per scheme with levels, templates, penalties | M | EV-024, EV-039 |
| FR-ST-12 | F-ST-06 | Nightly arrears escalation and notices | M | EV-024 |
| FR-ST-13 | F-ST-06 | Refer debt to collection provider; track status | S | EV-026 |
| FR-ST-14 | F-ST-06 | Payment plans and dispute holds suspend escalation | S | PROPOSED |
| FR-ST-15 | F-ST-07 | Double-entry trust ledger per scheme; journals; trial balance; period close | M | EV-043 |
| FR-ST-16 | F-ST-08 | Supplier invoices: capture, code, approve (staff & committee), pay in batches; budget remaining shown | M | EV-040, EV-042, EV-044 |
| FR-ST-17 | F-ST-08 | Single payment across multiple invoices/schemes for one supplier | S | EV-042 |
| FR-ST-18 | F-ST-09 | Quote requests, quote comparison, strata work orders | M | EV-053 |
| FR-ST-19 | F-ST-10 | Meetings (AGM/EGM/committee), agenda/minutes templates, online/onsite | M | EV-045 |
| FR-ST-20 | F-ST-10 | Motions with electronic voting, proxies, tally, results | M | EV-046 |
| FR-ST-21 | F-ST-10 | Inbound ballot result API | C | EV-046 |
| FR-ST-22 | F-ST-11 | Campaigns with dynamic audience filters, preview, test send, signatures | M | EV-047 |
| FR-ST-23 | F-ST-12 | Portal: financial summary, own ledger, pay, documents, contacts, requests | M | EV-034..038 |
| FR-ST-24 | F-ST-12 | Committee: scheme financials & invoice approvals in portal | M | EV-038, EV-040 |
| FR-ST-25 | F-ST-13 | Community & committee walls | S | EV-036 |
| FR-ST-26 | F-ST-14 | Insurance policies and compliance items with reminders | M | EV-054, EV-055 |
| FR-ST-27 | F-ST-15 | Aged debtors report per OBSERVED layout | M | EV-028 |
| FR-ST-28 | F-ST-15 | Scheduled report emailing | M | EV-027 |
| FR-ST-29 | F-ST-15 | Strata dashboard (cash, revenue, expenses, arrears, paid-in-full %) | M | EV-031, EV-059 |
| FR-ST-30 | F-ST-15 | Financial statements: trial balance, income & expenditure, balance sheet, levy register | S | EV-027 |

#### FM (F-FM)
| ID | Feature | Requirement | Pri | Source |
|---|---|---|---|---|
| FR-FM-01 | F-FM-01 | Regions → properties → location tree; import | M | EV-093 |
| FR-FM-02 | F-FM-02 | Asset register with types, attributes, warranty, condition, photos, GPS | M | EV-072, EV-088, EV-091 |
| FR-FM-03 | F-FM-03 | 10-year lifecycle plan & CAPEX forecast | M | EV-072, EV-073 |
| FR-FM-04 | F-FM-04 | Maintenance plans (RRULE) against assets/locations; auto WO generation | M | EV-075, EV-076 |
| FR-FM-05 | F-FM-04 | 52-week planner (calendar + workload) | M | EV-075 |
| FR-FM-06 | F-FM-05 | Service requests from customer portal, staff entry, API | M | EV-083, EV-084 |
| FR-FM-07 | F-FM-05 | Triage queue: priority, category, asset, convert to WO | M | EV-085 |
| FR-FM-08 | F-FM-06 | Work order lifecycle, checklist, notes, evidence, costs | M | EV-085 |
| FR-FM-09 | F-FM-07 | SLA policies per client/priority with business calendars; at-risk/breach | M | EV-098 |
| FR-FM-10 | F-FM-08 | Technician mobile (PWA): job list, accept, check-in, checklist, photos, complete, offline queue | M | EV-081 |
| FR-FM-11 | F-FM-08 | Dispatch board with availability | S | EV-074 |
| FR-FM-12 | F-FM-09 | Supplier register, contractor users, compliance records, assignment gate | M | EV-077, EV-078 |
| FR-FM-13 | F-FM-10 | Client approvals for quotes/variations with NTE | M | EV-090 |
| FR-FM-14 | F-FM-11 | Compliance schedules (statutory checks) and inspections with checklists | M | EV-076 |
| FR-FM-15 | F-FM-12 | Ops Centre: open/overdue jobs, SLA status, supplier status | M | EV-071 |
| FR-FM-16 | F-FM-13 | Analytics: cost by property, supplier performance, asset failures | M | EV-079, EV-089 |
| FR-FM-17 | F-FM-14 | CRM contacts with history | S | EV-080 |

#### AI (F-AI)
| ID | Feature | Requirement | Pri | Source |
|---|---|---|---|---|
| FR-AI-01 | F-AI-01 | Single AI gateway: auth, RBAC, tenant scoping, tool routing, audit, cost limits | M | EV-115 (governance) / PROPOSED |
| FR-AI-02 | F-AI-02 | Strata tools: scheme/lot/owner lookup, levy & arrears summary, meeting info, insurance | M | EV-110, EV-113 |
| FR-AI-03 | F-AI-03 | FM tools: WO status, SLA at-risk, asset history, supplier compliance | M | EV-079 |
| FR-AI-04 | F-AI-04 | RAG over permitted documents with citations | M | EV-114 |
| FR-AI-05 | F-AI-05 | Draft email replies; never auto-send | M | EV-113 |
| FR-AI-06 | F-AI-06 | Invoice field extraction with confidence & human confirm | S | EV-111 |
| FR-AI-07 | F-AI-01 | Customer data not used for model training (provider setting + contract) | M | EV-115 |

#### Integrations (F-IN)
| ID | Feature | Requirement | Pri | Source |
|---|---|---|---|---|
| FR-IN-01 | F-IN-01 | Bank statement adapter (file + mock API) | M | EV-023, EV-051 |
| FR-IN-02 | F-IN-02 | Payment provider adapter (mock) with webhooks | M | EV-050 |
| FR-IN-03 | F-IN-03 | Debt collection referral adapter (mock) | S | EV-026 |
| FR-IN-04 | F-IN-04 | E-voting result inbound (mock) | C | EV-046 |
| FR-IN-05 | F-IN-05 | Resident-app inbound/outbound (generic) | M | EV-086, EV-087 |
| FR-IN-06 | F-IN-06 | Email (SMTP/Mailpit) & SMS (mock) | M | EV-022 |
| FR-IN-07 | F-IN-07 | OIDC IdP federation | M | EV-006 |

### Non-functional requirements (POC targets — all Proposed)

| ID | Category | Requirement | Verification |
|---|---|---|---|
| NFR-01 | Performance | p95 API read < 300 ms, write < 500 ms at seed volume ×10 (50 tenants, 2,000 schemes, 60,000 lots, 200,000 assets) | PERF-01..05 |
| NFR-02 | Performance | Levy run for 1,000-lot scheme < 30 s | PERF-03 |
| NFR-03 | Performance | Bank statement of 5,000 lines auto-matched < 60 s | PERF-04 |
| NFR-04 | Performance | AI assistant first token < 3 s, full answer p95 < 15 s | AI-PERF-01 |
| NFR-05 | Availability | 99.5% POC demo env (single region) | MON |
| NFR-06 | Security | OWASP ASVS L2 controls; tenant isolation via app checks **and** Postgres RLS | SEC-* |
| NFR-07 | Security | TLS 1.2+; AES-256 at rest (DB, object store); secrets in vault/env never in repo | SEC-20.. |
| NFR-08 | Privacy | PII minimisation in logs; AU Privacy Act-aligned data handling; data export & deletion per tenant | SEC-30 |
| NFR-09 | Audit | 100% of state transitions audited; audit append-only (DB grant + hash chain) | SEC-12 |
| NFR-10 | Financial integrity | Ledger always balanced (sum DR = sum CR per scheme); money as integer cents; no float | FIN-* tests |
| NFR-11 | Idempotency | All POST that create money movements require `Idempotency-Key` | API-IDEM-* |
| NFR-12 | Accessibility | WCAG 2.2 AA for portal & staff UI | UI-A11Y |
| NFR-13 | Mobile | Technician PWA usable offline for viewing assigned WOs and queuing updates | E2E-FM-05 |
| NFR-14 | Observability | Structured JSON logs with trace_id, tenant_id; OpenTelemetry traces; RED metrics | 13-devops |
| NFR-15 | Scalability | Stateless API horizontally scalable; workers scale independently | ARCH |
| NFR-16 | Data retention | Financial records 7 years (configurable); soft delete for domain records | U-33 |
| NFR-17 | i18n | Currency, date, timezone per tenant; terminology aliases per jurisdiction | GLOSSARY |
| NFR-18 | Browser | Latest Chrome, Edge, Firefox, Safari; no plugins | EV-001 |
| NFR-19 | AI cost | Per-tenant monthly token budget; hard stop with message | AI-SEC |
| NFR-20 | Recoverability | RPO 24 h, RTO 4 h for POC (daily backup + PITR optional) | ROLLBACK, FAILREC |

---

## Appendix C — Business rules

Verbatim from `02-requirements/BUSINESS_RULES.md`. All thresholds are configurable defaults (Proposed) unless an evidence ID is cited; ⚖ marks jurisdiction-sensitive rules that need SME validation before production.

#### Shared
| ID | Rule |
|---|---|
| BR-SH-01 | Every query is scoped by `tenant_id` from the authenticated context; client-supplied tenant ids are ignored except for platform_admin. |
| BR-SH-02 | Soft delete only for domain records; financial records are never deleted — corrections by reversal. |
| BR-SH-03 | Documents inherit visibility from linked entity unless explicit ACL (`staff`, `committee`, `owners`, `lot_owner`, `contractor`, `client`). |
| BR-SH-04 | Notifications respect contact preference (email/sms/in-app/post); statutory notices cannot be unsubscribed (EV-022). |
| BR-SH-05 | Imports require a successful dry-run whose hash matches the committed file. |

#### Strata
| ID | Rule | Evidence |
|---|---|---|
| BR-ST-01 | Each scheme has exactly one Admin fund and one Capital Works fund; optional additional funds. | EV-038 |
| BR-ST-02 | Levies derive only from an **approved** budget. | EV-020 |
| BR-ST-03 | Levy apportionment by unit entitlement; amounts in cents; remainder cents to the last instalment of the year; per-lot rounding remainder to lowest lot number. ⚖ | U-20 |
| BR-ST-04 | Levy notices issued `lead_days` (default 30) before due date; one notice per lot per instalment (idempotent). | EV-021 |
| BR-ST-05 | Payment allocation: oldest due date first; within same due date: levy admin, levy capital works, sundry, penalty last. ⚖ | U-22 |
| BR-ST-06 | Overpayment becomes lot credit and auto-applies to the next issued charge. | PROPOSED |
| BR-ST-07 | Ageing from **due date** in buckets 1–30, 31–60, 61–90, 91+ days. | EV-028 |
| BR-ST-08 | Arrears levels: L1 at 14 days overdue (reminder), L2 at 35 days (final notice), L3 at 60 days (eligible for referral); referral requires manager approval. ⚖ | EV-024 / thresholds PROPOSED |
| BR-ST-09 | Penalty: simple interest at scheme rate (default 10% p.a.) on overdue levy principal after grace (default 0 days), charged monthly as `penalty` charge. ⚖ | EV-039 / U-22 |
| BR-ST-10 | Optional early-payment discount (default off) applied if paid in full by due date. ⚖ | U-22 |
| BR-ST-11 | Lots with active payment plan or dispute hold are excluded from escalation and penalties (configurable). | PROPOSED |
| BR-ST-12 | Ledger: every posting balanced; posting to closed period forbidden; reversals reference original. | EV-043 |
| BR-ST-13 | Supplier invoice duplicate if same supplier + invoice number (case-insensitive) in tenant. | PROPOSED |
| BR-ST-14 | Invoice approval required when amount > scheme approval threshold (default $1,000) **or** no linked approved WO/quote; committee approval when > committee threshold (default $5,000). | EV-040 |
| BR-ST-15 | Budget remaining = budget line amount − posted actuals − approved-unpaid commitments. | EV-040 |
| BR-ST-16 | Payment batch can only include `approved` invoices of compliant suppliers. | EV-052, EV-077 |
| BR-ST-17 | Quotes: ≥ 2 quotes required when estimate > $5,000 (configurable). | EV-053 |
| BR-ST-18 | Voting: one vote per lot by default; entitlement-weighted option; owner unfinancial at record date may be excluded for ordinary motions when jurisdiction flag set. ⚖ | U-24 |
| BR-ST-19 | Motion pass thresholds: ordinary > 50% of votes cast; special ≥ 75%; unanimous = no votes against. ⚖ | U-24 |
| BR-ST-20 | Owner sees only lots they own; committee_member sees scheme-level financial summary and approvals for their scheme; occupier sees no financials. | EV-032, EV-038 |
| BR-ST-21 | Campaign audience resolved at send; test send mandatory before first send. | EV-047 |
| BR-ST-22 | Insurance renewal task created 60 days before policy end. | EV-054 |

#### FM
| ID | Rule | Evidence |
|---|---|---|
| BR-FM-01 | Priority matrix default: P1 respond 1 h / complete 4 h (24×7); P2 4 h / 24 h; P3 1 bd / 5 bd; P4 5 bd / 20 bd (business calendar). | EV-098 / U-26 |
| BR-FM-02 | SLA clock pauses in `on_hold` (reasons: awaiting access, awaiting parts, awaiting approval). | PROPOSED |
| BR-FM-03 | At-risk at 80% of target elapsed; breach at 100%. | PROPOSED |
| BR-FM-04 | PPM: create WO at `due_date − lead_days` (default 7); skip if previous occurrence still open and plan `skip_if_open=true`. | EV-075 |
| BR-FM-05 | 52-week planner shows virtual occurrences for the next 364 days. | EV-075 |
| BR-FM-06 | Warranty flag displayed when asset `warranty_expiry ≥ today` at WO creation. | EV-091 |
| BR-FM-07 | **Assignment gate**: contractor may be assigned only if supplier compliance status is `compliant` on the scheduled date (all required types verified & unexpired, incl. safeguarding where property flag requires). | EV-077, EV-078 |
| BR-FM-08 | Completion requires ≥ 1 photo when WO category has `evidence_required`. | EV-085 |
| BR-FM-09 | WO with cost > NTE requires client approval before continuing. | EV-090 |
| BR-FM-10 | Approval requests expire after 7 days → escalate to fm_manager. | PROPOSED |
| BR-FM-11 | Technicians see only WOs assigned to them; contractors only their company's assignments. | PROPOSED |
| BR-FM-12 | Lifecycle: remaining life adjusted by condition (1 = +20%, 2 = 0, 3 = −20%, 4 = −40%, 5 = −60%). | U-27 |

#### Suppliers & AI
| ID | Rule |
|---|---|
| BR-SUP-01 | Supplier compliance status recomputed on any record change and daily; expiring status at ≤ 30 days. (EV-077) |
| BR-SUP-02 | Required compliance types configured per tenant and per work category. |
| BR-AI-01 | AI acts with the invoking user's permissions only; no elevated service role for data access. |
| BR-AI-02 | AI write actions require explicit user confirmation (AIActionProposal). (EV-113) |
| BR-AI-03 | Every factual AI answer referencing records/documents must include citations; answers without retrieved support must say so. (EV-114) |
| BR-AI-04 | AI never sends external communications. |

---

## Appendix D — Workflow inventory

27 workflows from `01-product/WORKFLOW_CATALOG.md`, where each one is specified step by step (trigger, actor, authentication, authorization, input, validation, rules, calculation, database changes, integration, notification, audit, reporting, final state) with [E]/[I]/[P]/[U] labels.

| ID | Workflow | Product | Features | Plane items | Scope |
|---|---|---|---|---|---|
| WF-01 | Tenant onboarding & data import | Shared | F-SH-01, F-SH-09 | — | — |
| WF-02 | Sign-in (password / SSO) | Shared | F-SH-02 | VX-004 | Demo Lite |
| WF-03 | Scheme setup & portal auto-provision | Strata | F-ST-01, F-ST-12 | VX-021 | Demo Lite |
| WF-04 | Annual budget & levy schedule | Strata | F-ST-02, F-ST-03 | VX-023 | Demo Lite |
| WF-05 | Levy run (issue notices) | Strata | F-ST-03 | VX-023 | Demo Lite |
| WF-06 | Payment receipt (pay-now / bank) | Strata | F-ST-04 | VX-024 | Demo Lite |
| WF-07 | Bank reconciliation | Strata | F-ST-05 | VX-024 | Demo Lite |
| WF-08 | Arrears escalation & debt referral | Strata | F-ST-06 | VX-025 | Demo Lite |
| WF-09 | Supplier invoice → approval → payment | Strata | F-ST-08 | VX-026 | Demo Lite |
| WF-10 | Strata quote & work order | Strata | F-ST-09 | — | — |
| WF-11 | Meeting → motions → voting → minutes | Strata | F-ST-10 | — | — |
| WF-12 | Comms campaign | Strata | F-ST-11 | — | — |
| WF-13 | Owner self-service & service request | Strata | F-ST-12, F-ST-13 | VX-065 | Demo Lite |
| WF-14 | Scheduled report distribution | Strata | F-ST-15 | — | — |
| WF-15 | FM property/location/asset onboarding | FM | F-FM-01, F-FM-02 | VX-041 | Demo Lite |
| WF-16 | PPM schedule → work order generation | FM | F-FM-04 | VX-044 | Demo Lite |
| WF-17 | Service request → triage → work order | FM | F-FM-05, F-FM-06 | VX-043 | Demo Lite |
| WF-18 | Dispatch → mobile execution → completion evidence | FM | F-FM-06, F-FM-08 | VX-043 | Demo Lite |
| WF-19 | SLA monitoring & breach | FM | F-FM-07, F-FM-12 | VX-043 | Demo Lite |
| WF-20 | Contractor compliance verification | Common | F-FM-09 | VX-042 | Demo Lite |
| WF-21 | Client approval (quote/variation) | FM | F-FM-10 | VX-045 | Demo Lite |
| WF-22 | 10-year asset lifecycle plan | FM | F-FM-03 | VX-047 | Demo Lite |
| WF-23 | AI assistant query | AI | F-AI-01..04 | VX-066 | Demo Lite |
| WF-24 | AI email draft (human-in-loop) | AI | F-AI-05 | — | — |
| WF-25 | AI invoice extraction | AI | F-AI-06 | — | — |
| WF-26 | Resident-app integration (inbound/outbound) | Integration | F-IN-05 | VX-043 | Demo Lite |
| WF-27 | Insurance & compliance register (strata) | Strata | F-ST-14 | — | — |

---

## Appendix E — Screen inventory

All 63 screens from `08-ux/SCREEN_INVENTORY.md` (which also specifies data, actions, filters, forms, validation, UX states, notifications and unknowns for each). Only W15 and W16 are Observed; all other layouts are Proposed.

| Screen | Name | Purpose | Actor | Permission | API | Evidence | Plane items | Scope |
|---|---|---|---|---|---|---|---|---|
| SCR-001 | Login | Sign in / SSO | all | public | Keycloak | EV-006 | VX-004, VX-060 | Demo Lite |
| SCR-002 | Home / tenant switch | Landing per role | staff | authenticated | /me, /tasks | EV-003 | VX-060 | Demo Lite |
| SCR-003 | Users & roles | Manage users | tenant_admin | platform.user.manage | /users | INFERRED | — | — |
| SCR-004 | Audit log | Trace changes | admin, auditor | platform.audit.read | /audit-events | EV-013 | — | — |
| SCR-005 | Documents | Library | staff | document.* | /documents | EV-014 | VX-008 | Demo Lite |
| SCR-006 | Notification centre | Alerts | all | own | /notifications | EV-092 | VX-009 | Demo Lite |
| SCR-007 | Global search | Find anything | staff | scoped | /search | — | VX-011 | Stretch |
| SCR-008 | Data import | Migrate data | platform/tenant admin | platform.import.run | /imports | EV-009 | — | — |
| SCR-009 | Tasks | My work | staff | task.manage | /tasks | EV-012 | — | — |
| SCR-101 | Strata dashboard | Portfolio health | s_mgr, s_acct | strata.report.run | /strata/dashboard | EV-031, EV-059 | VX-063, VX-070 | Demo Lite |
| SCR-102 | Schemes list | Find scheme | s_mgr | strata.scheme.read | /strata/schemes | EV-029 | VX-021, VX-063 | Demo Lite |
| SCR-103 | Scheme detail | 360° scheme | s_mgr | strata.scheme.* | /strata/schemes/{id} | EV-029 | VX-021, VX-063 | Demo Lite |
| SCR-104 | Lot detail & ledger | Lot balance | s_mgr, s_acct | strata.ledger.read | /strata/lots/{id}/ledger | EV-039 | VX-021, VX-022, VX-063 | Demo Lite |
| SCR-105 | Strata roll & contacts | Owners register | s_mgr | strata.contact.manage | /strata/lots/{id}/ownerships | EV-056 | VX-021 | Demo Lite |
| SCR-106 | Budget editor | Annual budget | s_acct | strata.budget.* | /strata/budgets | EV-020, EV-044 | VX-023, VX-063 | Demo Lite |
| SCR-107 | Levy schedule & runs | Issue levies | s_acct | strata.levy.issue | /strata/schemes/{id}/levy-runs | EV-021 | VX-023, VX-063 | Demo Lite |
| SCR-108 | Receipts | Payments in | s_acct | strata.payment.create | /strata/payments | EV-042 | VX-024, VX-063 | Demo Lite |
| SCR-109 | Bank reconciliation | Reconcile | s_acct | strata.bank.reconcile | /strata/bank-* | EV-042, EV-051 | VX-024, VX-063 | Demo Lite |
| SCR-110 | Arrears console | Debt recovery | s_mgr | strata.arrears.* | /strata/arrears | EV-024..026 | VX-063, VX-025 | Demo Lite |
| SCR-111 | Supplier invoices inbox | AP processing | s_acct | strata.invoice.code | /strata/supplier-invoices | EV-044, EV-111 | VX-063, VX-026 | Demo Lite |
| SCR-112 | Invoice detail / approval | Approve | s_mgr, s_acct | strata.invoice.approve | /approvals/{id}/decision | EV-040 | VX-063, VX-026 | Demo Lite |
| SCR-113 | Suppliers | Register | staff | supplier.* | /suppliers | EV-053, EV-077 | VX-042 | Demo Lite |
| SCR-114 | Quotes & work orders | Procurement | s_mgr | strata.workorder.manage | /strata/quote-requests | EV-053 | — | — |
| SCR-115 | Meetings list | Meetings | s_mgr | strata.meeting.manage | /strata/meetings | EV-045 | — | — |
| SCR-116 | Meeting detail | Run meeting | s_mgr | strata.meeting.manage | /strata/meetings/{id} | EV-045, EV-046 | — | — |
| SCR-117 | Comms campaigns | Bulk comms | s_mgr | strata.campaign.send | /strata/campaigns | EV-047 | — | — |
| SCR-118 | Reports | Reporting | s_mgr, s_acct | strata.report.run | /strata/reports | EV-027, EV-028 | VX-070 | Demo Lite |
| SCR-119 | Insurance & compliance | Cover & obligations | s_mgr | strata.insurance.manage | /strata/schemes/{id}/insurance-policies | EV-054, EV-055 | — | — |
| SCR-120 | GL & journals | Accounting | s_acct, auditor | strata.journal.post | /strata/journals | EV-043 | VX-022 | Demo Lite |
| SCR-151 | Portal home | Overview | owner, committee | portal | /portal/me, /portal/schemes/{id}/summary | OBSERVED EV-038 | VX-065 | Demo Lite |
| SCR-152 | Levy ledger & pay | Pay levies | owner | owner (own) | /portal/lots/{id}/ledger, /portal/payments/intent | OBSERVED EV-039, EV-050 | VX-024, VX-065 | Demo Lite |
| SCR-153 | Service requests | Report issue | owner, occupier, committee | portal | /portal/service-requests | EV-035 | VX-065 | Demo Lite |
| SCR-154 | Documents | Scheme docs | portal users | ACL | /portal/documents | OBSERVED EV-037 | VX-008, VX-065 | Demo Lite |
| SCR-155 | Walls | Community | portal users | strata.wall.post | /portal/walls | EV-036 | — | — |
| SCR-156 | Invoice approvals | Committee approval | committee approver | strata.invoice.approve | /portal/approvals | OBSERVED EV-040 | VX-026, VX-065 | Demo Lite |
| SCR-157 | Meetings & vote | Vote | owner | strata.vote.cast | /strata/motions/{id}/votes | EV-046 | — | — |
| SCR-158 | Contacts & profile | Contacts & prefs | portal users | own | /portal/contacts, /portal/preferences | EV-034, EV-022 | — | — |
| SCR-201 | Ops Centre | Live operations | fm_mgr, fm_coord | fm.workorder.read | /fm/ops-centre | EV-071 | VX-064, VX-046 | Demo Lite |
| SCR-202 | Properties | Sites | fm_mgr | fm.property.manage | /fm/properties | EV-093 | VX-041 | Demo Lite |
| SCR-203 | Location tree | Spaces | fm_mgr | fm.property.manage | /fm/locations | EV-075 | VX-041 | Demo Lite |
| SCR-204 | Asset register | Assets | fm_mgr, coord | fm.asset.read | /fm/assets | EV-072 | VX-041, VX-064 | Demo Lite |
| SCR-205 | Asset detail | Asset 360 | fm staff | fm.asset.* | /fm/assets/{id} | EV-072, EV-091 | VX-041, VX-064 | Demo Lite |
| SCR-206 | Lifecycle plan | 10-yr CAPEX | fm_mgr | fm.assetplan.manage | /fm/asset-plans | EV-073 | VX-047 | Demo Lite |
| SCR-207 | PPM plans | Planned maintenance | fm_mgr, coord | fm.maintenanceplan.manage | /fm/maintenance-plans | EV-075, EV-076 | VX-044 | Demo Lite |
| SCR-208 | 52-week planner | Forecast | fm_mgr, coord | fm.workorder.read | /fm/planner | EV-075 | VX-044, VX-064 | Demo Lite |
| SCR-209 | Triage queue | Helpdesk | fm_coord | fm.request.triage | /fm/service-requests | EV-083, EV-085 | VX-043, VX-064 | Demo Lite |
| SCR-210 | Work orders | All WOs | fm staff | fm.workorder.read | /fm/work-orders | EV-085 | VX-043, VX-064 | Demo Lite |
| SCR-211 | WO detail | Manage WO | fm staff | fm.workorder.* | /fm/work-orders/{id} | EV-085, EV-091 | VX-043, VX-064 | Demo Lite |
| SCR-212 | Dispatch board | Assign work | fm_coord | fm.workorder.assign | /fm/dispatch-board | EV-074, EV-078 | — | — |
| SCR-213 | SLA policies & calendars | SLA setup | fm_mgr | fm.sla.manage | /fm/sla-policies | EV-098 | — | — |
| SCR-214 | Supplier compliance | Contractor compliance | fm_mgr | supplier.compliance.verify | /suppliers/{id}/compliance-records | EV-077 | VX-042 | Demo Lite |
| SCR-215 | Approvals | Client/internal approvals | fm_mgr, fm_client | fm.approval.decide | /approvals | EV-090 | VX-045 | Demo Lite |
| SCR-216 | FM analytics | Insights | fm_mgr, fm_client | fm.analytics.read | /fm/analytics | EV-079, EV-089 | VX-046 | Demo Lite |
| SCR-217 | CRM contacts | Contacts | fm staff | fm.workorder.read | /contacts | EV-080 | — | — |
| SCR-251 | Tech job list | Today's work | technician, contractor | own | /fm/me/work-orders | EV-081 | VX-064 | Demo Lite |
| SCR-252 | Job execution | Do the job | technician, contractor | fm.workorder.execute | /fm/work-orders/{id}/transitions, /fm/me/sync | EV-081, EV-085 | VX-064 | Demo Lite |
| SCR-253 | Asset capture | Field asset audit | technician | fm.asset.manage | /fm/assets | EV-088 | VX-041 | Demo Lite |
| SCR-254 | Contractor portal | Supplier self-service | contractor | contractor scope | /fm/me/*, /suppliers/{id}/compliance-records | EV-082 | — | — |
| SCR-261 | FM customer portal | Raise & track | fm_client | fm.request.create | /fm/portal/requests | EV-084 | VX-043, VX-045 | Demo Lite |
| SCR-301 | Assistant panel | Ask questions | staff | ai.assistant.use | /ai/conversations | EV-110, EV-114 | VX-066, VX-069 | Demo Lite |
| SCR-302 | Draft reply review | Email drafts | s_mgr | ai.draft.create | /ai/drafts | EV-113 | — | — |
| SCR-303 | Invoice extraction review | Confirm fields | s_acct | strata.invoice.code | /ai/extractions | EV-111 | — | — |
| SCR-304 | AI settings & usage | Govern AI | tenant_admin | ai.settings.manage | /ai/settings, /ai/usage | EV-115, EV-116 | — | — |

---

## Appendix F — API inventory

Verbatim from `07-api/API_CATALOG.md`. **Every path is a Proposed Vertex API; none is an Urbanise endpoint** (Urbanise's actual API is Unknown, EV-008). The evidence column refers to the business capability. 🔑 = requires `Idempotency-Key`. Formal OpenAPI 3.1 exists for 45 core operations (`07-api/OPENAPI.yaml`); the rest are catalogued only. No domain endpoint is implemented yet; the API core and probes are implemented locally (VX-003).

#### Platform
| Method | Path | Permission | FR | Capability evidence |
|---|---|---|---|---|
| GET | /me | authenticated | FR-SH-05 | — |
| POST | /me/tenant-switch | authenticated | FR-SH-01 | — |
| GET/POST | /tenants | platform.tenant.manage | FR-SH-01 | INFERRED EV-015 |
| PATCH | /tenants/{id} | platform.tenant.manage | FR-SH-01 | |
| GET/POST | /users | platform.user.manage | FR-SH-05 | |
| POST | /users/{id}/role-assignments | platform.user.manage | FR-SH-05 | |
| DELETE | /role-assignments/{id} | platform.user.manage | FR-SH-05 | |
| PUT | /settings/sso | platform.settings.manage | FR-SH-04 | CONFIRMED EV-006 |
| POST | /documents (init upload → presigned URL) | document.write | FR-SH-06 | CONFIRMED EV-014 |
| POST | /documents/{id}/complete | document.write | FR-SH-06 | |
| GET | /documents?entityType=&entityId= | document.read | FR-SH-06 | |
| GET | /documents/{id}/download | document.read | FR-SH-06 | |
| GET | /notifications | authenticated (own) | FR-SH-07 | CONFIRMED EV-092 |
| POST | /notifications/{id}/read | own | FR-SH-07 | |
| GET | /audit-events?entityType=&entityId= | platform.audit.read | FR-SH-09 | CONFIRMED EV-013 |
| GET | /search?q= | authenticated (scoped) | FR-SH-10 | |
| GET/POST/PATCH | /tasks, /tasks/{id} | task.manage | FR-SH-11 | CONFIRMED EV-012 |
| GET/POST | /notes?entityType=&entityId= | task.manage | FR-SH-11 | |
| GET | /timeline?entityType=&entityId= | read of entity | FR-SH-11 | |
| POST | /imports (type, documentId) | platform.import.run | FR-SH-12 | CONFIRMED EV-009 |
| POST | /imports/{id}/validate · /commit · /rollback | platform.import.run | FR-SH-12 | |
| GET | /imports/templates/{type} | platform.import.run | FR-SH-12 | |
| GET/POST/DELETE | /integration/clients | integration.client.manage | FR-SH-13 | CONFIRMED EV-007 |
| GET/POST/PATCH/DELETE | /webhooks/subscriptions | integration.client.manage | FR-SH-13 | |
| POST | /webhooks/subscriptions/{id}/test | integration.client.manage | FR-SH-13 | |

#### Common
| Method | Path | Permission | FR | Evidence |
|---|---|---|---|---|
| GET/POST/PATCH | /suppliers, /suppliers/{id} | supplier.manage | FR-FM-12, FR-ST-16 | CONFIRMED EV-053 |
| PUT | /suppliers/{id}/bank-details (step-up MFA, dual control) | supplier.manage | FR-ST-16 | |
| GET/POST | /suppliers/{id}/compliance-records | supplier.compliance.upload | FR-FM-12 | CONFIRMED EV-077 |
| POST | /compliance-records/{id}/verify · /reject | supplier.compliance.verify | FR-FM-12 | |
| GET | /approvals?status=pending&mine=true | approver | FR-ST-16, FR-FM-13 | CONFIRMED EV-040, EV-090 |
| POST | /approvals/{id}/decision {approve|reject, comment} | strata.invoice.approve / fm.approval.decide | FR-ST-24, FR-FM-13 | OBSERVED EV-040 |

#### Strata
| Method | Path | Permission | FR | Evidence |
|---|---|---|---|---|
| GET/POST | /strata/schemes | strata.scheme.read / manage | FR-ST-01 | CONFIRMED EV-029 |
| GET/PATCH | /strata/schemes/{id} | | FR-ST-01 | |
| GET/POST | /strata/schemes/{id}/buildings | | FR-ST-01 | OBSERVED |
| GET/POST | /strata/schemes/{id}/lots | strata.lot.read / scheme.manage | FR-ST-01 | |
| GET/PATCH | /strata/lots/{id} | | FR-ST-01 | |
| GET/POST | /strata/lots/{id}/ownerships | strata.contact.manage | FR-ST-01 | CONFIRMED EV-056 |
| POST | /strata/ownerships/{id}/end | strata.contact.manage | FR-ST-01 | |
| GET/POST | /strata/lots/{id}/occupancies | strata.contact.manage | FR-ST-01 | |
| GET/POST/PATCH | /contacts, /contacts/{id} | strata.contact.manage | FR-ST-01, FR-FM-17 | |
| GET | /strata/schemes/{id}/roll | strata.scheme.read | FR-ST-01 | |
| GET | /strata/schemes/{id}/funds | strata.ledger.read | FR-ST-03 | OBSERVED EV-038 |
| GET/POST | /strata/schemes/{id}/gl-accounts | strata.journal.post | FR-ST-15 | CONFIRMED EV-044 |
| GET/POST | /strata/schemes/{id}/budgets | strata.budget.edit | FR-ST-04 | CONFIRMED EV-020 |
| PUT | /strata/budgets/{id}/lines | strata.budget.edit | FR-ST-04 | |
| POST | /strata/budgets/{id}/propose · /approve | strata.budget.edit / approve | FR-ST-04 | |
| GET | /strata/budgets/{id}/levy-preview | strata.budget.edit | FR-ST-05 | |
| GET | /strata/schemes/{id}/levy-schedules | strata.ledger.read | FR-ST-05 | CONFIRMED EV-021 |
| POST | /strata/schemes/{id}/levy-runs 🔑 {periodDueDate} | strata.levy.issue | FR-ST-06 | |
| GET | /strata/levy-runs/{id} | strata.ledger.read | FR-ST-06 | |
| POST | /strata/charges 🔑 (sundry) | strata.levy.issue | FR-ST-07 | OBSERVED EV-030 |
| POST | /strata/charges/{id}/void | strata.journal.post | FR-ST-15 | |
| GET | /strata/lots/{id}/ledger?from=&to= | strata.ledger.read | FR-ST-23 | OBSERVED EV-039 |
| GET | /strata/lots/{id}/statement.pdf | strata.ledger.read | FR-ST-23 | |
| POST | /strata/payments 🔑 (manual receipt) | strata.payment.create | FR-ST-09 | CONFIRMED EV-042 |
| POST | /strata/payments/{id}/refund 🔑 | strata.payment.create | FR-ST-08 | |
| POST | /strata/bank-accounts/{id}/statements (upload) | strata.bank.reconcile | FR-ST-10 | CONFIRMED EV-051 |
| GET | /strata/bank-accounts/{id}/transactions?status= | strata.bank.reconcile | FR-ST-10 | |
| POST | /strata/bank-transactions/{id}/match · /unmatch · /exclude | strata.bank.reconcile | FR-ST-10 | |
| POST | /strata/bank-accounts/{id}/reconciliations {period} | strata.bank.reconcile | FR-ST-10 | |
| POST | /strata/reconciliations/{id}/lock | strata.bank.reconcile | FR-ST-11 | |
| POST | /strata/journals 🔑 | strata.journal.post | FR-ST-15 | CONFIRMED EV-043 |
| POST | /strata/journals/{id}/reverse 🔑 | strata.journal.post | FR-ST-15 | |
| POST | /strata/schemes/{id}/periods/{month}/close | strata.period.close | FR-ST-15 | |
| GET/PUT | /strata/schemes/{id}/arrears-policy | strata.arrears.manage | FR-ST-11 | CONFIRMED EV-024 |
| GET | /strata/arrears?schemeId=&level= | strata.arrears.manage | FR-ST-12 | |
| POST | /strata/arrears/{caseId}/hold · /release | strata.arrears.manage | FR-ST-14 | |
| POST | /strata/arrears/{caseId}/referrals | strata.arrears.refer | FR-ST-13 | CONFIRMED EV-026 |
| POST | /strata/lots/{id}/payment-plans | strata.arrears.manage | FR-ST-14 | |
| GET/POST | /strata/supplier-invoices | strata.invoice.code | FR-ST-16 | CONFIRMED EV-044 |
| PATCH | /strata/supplier-invoices/{id} (code) | strata.invoice.code | FR-ST-16 | |
| POST | /strata/supplier-invoices/{id}/submit | strata.invoice.code | FR-ST-16 | |
| GET | /strata/supplier-invoices/{id}/budget-remaining | strata.invoice.approve | FR-ST-16 | OBSERVED EV-040 |
| POST | /strata/payment-batches 🔑 · /{id}/submit 🔑 | strata.payment_batch.submit | FR-ST-17 | CONFIRMED EV-052 |
| GET/POST | /strata/quote-requests · /{id}/quotes | strata.workorder.manage / contractor | FR-ST-18 | CONFIRMED EV-053 |
| POST | /strata/quotes/{id}/accept | strata.workorder.manage | FR-ST-18 | |
| GET/POST/PATCH | /strata/work-orders | strata.workorder.manage | FR-ST-18 | |
| POST | /strata/work-orders/{id}/escalate-to-fm | strata.workorder.manage | FR-ST-18 | |
| GET/POST/PATCH | /strata/meetings | strata.meeting.manage | FR-ST-19 | CONFIRMED EV-045 |
| POST | /strata/meetings/{id}/issue-notice · /open · /close · /publish-minutes | strata.meeting.manage | FR-ST-19 | |
| GET/POST | /strata/meetings/{id}/motions | strata.meeting.manage | FR-ST-20 | |
| POST | /strata/motions/{id}/votes 🔑 | strata.vote.cast | FR-ST-20 | CONFIRMED EV-046 |
| POST | /strata/motions/{id}/results (inbound provider) | integration scope strata.voting:write | FR-ST-21 | CONFIRMED EV-046 |
| GET/POST/PATCH | /strata/campaigns | strata.campaign.send | FR-ST-22 | CONFIRMED EV-047 |
| POST | /strata/campaigns/audience-preview | strata.campaign.send | FR-ST-22 | |
| POST | /strata/campaigns/{id}/test-send · /send | strata.campaign.send | FR-ST-22 | |
| GET/POST | /strata/schemes/{id}/insurance-policies | strata.insurance.manage | FR-ST-26 | CONFIRMED EV-054 |
| GET/POST | /strata/schemes/{id}/compliance-items | strata.insurance.manage | FR-ST-26 | CONFIRMED EV-055 |
| GET | /strata/dashboard?schemeId= | strata.report.run | FR-ST-29 | CONFIRMED EV-031 |
| GET | /strata/reports/{key}?format=json|pdf|csv | strata.report.run | FR-ST-27, FR-ST-30 | OBSERVED EV-028 |
| GET/POST/DELETE | /strata/report-schedules | strata.report.run | FR-ST-28 | CONFIRMED EV-027 |

#### Owner portal (`/portal`, owner/committee/occupier)
| Method | Path | Permission | FR | Evidence |
|---|---|---|---|---|
| GET | /portal/me (lots, schemes, roles) | portal user | FR-ST-23 | CONFIRMED EV-032 |
| GET | /portal/schemes/{id}/summary | committee_member | FR-ST-24 | OBSERVED EV-038 |
| GET | /portal/lots/{id}/ledger | owner (own) | FR-ST-23 | OBSERVED EV-039 |
| POST | /portal/payments/intent 🔑 {chargeIds[]} | owner (own) | FR-ST-08 | CONFIRMED EV-050 |
| GET | /portal/documents | ACL | FR-ST-23 | CONFIRMED EV-037 |
| GET | /portal/contacts | portal user | FR-ST-23 | CONFIRMED EV-034 |
| GET/POST | /portal/service-requests | portal user | FR-ST-23 | CONFIRMED EV-035 |
| GET/POST | /portal/walls/{wall}/posts · POST /portal/wall-posts/{id}/report | portal user | FR-ST-25 | CONFIRMED EV-036 |
| GET | /portal/approvals | committee approver | FR-ST-24 | OBSERVED EV-040 |
| GET | /portal/meetings · /portal/motions/{id} | owner | FR-ST-20 | CONFIRMED EV-046 |
| PUT | /portal/preferences | portal user | FR-SH-07 | CONFIRMED EV-022 |
| GET | /pay/{token} (public, token-scoped) | payment link token | FR-ST-08 | CONFIRMED EV-050 |

#### FM
| Method | Path | Permission | FR | Evidence |
|---|---|---|---|---|
| GET/POST/PATCH | /fm/regions, /fm/properties, /fm/properties/{id} | fm.property.manage | FR-FM-01 | CONFIRMED EV-093 |
| GET/POST/PATCH | /fm/properties/{id}/locations, /fm/locations/{id} | fm.property.manage | FR-FM-01 | |
| GET/POST | /fm/asset-types | fm.asset.manage | FR-FM-02 | |
| GET/POST/PATCH | /fm/assets, /fm/assets/{id} | fm.asset.read / manage | FR-FM-02 | CONFIRMED EV-072 |
| GET | /fm/assets/{id}/history | fm.asset.read | FR-FM-02 | |
| GET/POST | /fm/asset-plans · POST /fm/asset-plans/{id}/generate · /publish | fm.assetplan.manage | FR-FM-03 | CONFIRMED EV-073 |
| GET/POST/PATCH | /fm/maintenance-plans | fm.maintenanceplan.manage | FR-FM-04 | CONFIRMED EV-075 |
| GET | /fm/planner?from=&weeks=52&propertyId=&trade= | fm.workorder.read | FR-FM-05 | CONFIRMED EV-075 |
| GET/POST | /fm/service-requests | fm.request.create / triage | FR-FM-06 | CONFIRMED EV-084 |
| POST | /fm/service-requests/{id}/triage {priority, category, assetId, convert:true} | fm.request.triage | FR-FM-07 | CONFIRMED EV-085 |
| POST | /fm/service-requests/{id}/reject · /mark-duplicate | fm.request.triage | FR-FM-07 | |
| GET/POST/PATCH | /fm/work-orders, /fm/work-orders/{id} | fm.workorder.read / manage | FR-FM-08 | CONFIRMED EV-085 |
| POST | /fm/work-orders/{id}/assign {technicianId|supplierId, start, end} | fm.workorder.assign | FR-FM-12 | CONFIRMED EV-078 |
| POST | /fm/work-orders/{id}/transitions {to, reason?, clientEventId} | per transition | FR-FM-08 | |
| POST | /fm/work-orders/{id}/evidence | fm.workorder.execute | FR-FM-10 | CONFIRMED EV-085 |
| POST | /fm/work-orders/{id}/time-entries · /materials | fm.workorder.execute | FR-FM-08 | |
| POST | /fm/work-orders/{id}/approval-requests | fm.workorder.manage | FR-FM-13 | CONFIRMED EV-090 |
| GET | /fm/me/work-orders?status= | technician/contractor (own) | FR-FM-10 | CONFIRMED EV-081 |
| POST | /fm/me/sync (batched offline events) 🔑 | technician/contractor | FR-FM-10 | |
| GET/POST/PATCH | /fm/sla-policies, /fm/calendars | fm.sla.manage | FR-FM-09 | CONFIRMED EV-098 |
| GET/POST | /fm/technicians | fm.workorder.assign | FR-FM-11 | CONFIRMED EV-074 |
| GET | /fm/dispatch-board?date= | fm.workorder.assign | FR-FM-11 | |
| GET/POST | /fm/inspection-templates · /fm/work-orders/{id}/inspection | fm.maintenanceplan.manage / execute | FR-FM-14 | INFERRED |
| GET | /fm/ops-centre?regionId=&propertyId= | fm.workorder.read | FR-FM-15 | CONFIRMED EV-071 |
| GET | /fm/analytics/{metric}?groupBy=&from=&to= | fm.analytics.read | FR-FM-16 | CONFIRMED EV-079 |
| GET | /fm/contacts/{id}/history | fm.workorder.read | FR-FM-17 | CONFIRMED EV-080 |
| GET/POST | /fm/portal/requests | fm_client | FR-FM-06 | CONFIRMED EV-084 |

#### AI
| Method | Path | Permission | FR | Evidence |
|---|---|---|---|---|
| POST | /ai/conversations | ai.assistant.use | FR-AI-01 | announced EV-110 |
| POST | /ai/conversations/{id}/messages (SSE stream) | ai.assistant.use | FR-AI-02..04 | CONFIRMED (partner) EV-114 |
| POST | /ai/action-proposals/{id}/confirm · /discard | ai.assistant.use + target permission | FR-AI-01 | PROPOSED |
| POST | /ai/drafts {sourceEmail, contactId?} | ai.draft.create | FR-AI-05 | CONFIRMED (partner) EV-113 |
| PATCH | /ai/drafts/{id} · POST /ai/drafts/{id}/send | ai.draft.create | FR-AI-05 | |
| POST | /ai/extractions {documentId, kind:'supplier_invoice'} | strata.invoice.code | FR-AI-06 | announced EV-111 |
| POST | /ai/extractions/{id}/confirm | strata.invoice.code | FR-AI-06 | |
| GET/PUT | /ai/settings | ai.settings.manage | FR-AI-01 | CONFIRMED EV-116 |
| GET | /ai/usage | ai.settings.manage | NFR-19 | |

#### Integrations (inbound)
| Method | Path | Auth | FR | Evidence |
|---|---|---|---|---|
| POST | /integrations/payments/{provider}/webhook | HMAC | FR-IN-02 | CONFIRMED EV-050 |
| POST | /integrations/bank/{provider}/statements | client creds / mTLS (prod) | FR-IN-01 | CONFIRMED EV-023, EV-051 |
| POST | /integrations/collections/{provider}/webhook | HMAC | FR-IN-03 | CONFIRMED EV-026 |
| POST | /integrations/resident-apps/{provider}/requests 🔑 | client creds `fm.requests:write` | FR-IN-05 | CONFIRMED EV-086, EV-087 |
| GET | /integrations/resident-apps/{provider}/requests/{externalId} | client creds | FR-IN-05 | |

**Total: about 190 operations across about 150 paths.**

---

## Appendix G — Database entity inventory

All 107 tables in `06-database/SCHEMA.sql`, applied unchanged by migration `apps/api/migrations/0001_baseline.sql` (VX-002, implemented locally). "RLS" shows whether the table gets the `tenant_isolation` policy (every table with a `tenant_id` column does; the migration fails otherwise). Entity meanings are in `06-database/DOMAIN_MODEL.md`.

### Schema `platform` (24 tables)

| Table | RLS |
|---|---|
| platform.tenants | No (not tenant-scoped) |
| platform.users | No (not tenant-scoped) |
| platform.memberships | Yes |
| platform.role_assignments | Yes |
| platform.contacts | Yes |
| platform.contact_preferences | Yes |
| platform.documents | Yes |
| platform.document_links | Yes |
| platform.document_acl | Yes |
| platform.notification_templates | Yes (tenant_id nullable: NULL rows invisible to app_user) |
| platform.notifications | Yes |
| platform.audit_events | Yes (tenant_id nullable: NULL rows invisible to app_user) |
| platform.tasks | Yes |
| platform.notes | Yes |
| platform.import_jobs | Yes |
| platform.api_clients | Yes |
| platform.webhook_subscriptions | Yes |
| platform.webhook_deliveries | Yes |
| platform.external_refs | Yes |
| platform.outbox_events | Yes (tenant_id nullable: NULL rows invisible to app_user) |
| platform.integration_events | Yes (tenant_id nullable: NULL rows invisible to app_user) |
| platform.processed_events | No (not tenant-scoped) |
| platform.idempotency_keys | Yes |
| platform.search_index | Yes |

### Schema `common` (5 tables)

| Table | RLS |
|---|---|
| common.suppliers | Yes |
| common.compliance_types | Yes |
| common.compliance_records | Yes |
| common.approval_requests | Yes |
| common.service_requests | Yes |

### Schema `strata` (47 tables)

| Table | RLS |
|---|---|
| strata.schemes | Yes |
| strata.buildings | Yes |
| strata.lots | Yes |
| strata.ownerships | Yes |
| strata.occupancies | Yes |
| strata.committee_memberships | Yes |
| strata.funds | Yes |
| strata.gl_accounts | Yes |
| strata.bank_accounts | Yes |
| strata.periods | Yes |
| strata.journal_entries | Yes |
| strata.ledger_lines | Yes |
| strata.budgets | Yes |
| strata.budget_lines | Yes |
| strata.levy_schedules | Yes |
| strata.levy_schedule_items | Yes |
| strata.levy_runs | Yes |
| strata.charges | Yes |
| strata.levy_notices | Yes |
| strata.payments | Yes |
| strata.payment_allocations | Yes |
| strata.bank_statements | Yes |
| strata.bank_transactions | Yes |
| strata.reconciliations | Yes |
| strata.arrears_policies | Yes |
| strata.arrears_cases | Yes |
| strata.arrears_actions | Yes |
| strata.payment_plans | Yes |
| strata.debt_referrals | Yes |
| strata.quote_requests | Yes |
| strata.quotes | Yes |
| strata.work_orders | Yes |
| strata.supplier_invoices | Yes |
| strata.payment_batches | Yes |
| strata.payment_batch_items | Yes |
| strata.meetings | Yes |
| strata.motions | Yes |
| strata.proxies | Yes |
| strata.votes | Yes |
| strata.campaigns | Yes |
| strata.campaign_recipients | Yes |
| strata.wall_posts | Yes |
| strata.insurance_policies | Yes |
| strata.compliance_items | Yes |
| strata.portal_sites | Yes |
| strata.report_schedules | Yes |
| strata.report_runs | Yes |

### Schema `fm` (22 tables)

| Table | RLS |
|---|---|
| fm.regions | Yes |
| fm.clients | Yes |
| fm.business_calendars | Yes |
| fm.sla_policies | Yes |
| fm.properties | Yes |
| fm.locations | Yes |
| fm.asset_types | Yes |
| fm.assets | Yes |
| fm.asset_plans | Yes |
| fm.asset_plan_lines | Yes |
| fm.technicians | Yes |
| fm.maintenance_plans | Yes |
| fm.maintenance_schedules | Yes |
| fm.work_orders | Yes |
| fm.assignments | Yes |
| fm.work_order_events | Yes |
| fm.work_order_evidence | Yes |
| fm.time_entries | Yes |
| fm.material_lines | Yes |
| fm.sla_events | Yes |
| fm.inspection_templates | Yes |
| fm.inspections | Yes |

### Schema `ai` (9 tables)

| Table | RLS |
|---|---|
| ai.conversations | Yes |
| ai.messages | Yes |
| ai.tool_calls | Yes |
| ai.citations | Yes |
| ai.action_proposals | Yes |
| ai.drafts | Yes |
| ai.extractions | Yes |
| ai.document_chunks | Yes |
| ai.usage | Yes |


---

## Appendix H — Evidence register

Summary of `00-discovery/EVIDENCE_REGISTER.md` (96 rows). Claims are short paraphrases recorded by the research, not quotations. The full register also maps each row to workflows, entities, APIs, screens and POC design notes.

### Sources

| ID | URL / document | Title |
|---|---|---|
| W01 | https://www.urbanise.com/strata-campaign | Urbanise \| Strata Management Software |
| W02 | https://www.urbanise.com/ | Strata Management Software & Facility Management Platform \| Urbanise |
| W03 | https://www.urbanise.com/strata-management-software | Strata Management Software \| Urbanise |
| W04 | https://www.urbanise.com/strata-future-ready | Urbanise Strata \| Future Ready Strata Management Software with AI |
| W05 | https://urbanisestrata.cloud/merloai | Urbanise + Merlo AI \| Strategic Partnership for Strata |
| W06 | https://urbanisestrata.cloud/nab-partnership | Urbanise + NAB Partnership \| Urbanise Strata |
| W07 | https://www.urbanise.com/pplatform-updates | Platform Updates \| Urbanise |
| W08 | https://www.urbanise.com/facility-management-software | Facility Management Software \| Urbanise |
| W09 | https://www.urbanise.com/aged-care | Aged Care Facility Management Software \| Urbanise |
| W10 | https://www.urbanise.com/urbanise-help-centre | Help Centre \| Urbanise |
| W11 | https://www.urbanise.com/post/retirement-living-facility-management-case-study | Retirement Living Facility Management Case Study \| Urbanise FM |
| W12 | https://www.urbanise.com/post/how-urbanise-enabled-growth-and-efficiency | Driving Growth and Efficiency: MelbOC's Success with Urbanise |
| W13 | https://www.urbanise.com/case-studies | Case Studies \| Urbanise |
| W14 | https://www.urbanise.com/comms-module | Comms Module \| Urbanise |
| W15 | Community flyer PDF — https://www.urbanise.com/_files/ugd/97c58c_ac9974cec806405eb0f7f6ce65159811.pdf | Community – A better way to live together |
| W16 | Sample Aged Debtors PDF — https://www.urbanise.com/_files/ugd/97c58c_802e74ccfabd4ec09a24f9cac465c8c3.pdf | Aged Debtors (printed from Urbanise Strata) |
| W17 | https://www.urbanise.com/post/case-study-knight-fm-transforms-efficiency-and-growth-with-urbanise-fm | Knight FM Transforms Efficiency and Growth |
| W18 | https://www.urbanise.com/post/sodexo-urbanise-fm | Sodexo + Urbanise FM |
| W19 | https://www.urbanise.com/post/story-house-early-learning-urbanise-fm | Story House Early Learning + Urbanise FM |

### Evidence rows

| ID | Sources | Product | Area | Claim (paraphrase) | Class | Confidence | Features |
|---|---|---|---|---|---|---|---|
| EV-001 | W01,W02,W03 | Both | Hosting | 100% cloud, hosted on AWS, browser access, no plugins | CONFIRMED | H | F-SH-01 |
| EV-002 | W02,W06,W03 | Both | Security | ISO 27001 certified | CONFIRMED | H | F-SH-06 |
| EV-003 | W02 | Both | Platform | Two purpose-built platforms: one strata, one FM | CONFIRMED | H | all |
| EV-004 | W02 | Both | Scale | 18 countries; 600,000+ lots; 2.2M assets | CONFIRMED | M | NFR |
| EV-005 | W01,W10 | Both | Support | In-platform WalkMe guides, live chat, ticketed service desk | CONFIRMED | H | F-SH-11 |
| EV-006 | W07 | FM | Identity | SSO for Microsoft Azure AD (Mar 2024) | CONFIRMED | M | F-SH-02 |
| EV-007 | W04,W08,W09 | Both | API | Open API / published APIs / "API Framework" | CONFIRMED | H | F-SH-10 |
| EV-008 | W05 | Strata | API | Two-way API: GET plan, lot, owner, committee, levies, arrears, financial summaries, insurance, compliance, suppliers; POST/PUT contacts, work orders, ballot outcomes, attachments | CONFIRMED | M | F-SH-10 |
| EV-009 | W01,W03 | Strata | Migration | Excel templates (unit list, owners, insurance policy, levy settings) loaded via "Super User tools"; opening balances loaded separately | CONFIRMED | H | F-SH-09 |
| EV-010 | W01 | Strata | Commercial | Priced per lot with volume discounts | CONFIRMED | M | — |
| EV-011 | W02 vs W04 | Both | AI | "now AI capability" vs "Urbanise AI is coming" | CONFLICT | L | F-AI-* |
| EV-012 | W03,W08 | Both | Tasks | Tasks, notes and timeline; automation of repetitive tasks; follow-ups | CONFIRMED | M | F-SH-08 |
| EV-013 | W09,W11 | FM | Audit | Complete digital audit trail from request to completion | CONFIRMED | H | F-SH-06 |
| EV-014 | W02 | Strata | Documents | "Document Management" module | CONFIRMED | M | F-SH-04 |
| EV-015 | — | Both | Tenancy | Multi-tenant SaaS serving many management companies | INFERRED | M | F-SH-01 |
| EV-016 | — | Both | Architecture | Database tech, services, queues, event bus, AI model, prompts, schema, auth implementation | UNKNOWN | — | — |
| EV-020 | W01,W03 | Strata | Levies | Budget and levies set up annually; levies driven from budget | CONFIRMED | H | F-ST-02,F-ST-03 |
| EV-021 | W01 | Strata | Levies | Automatic levy issuance by each scheme's frequency | CONFIRMED | H | F-ST-03 |
| EV-022 | W01 | Strata | Comms | Owner communication via owner's preferred method | CONFIRMED | M | F-SH-05 |
| EV-023 | W01 | Strata | Banking | Automated contribution allocation via Macquarie Bank integration | CONFIRMED | M | F-IN-01 |
| EV-024 | W01,W03 | Strata | Arrears | Automated arrears notices per customer business rules; multiple arrears levels | CONFIRMED | H | F-ST-06 |
| EV-025 | W16 | Strata | Arrears | "Debtor Level" column with values Nil / Level 1 | OBSERVED | H | F-ST-06 |
| EV-026 | W01,W04 | Strata | Debt recovery | Collection proceedings initiated through LevyCollect (partner) | CONFIRMED | H | F-IN-03 |
| EV-027 | W01 | Strata | Reporting | Scheduled reports (monthly aged debtors, annual financial statements) emailed to clients | CONFIRMED | H | F-ST-15 |
| EV-028 | W16 | Strata | Reporting | Aged debtors layout: Building/Floor/Lot, Unit, Name, Type, Debtor Level, 1–30/31–60/61–90/91+ days from due date, Total; grouped Levy/Sundry; gross of GST; excludes unpresented transactions | OBSERVED | H | F-ST-15 |
| EV-029 | W16 | Strata | Register | Scheme title format "Body Corporate for X CTS n" (QLD); lot label "Block/Floor/Lot" | OBSERVED | H | F-ST-01 |
| EV-030 | W16 | Strata | Debtors | Debtor types include Levy and Sundry (non-levy charges, also non-owner debtors) | OBSERVED | H | F-ST-07 |
| EV-031 | W01,W03 | Strata | Dashboard | Real-time dashboard: revenue, expenses, cash flow; forecast trends | CONFIRMED | H | F-ST-15 |
| EV-032 | W01,W03,W12 | Strata | Portal | Community™ portal for owners, committee, managers; auto-created when a new plan is set up; live levy transactions | CONFIRMED | H | F-ST-12 |
| EV-033 | W01,W03,W15 | Strata | Mobile | Community app free on iOS and Android | CONFIRMED | H | F-ST-12 |
| EV-034 | W15 | Strata | Portal | View & pay levies; OC financial status; budgets, income & expenditure; manager/committee contacts | CONFIRMED | H | F-ST-12 |
| EV-035 | W15,W12 | Strata | Portal | Log and track service/maintenance requests | CONFIRMED | H | F-ST-12 |
| EV-036 | W15 | Strata | Portal | Community & Committee Wall (notice board, events, reminders) | CONFIRMED | M | F-ST-13 |
| EV-037 | W15 | Strata | Documents | Owner documents: agendas & minutes, reports, by-laws, insurance policies | CONFIRMED | H | F-SH-04 |
| EV-038 | W15 | Strata | Funds | Financial summary tiles: Admin Cash, Maintenance Cash, Bank Balance, Investment Funds, Community Arrears | OBSERVED | H | F-ST-02,F-ST-12 |
| EV-039 | W15 | Strata | Ledger | Levy Ledger with Penalty lines and running DR balance | OBSERVED | H | F-ST-06,F-ST-07 |
| EV-040 | W15,W03 | Strata | Approvals | Committee invoice approval in app: Approve/Reject; contractor, invoice no., reference, dates, amount, category, budget remaining | OBSERVED | H | F-ST-08 |
| EV-041 | W02 | Strata | Modules | Tiles: Ledger Accounting, Powerful Invoicing, Communication Tools, Procurement, Quick App, Extensive Reporting, Meeting Management, Document Management, Budgeting, Serious Security | CONFIRMED | H | F-ST-* |
| EV-042 | W03 | Strata | Accounting | Electronic banking; quick transaction entry; automated bank reconciliations; bulk invoicing; online approvals; single payment across multiple accounts | CONFIRMED | H | F-ST-05,F-ST-07,F-ST-08 |
| EV-043 | W04 | Strata | Trust accounting | Trust accounting integrated within the platform | CONFIRMED | M | F-ST-07 |
| EV-044 | W12 | Strata | Accounting | Invoice processing module; budget management; account codes | CONFIRMED | M | F-ST-02,F-ST-08 |
| EV-045 | W03,W12 | Strata | Meetings | Meeting management powered by StrataVote: automated agenda & minutes from templates; online or onsite meetings; AGMs | CONFIRMED | H | F-ST-10 |
| EV-046 | W05 | Strata | Voting | Digital voting; ballot outcomes and committee decisions writable via API | CONFIRMED | M | F-ST-10 |
| EV-047 | W03,W14 | Strata | Comms | Campaigns; dynamic recipient lists filtered by building, role, ownership type; preview; test sends; signatures; audiences owners, residents, service providers | CONFIRMED | H | F-ST-11 |
| EV-048 | W04,W05 | Strata | Partners | Strategic partners: StrataVote, BING, LevyCollect, NAB, Merlo AI | CONFIRMED | H | F-IN-* |
| EV-049 | W06 | Strata | Banking | Term deposit integration available now (create TDs; import & reconcile interest/maturity) | CONFIRMED | M | F-ST-07 |
| EV-050 | W06 | Strata | Payments | Branded levy notices with embedded pay-now links; auto-pay/recurring options; owners portal | CONFIRMED | L | F-ST-04 |
| EV-051 | W06 | Strata | Receivables | Payments auto-matched to owner & lot from daily statements + real-time updates | CONFIRMED | L | F-ST-05 |
| EV-052 | W06 | Strata | Payables | Supplier payments made from within platform, no payment file upload; status visible | CONFIRMED | L | F-ST-08 |
| EV-053 | W05,W02 | Strata | Procurement | Supplier & preferred contractor lists; quote requests & comparisons; work orders and status | CONFIRMED | M | F-ST-09 |
| EV-054 | W01,W05,W15 | Strata | Insurance | Insurance policies held per scheme; renewals tracked | CONFIRMED | H | F-ST-14 |
| EV-055 | W05 | Strata | Compliance | Compliance tracking incl. AFSS (annual fire safety statement, NSW) | CONFIRMED | L | F-ST-14 |
| EV-056 | W05 | Strata | Register | Ownership, contact and strata roll updates | CONFIRMED | M | F-ST-01 |
| EV-057 | W03 | Strata | Market | Positioned for Australian & NZ strata managers; terms: owners corporation, body corporate, levies, lots, plans | CONFIRMED | H | glossary |
| EV-058 | W04 | Strata | Platform | Pillars: Workflow Engine, Rules & Automation, Data Model, API Framework, Reporting & Analytics, Mobile & Portal, Security | CONFIRMED (as claim) | L | arch |
| EV-059 | W12 | Strata | KPI | Paid-in-full rate tracked as a KPI (98% target) | CONFIRMED | M | F-ST-15 |
| EV-060 | W01 | Strata | Funds | Investment accounts part of opening financial data | CONFIRMED | M | F-ST-07 |
| EV-070 | W08 | FM | Platform | Facilities, assets and workforce management in one cloud platform | CONFIRMED | H | F-FM-* |
| EV-071 | W08,W09 | FM | Ops Centre | Visibility over current/outstanding jobs, SLAs, supply chain | CONFIRMED | H | F-FM-12 |
| EV-072 | W08,W09 | FM | Assets | Asset register; 10-year lifecycle modelling; industry benchmarks | CONFIRMED | H | F-FM-02,F-FM-03 |
| EV-073 | W09 | FM | Assets | Compliant 10-year asset management plans; forecast lifecycles, plan maintenance & CAPEX | CONFIRMED | H | F-FM-03 |
| EV-074 | W08 | FM | Workforce | Shows where teams & suppliers are; availability; productivity | CONFIRMED | M | F-FM-08 |
| EV-075 | W08 | FM | Scheduling | Planned work against assets or locations; 52-week planner workload forecast | CONFIRMED | H | F-FM-04 |
| EV-076 | W11,W17 | FM | PPM | Preventive maintenance schedules; compliance schedules | CONFIRMED | H | F-FM-04,F-FM-11 |
| EV-077 | W08,W09,W19 | FM | Suppliers | Supplier compliance: licences & insurance recorded and tracked; no manual follow-up | CONFIRMED | H | F-FM-09 |
| EV-078 | W19 | FM | Suppliers | Contractors must meet safeguarding compliance before attending site | CONFIRMED | M | F-FM-09 |
| EV-079 | W08,W09 | FM | Analytics | Costs, supplier performance, asset failures; "deep AI enabled analytics" | CONFIRMED | M | F-FM-13 |
| EV-080 | W08 | FM | CRM | Property owner, tenant, resident contacts with history of communications, jobs, purchases | CONFIRMED | M | F-FM-14 |
| EV-081 | W08 | FM | Mobile | Workforce FM App: job details, view/prioritise tasks, update in real time, progress tracking | CONFIRMED | H | F-FM-08 |
| EV-082 | W08 | FM | Mobile | Force App: supplier/contractor visibility, real-time tracking, comms | CONFIRMED | M | F-FM-09 |
| EV-083 | W08 | FM | Helpdesk | Building Service Delivery: online help desk; automatic customer updates via Community app | CONFIRMED | M | F-FM-05 |
| EV-084 | W09,W19,W17 | FM | Portal | Customer portal: residents/families/service managers log & track requests, progress updates | CONFIRMED | H | F-FM-05 |
| EV-085 | W11 | FM | Work orders | Requests triaged and assigned; work order management; completion timestamps & photos returned | CONFIRMED | H | F-FM-05,F-FM-06 |
| EV-086 | W11 | FM | Integration | Conpago bidirectional integration: inbound requests, outbound status in real time, digital access consent | CONFIRMED | H | F-IN-05 |
| EV-087 | W18 | FM | Integration | MyVillage resident app integrated for real-time interaction | CONFIRMED | M | F-IN-05 |
| EV-088 | W18 | FM | Assets | Technicians photograph & GPS-tag assets in mobile app | CONFIRMED | M | F-FM-02 |
| EV-089 | W18 | FM | BI | Embedded BI dashboards; client self-serve reporting on work, KPIs, compliance | CONFIRMED | M | F-FM-13 |
| EV-090 | W18 | FM | Approvals | Digital client approval workflow for variation works & cost approvals | CONFIRMED | M | F-FM-10 |
| EV-091 | W07 | FM | Assets | Asset warranty status visible when viewing assets and raising jobs | CONFIRMED | M | F-FM-02 |
| EV-092 | W07 | FM | Notifications | Job assignee notifications for planned jobs | CONFIRMED | M | F-SH-05 |
| EV-093 | W07 | FM | Hierarchy | Regions import | CONFIRMED | M | F-FM-01 |
| EV-094 | W08 | FM | Commerce | Optional E-Services storefront; aged-care appointment booking | CONFIRMED | M | — |
| EV-095 | W08 | FM | Market | Sectors: FM providers, health & aged care, NDIS, education, government, retail, utilities, property, infrastructure | CONFIRMED | H | — |
| EV-096 | W17 | FM | Outcome | 30% reduction in WO processing time; client portals; KPI reporting; ISO 55001 support | CONFIRMED | M | F-FM-06,F-FM-13 |
| EV-097 | W08 vs W11/W17/W18 | FM | Terminology | "Job" (FM page, updates) and "work order" (case studies) used interchangeably | CONFLICT (terminology) | M | glossary |
| EV-098 | W08 | FM | SLA | SLAs tracked in Ops Centre | CONFIRMED | M | F-FM-07 |
| EV-099 | W11 | FM | Integration | TVRG building central data store across platforms for capex planning (in progress) | CONFIRMED | L | F-SH-10 |
| EV-110 | W04 | Strata | AI | Roadmap: AI Assistant answering portfolio/operational questions | CONFIRMED (announced) | L | F-AI-02 |
| EV-111 | W04 | Strata | AI | Roadmap: invoice processing — upload, extract, allocate, progress automatically | CONFIRMED (announced) | L | F-AI-06 |
| EV-112 | W04 | Strata | AI | Roadmap: AI-assisted onboarding reduces migration time | CONFIRMED (announced) | L | F-SH-09 |
| EV-113 | W05 | Strata | AI (partner) | Email assistant drafts owner/committee replies using live data in user's tone; human reviews & sends | CONFIRMED | M | F-AI-05 |
| EV-114 | W05 | Strata | AI (partner) | Teams assistant gives source-backed answers on plan/owner/levy/ticket questions | CONFIRMED | M | F-AI-02,F-AI-04 |
| EV-115 | W05 | Strata | AI governance | Operates within Urbanise AI governance framework; no customer data used to train models | CONFIRMED | M | F-AI-01 |
| EV-116 | W05 | Strata | AI (partner) | Configuration during implementation: templates, workflows, permissions per portfolio | CONFIRMED | M | F-AI-01 |
| EV-117 | W05,W03 | Strata | AI outcome | "Up to 30%" time saved per manager; 60% faster email response | CONFIRMED (claim) | L | — |
| EV-118 | — | Both | AI | Production AI model, prompts, RAG design, vendor | UNKNOWN | — | — |

---

## Appendix I — Traceability matrix

Verbatim from `14-traceability/TRACEABILITY_MATRIX.md` (53 features). The Plane item for each feature is in Appendix A (by requirement) and in §31.

| Feature | Evidence ID(s) | Requirement | User Story | Workflow | Business Rule | Data Entity | API | UI | Permission | Integration | Test | Demo |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| F-SH-01 Tenancy | EV-015 (INFERRED) | FR-SH-01/02 | US-01 | WF-01 | BR-SH-01 | Tenant, Membership | /tenants | SCR-002 | platform.tenant.manage | — | FT-SH-01, TEN-01..12 | 23 |
| F-SH-02 Identity/SSO | EV-006 | FR-SH-03/04 | US-02 | WF-02 | — | User | /me, Keycloak | SCR-001 | authenticated | INT-07 | FT-SH-02/03, SEC-05/06, INT-T-16 | 1 |
| F-SH-03 RBAC | EV-041, EV-032 | FR-SH-05 | US-03 | — | BR-SH-01 | RoleAssignment | /users/{id}/role-assignments | SCR-003 | platform.user.manage | — | FT-SH-04, RBAC-N01..16 | 23 |
| F-SH-04 Documents | EV-014, EV-037 | FR-SH-06 | US-22 | WF-13 | BR-SH-03 | Document | /documents | SCR-005, SCR-154 | document.* | — | FT-SH-05, DOC-01..08, SEC-10/11 | 14 |
| F-SH-05 Notifications | EV-022, EV-092 | FR-SH-07/08 | US-08 | WF-05, WF-16 | BR-SH-04 | Notification, Template | /notifications | SCR-006 | own | INT-06 | FT-SH-06, NOT-01..10 | 4 |
| F-SH-06 Audit | EV-013, EV-002 | FR-SH-09 | US-45 | all | BR-SH-02 | AuditEvent | /audit-events | SCR-004 | platform.audit.read | — | FT-SH-07, SEC-12 | 23 |
| F-SH-07 Search | — (PROPOSED) | FR-SH-10 | US-46 | — | — | search_index | /search | SCR-007 | scoped | — | FT-SH-08, TEN-03 | 2 |
| F-SH-08 Tasks/notes | EV-012 | FR-SH-11 | US-12 (task), US-39 | WF-08, WF-27 | — | Task, Note | /tasks | SCR-009 | task.manage | — | FT-SH-09 | 14 |
| F-SH-09 Imports | EV-009, EV-093 | FR-SH-12 | US-04 | WF-01 | BR-SH-05 | ImportJob | /imports | SCR-008 | platform.import.run | — | FT-SH-10, E2E-SH-02 | App. A |
| F-SH-10 API & webhooks | EV-007, EV-008 | FR-SH-13 | US-44 | WF-26 | — | ApiClient, WebhookSubscription | /integration/clients, /webhooks | Settings › Integrations | integration.client.manage | INT-05 | FT-SH-11, WH-01..07 | 15, 18 |
| F-SH-11 Contextual help | EV-005 | FR-SH-14 | **GAP** (accepted) | — | — | — | — | all (help icon) | — | — | UI-HELP | **GAP** (accepted) |
| F-ST-01 Register | EV-029, EV-056 | FR-ST-01/02 | US-05, US-06 | WF-03 | BR-ST-20 | Scheme, Building, Lot, Ownership, Occupancy | /strata/schemes, /lots, /ownerships | SCR-102..105 | strata.scheme.*, strata.contact.manage | — | FT-ST-01/02 | 2 |
| F-ST-02 Budget & funds | EV-020, EV-038, EV-044 | FR-ST-03/04 | US-07 | WF-04 | BR-ST-01/02/15 | Budget, Fund, GLAccount | /strata/budgets | SCR-106 | strata.budget.* | — | FT-ST-03/04, FIN-01 | 3 |
| F-ST-03 Levies | EV-020, EV-021, EV-050 | FR-ST-05/06/07 | US-07, US-08 | WF-04, WF-05 | BR-ST-03/04/10 | LevySchedule, Charge, LevyRun, LevyNotice | /levy-runs, /charges | SCR-107 | strata.levy.issue | INT-02 | FT-ST-03..06, FIN-01, PERF-03 | 3, 4 |
| F-ST-04 Payments | EV-034, EV-050 | FR-ST-08/09 | US-09 | WF-06 | BR-ST-05/06 | Payment, PaymentAllocation | /strata/payments, /portal/payments/intent, /pay | SCR-108, SCR-152 | strata.payment.create, owner | INT-02 | FT-ST-07..09, FIN-02, INT-T-05..08 | 5 |
| F-ST-05 Bank & reconciliation | EV-042, EV-051, EV-023 | FR-ST-10 | US-10, US-11 | WF-07 | BR-ST-12 | BankStatement, BankTransaction, Reconciliation | /bank-accounts/{id}/statements, /bank-transactions | SCR-109 | strata.bank.reconcile | INT-01 | FT-ST-10/11, INT-T-01..03, PERF-04 | 6 |
| F-ST-06 Arrears | EV-024..026, EV-039 | FR-ST-11..14 | US-12, US-13 | WF-08 | BR-ST-07/08/09/11 | ArrearsCase, ArrearsAction, DebtReferral, PaymentPlan | /strata/arrears | SCR-110 | strata.arrears.* | INT-03 | FT-ST-12..15, FIN-06/07, INT-T-09 | 7 |
| F-ST-07 Trust ledger | EV-043, EV-041 | FR-ST-15 | US-11 | WF-07 | BR-ST-12 | JournalEntry, LedgerLine, Period | /strata/journals, /periods | SCR-120 | strata.journal.post, strata.period.close | — | FT-ST-16, FIN-03/04/08/09 | 6 |
| F-ST-08 Invoices & payables | EV-040, EV-042, EV-044, EV-052 | FR-ST-16/17 | US-14..16 | WF-09 | BR-ST-13..16 | SupplierInvoice, ApprovalRequest, PaymentBatch | /supplier-invoices, /approvals, /payment-batches | SCR-111/112, SCR-156 | strata.invoice.*, strata.payment_batch.submit | INT-01 | FT-ST-17..20, INT-T-04 | 8, 9, 10 |
| F-ST-09 Procurement | EV-053 | FR-ST-18 | US-17 | WF-10 | BR-ST-17 | QuoteRequest, Quote, StrataWorkOrder | /quote-requests, /strata/work-orders | SCR-114 | strata.workorder.manage | — | FT-ST-21 | 7a |
| F-ST-10 Meetings & voting | EV-045, EV-046 | FR-ST-19..21 | US-18..20 | WF-11 | BR-ST-18/19 | Meeting, Motion, Vote, Proxy | /strata/meetings, /motions/{id}/votes | SCR-115/116, SCR-157 | strata.meeting.manage, strata.vote.cast | INT-04 | FT-ST-22..25, INT-T-10 | 12 |
| F-ST-11 Comms | EV-047, EV-022 | FR-ST-22 | US-21 | WF-12 | BR-ST-21 | Campaign | /strata/campaigns | SCR-117 | strata.campaign.send | INT-06 | FT-ST-26, NOT-04 | 13 |
| F-ST-12 Owner portal | EV-032..040 | FR-ST-23/24 | US-22..24, US-15 | WF-13 | BR-ST-20 | PortalSite | /portal/* | SCR-151..158 | owner, committee_member, occupier | — | FT-ST-27/28, E2E-ST-08, RBAC-N01..03 | 5, 9 |
| F-ST-13 Community wall | EV-036 | FR-ST-25 | US-47 | WF-13 | — | WallPost | /portal/walls | SCR-155 | strata.wall.post | — | FT-ST-29, SEC-02 | 2a |
| F-ST-14 Insurance & compliance | EV-054, EV-055 | FR-ST-26 | US-25 | WF-27 | BR-ST-22 | InsurancePolicy, ComplianceItem | /insurance-policies, /compliance-items | SCR-119 | strata.insurance.manage | — | FT-ST-30 | 2 |
| F-ST-15 Reports & dashboard | EV-027, EV-028, EV-031, EV-059 | FR-ST-27..30 | US-26 | WF-14 | BR-ST-07 | ReportSchedule, ReportRun | /strata/reports, /report-schedules, /strata/dashboard | SCR-101, SCR-118 | strata.report.run | INT-06 | FT-ST-31..33, FIN-10, PERF-07 | 1, 11 |
| F-FM-01 Properties & locations | EV-093, EV-070 | FR-FM-01 | US-27 | WF-15 | — | Region, Property, Location | /fm/properties, /fm/locations | SCR-202/203 | fm.property.manage | — | FT-FM-01 | 16 |
| F-FM-02 Asset register | EV-072, EV-088, EV-091 | FR-FM-02 | US-27 | WF-15 | BR-FM-06 | Asset, AssetType | /fm/assets | SCR-204/205, SCR-253 | fm.asset.* | — | FT-FM-02 | 16 |
| F-FM-03 Lifecycle | EV-072, EV-073 | FR-FM-03 | US-28 | WF-22 | BR-FM-12 | AssetPlan, AssetPlanLine | /fm/asset-plans | SCR-206 | fm.assetplan.manage | — | FT-FM-03, E2E-FM-04 | 20 |
| F-FM-04 PPM & planner | EV-075, EV-076 | FR-FM-04/05 | US-29 | WF-16 | BR-FM-04/05 | MaintenancePlan, MaintenanceSchedule | /fm/maintenance-plans, /fm/planner | SCR-207/208 | fm.maintenanceplan.manage | — | FT-FM-04/05, E2E-FM-02 | 20 |
| F-FM-05 Service requests & portal | EV-083, EV-084 | FR-FM-06/07 | US-30, US-31 | WF-17 | — | ServiceRequest | /fm/service-requests, /fm/portal/requests | SCR-209, SCR-261 | fm.request.* | INT-05 | FT-FM-06/07 | 15, 16 |
| F-FM-06 Work orders | EV-085, EV-096 | FR-FM-08 | US-31..33 | WF-17, WF-18 | BR-FM-08 | WorkOrder, WorkOrderEvent, Evidence | /fm/work-orders, /transitions | SCR-210/211 | fm.workorder.* | INT-05 | FT-FM-08, API-STATE-01 | 16, 17 |
| F-FM-07 SLA | EV-071, EV-098 | FR-FM-09 | US-34 | WF-19 | BR-FM-01..03 | SLAPolicy, BusinessCalendar, SLAEvent | /fm/sla-policies | SCR-213 | fm.sla.manage | — | FT-FM-09/10 | 16 |
| F-FM-08 Workforce & mobile | EV-074, EV-081 | FR-FM-10/11 | US-33 | WF-18 | BR-FM-11 | Technician, Assignment, TimeEntry | /fm/me/*, /fm/dispatch-board | SCR-212, SCR-251/252 | fm.workorder.execute/assign | — | FT-FM-11/12, E2E-FM-05, PERF-08 | 17 |
| F-FM-09 Suppliers & compliance | EV-077, EV-078, EV-082 | FR-FM-12 | US-32, US-35 | WF-20 | BR-FM-07, BR-SUP-01/02 | Supplier, ComplianceRecord, ComplianceType | /suppliers, /compliance-records | SCR-113, SCR-214, SCR-254 | supplier.* | — | FT-FM-13/14, NOT-07 | 16 |
| F-FM-10 Client approvals | EV-090 | FR-FM-13 | US-36 | WF-21 | BR-FM-09/10 | ApprovalRequest | /approvals, /fm/work-orders/{id}/approval-requests | SCR-215 | fm.approval.decide | — | FT-FM-15, E2E-FM-03 | 19 |
| F-FM-11 Compliance schedules & inspections | EV-076 | FR-FM-14 | US-37 | WF-16 | — | Inspection, InspectionTemplate | /fm/inspection-templates | SCR-207, SCR-211 | fm.maintenanceplan.manage | — | FT-FM-16 | 20a |
| F-FM-12 Ops Centre | EV-071 | FR-FM-15 | US-34 | WF-19 | — | (views) | /fm/ops-centre | SCR-201 | fm.workorder.read | — | FT-FM-17, PERF-06 | 16 |
| F-FM-13 Analytics | EV-079, EV-089 | FR-FM-16 | US-38 | — | — | (MVs) | /fm/analytics | SCR-216 | fm.analytics.read | — | FT-FM-18 | 21 |
| F-FM-14 CRM | EV-080 | FR-FM-17 | US-48 | — | — | Contact | /contacts, /fm/contacts/{id}/history | SCR-217 | fm.workorder.read | — | FT-FM-19 | 20b |
| F-AI-01 Gateway | EV-115, EV-116 | FR-AI-01/07 | US-39 | WF-23 | BR-AI-01..04 | AIConversation, AIToolCall, AIActionProposal | /ai/conversations, /ai/action-proposals | SCR-301, SCR-304 | ai.assistant.use, ai.settings.manage | INT-10 | AIT-03/04/09..11/18..24 | 14 |
| F-AI-02 Strata tools | EV-110, EV-113 | FR-AI-02 | US-39 | WF-23 | BR-AI-01 | — | /ai/conversations/{id}/messages | SCR-301 | per tool | INT-10 | AIT-01/02 | 14 |
| F-AI-03 FM tools | EV-079 | FR-AI-03 | US-40 | WF-23 | BR-AI-01 | — | same | SCR-301 | per tool | INT-10 | AIT-12/13 | 22 |
| F-AI-04 RAG & citations | EV-114 | FR-AI-04 | US-41 | WF-23 | BR-AI-03 | DocumentChunk, AICitation | same | SCR-301 | document.read | INT-11 | AIT-05..08, 25, DOC-07/08 | 14 |
| F-AI-05 Email drafts | EV-113 | FR-AI-05 | US-42 | WF-24 | BR-AI-02/04 | AIDraft | /ai/drafts | SCR-302 | ai.draft.create | INT-06 | AIT-14/15, E2E-AI-02 | 14a |
| F-AI-06 Invoice extraction | EV-111 | FR-AI-06 | US-43 | WF-25 | — | AIExtraction | /ai/extractions | SCR-303 | strata.invoice.code | INT-10 | AIT-16/17 | 8 |
| F-IN-01 Bank | EV-023, EV-049..052 | FR-IN-01 | US-10 | WF-07, WF-09 | — | BankTransaction | /integrations/bank/* | SCR-109 | — | INT-01 | INT-T-01..04 | 6, 10 |
| F-IN-02 Payments | EV-050 | FR-IN-02 | US-09 | WF-06 | — | Payment | /integrations/payments/* | SCR-152 | — | INT-02 | INT-T-05..08 | 5 |
| F-IN-03 Collections | EV-026 | FR-IN-03 | US-13 | WF-08 | — | DebtReferral | /integrations/collections/* | SCR-110 | — | INT-03 | INT-T-09 | 7 |
| F-IN-04 E-voting inbound | EV-046 | FR-IN-04 | US-49 | WF-11 | — | Motion | /strata/motions/{id}/results | — (API-only) | strata.voting:write scope | INT-04 | INT-T-10 | **GAP** (accepted) |
| F-IN-05 Resident apps | EV-086, EV-087 | FR-IN-05 | US-44 | WF-26 | — | ServiceRequest, ExternalRef | /integrations/resident-apps/* | — | client scope | INT-05 | INT-T-11..14 | 15, 18 |
| F-IN-06 Email/SMS | EV-022 | FR-IN-06 | US-08, US-21 | WF-05, WF-12 | BR-SH-04 | Notification | — | — | — | INT-06 | INT-T-15, NOT-* | 4, 13 |
| F-IN-07 SSO IdP | EV-006 | FR-IN-07 | US-02 | WF-02 | — | User | Keycloak | SCR-001 | — | INT-07 | INT-T-16 | 1 |

Rows: 53 features. Fully linked: 51. Accepted gaps: 2 features (F-SH-11 story/demo; F-IN-04 UI/demo) — see gaps file. 10 gaps found during validation were fixed.

### Accepted traceability gaps

| # | Feature | Missing link | Reason accepted |
|---|---|---|---|
| R-01 | F-SH-11 | User story, demo | Could-priority convenience |
| R-02 | F-IN-04 | UI, demo | Integration-only parity endpoint (C-11) |

## Evidence-level notes
Features resting on INFERRED/PROPOSED evidence (F-SH-01 tenancy, F-SH-07 search, F-IN-04 parity) are design choices for the independent POC, not Urbanise claims.

---

## Appendix J — Decision register

The 16 decision items in Plane (label `BLOCKED / UNKNOWN`). Owners, needed-by dates, blocking status and fallbacks are in §26. A decision is recorded only when its owner makes it; none is converted into a confirmed requirement.

| ID | Plane # | Decision | Priority | Target cycle | Labels | State |
|---|---|---|---|---|---|---|
| D-01 | — | Levy apportionment & rounding rules per jurisdiction | P1 | Day 1 | DECISION, STRATA, BLOCKED / UNKNOWN | Todo |
| D-02 | — | Penalty/interest and early-payment discount rules | P1 | Day 1 | DECISION, STRATA, BLOCKED / UNKNOWN | Todo |
| D-03 | — | Payment allocation order | P1 | Day 2 | DECISION, STRATA, BLOCKED / UNKNOWN | Todo |
| D-04 | — | Arrears level thresholds, actions and fees | P1 | Day 3 | DECISION, STRATA, BLOCKED / UNKNOWN | Todo |
| D-05 | — | Meeting notice, quorum, proxy and voting threshold rules | P2 | — | DECISION, STRATA, BLOCKED / UNKNOWN, POST-DAY-5 | Backlog |
| D-06 | — | Trust accounting statutory requirements (AU states/NZ) | P1 | Day 2 | DECISION, STRATA, BLOCKED / UNKNOWN | Todo |
| D-07 | — | Bank statement formats and receipt matching keys (Macquarie/NAB) | P2 | — | DECISION, INTEGRATION, BLOCKED / UNKNOWN | Backlog |
| D-08 | — | Payment provider and payment rails for pay-now | P2 | — | DECISION, INTEGRATION, BLOCKED / UNKNOWN | Backlog |
| D-09 | — | Partner integration protocols (LevyCollect, StrataVote, Conpago/MyVillage) | P2 | — | DECISION, INTEGRATION, BLOCKED / UNKNOWN | Backlog |
| D-10 | — | FM SLA priority matrix and business calendars | P1 | Day 2 | DECISION, FM, BLOCKED / UNKNOWN | Todo |
| D-11 | — | Asset lifecycle method and benchmark data | P2 | — | DECISION, FM, BLOCKED / UNKNOWN | Backlog |
| D-12 | — | Required supplier compliance document types and minimum cover | P2 | Day 2 | DECISION, FM, BLOCKED / UNKNOWN | Todo |
| D-13 | — | PO sign-off on unresolved conflicts (AI status C-01, owner portal C-04, FM apps C-05, voting C-11) | P1 | Day 1 | DECISION, BLOCKED / UNKNOWN | Todo |
| D-14 | — | Obtain authorized product access / staff UI screenshots | P2 | — | DECISION, BLOCKED / UNKNOWN | Backlog |
| D-15 | — | Approve LLM & embedding providers, data processing terms, and provide API keys for dev/demo | P0 | Day 1 | DECISION, AI, BLOCKED / UNKNOWN | Todo |
| D-16 | — | Demo hosting target (VM/cloud account) and DNS | P1 | Day 2 | DECISION, DEVOPS, BLOCKED / UNKNOWN | Todo |

---

## Appendix K — Risk register

Verbatim from Plane page 04. Working impact and probability grades, plus two risks found during implementation (R-21, R-22), are in §27.

| # | Risk | Mitigation | Item |
|---|---|---|---|
| R-01 | Jurisdiction defaults wrong (⚖) | Configurable; SME decisions D-01..06 | VX-020, VX-025 |
| R-02 | Ledger integrity bugs | DB triggers + FIN property tests + INV jobs | VX-002, VX-022, VX-092 |
| R-03 | Tenant isolation gap | RLS + generated TEN tests | VX-002, VX-007, VX-091 |
| R-04 | RBAC scoping exposes owner data | Scoped repositories, 404 policy, RBAC-N suite | VX-007 |
| R-05 | AI cross-scope leakage | Tools as user; SQL-filtered retrieval | VX-066, VX-068 |
| R-06 | Prompt injection | Delimiters, no auto-writes, AIT-08 | VX-068 |
| R-07 | AI states wrong amounts | Numeric validator (POST-DAY-5 if no time) | VX-066 |
| R-08 | LLM cost/availability | Budget, circuit breaker, mock-llm | VX-066 |
| R-09 | Mocks hide real complexity | Documented limitation; contract tests | VX-062 |
| R-10 | Day 1 foundation slips → everything slips | Skeleton push in 90 min; parallel dev against contracts | VX-001 |
| R-11 | Bank matching accuracy | Rule order + manual match | VX-024 |
| R-12 | Offline sync complexity | Online-only fallback | VX-064 |
| R-13 | DST/business-time errors | Unit tests | VX-040 |
| R-14 | Overloaded days (4 lane-days > 6.5 h) | Day 5 buffer, scope cut order below | — |
| R-15 | Scope creep | Demo Lite fixed; everything else POST-DAY-5 | — |
| R-16 | UI drifting toward copying Urbanise | Own design system; no trademarks | VX-060 |
| R-17 | Lifecycle assumptions | Labelled illustrative | VX-047 |
| R-18 | Supplier bank-detail fraud | Encrypted, step-up (thin) | VX-042 |
| R-19 | OpenAPI partial → contract drift | Each item extends spec; FX-14 | all |
| R-20 | SME availability for UAT | Book SMEs now | D-01..06 |

---

## Appendix L — Plane backlog mapping

All 24 epics and 87 work items from `16-plane/backlog.json`, with Plane sequence numbers from `plane_ids.json`. States: VX-001..003 are In Progress in Plane (read 23 Nov 2026); every other item is as recorded (Todo for Day 1, Backlog otherwise). No project item is Done.

### Epics

| Epic | Plane # | Title | Module | Evidence |
|---|---|---|---|---|
| EP-01 | — | Platform Foundation | M01 | PROPOSED |
| EP-02 | — | Identity, Tenancy & RBAC | M02 | PROPOSED |
| EP-03 | — | Strata — Scheme Register & Provisioning | M03 | CONFIRMED |
| EP-04 | — | Strata — Trust Ledger, Budgets & Levies | M03 | CONFIRMED |
| EP-05 | — | Strata — Payments & Bank Reconciliation | M03 | CONFIRMED |
| EP-06 | — | Strata — Arrears & Debt Recovery | M03 | CONFIRMED |
| EP-07 | — | Strata — Supplier Invoices, Procurement & Approvals | M03 | OBSERVED |
| EP-08 | — | Strata — Meetings, Voting, Comms, Wall & Insurance | M03 | CONFIRMED |
| EP-09 | — | Strata — Owner Portal (PWA) | M03 | OBSERVED |
| EP-10 | — | FM — Properties, Assets & Lifecycle | M04 | CONFIRMED |
| EP-11 | — | FM — Planned Maintenance & 52-week Planner | M04 | CONFIRMED |
| EP-12 | — | FM — Service Requests, Work Orders & SLA | M04 | CONFIRMED |
| EP-13 | — | FM — Workforce & Technician Mobile | M04 | CONFIRMED |
| EP-14 | — | Suppliers & Contractor Compliance (shared) | M04 | CONFIRMED |
| EP-15 | — | Shared Workflow — Documents, Notifications, Approvals, Tasks, Search | M05 | CONFIRMED |
| EP-16 | — | AI Assistant & RAG | M06 | PROPOSED |
| EP-17 | — | Integrations & Mock Providers | M07 | CONFIRMED |
| EP-18 | — | Reporting & Dashboards | M08 | OBSERVED |
| EP-19 | — | Frontend Shell & Staff UX | M09 | PROPOSED |
| EP-20 | — | Security Hardening & Verification | M10 | PROPOSED |
| EP-21 | — | Testing & Quality | M11 | PROPOSED |
| EP-22 | — | DevOps & Environments | M12 | PROPOSED |
| EP-23 | — | Day 5 Validation, Demo & Release Gate | M11 | PROPOSED |
| EP-24 | — | Decisions Required & Unknowns | — | UNKNOWN |

### Work items

| ID | Plane # | Title | Epic | Lane | Cycle | Priority | Est. h | Depends on | Evidence | State |
|---|---|---|---|---|---|---|---|---|---|---|
| VX-001 | — | Bootstrap monorepo, docker-compose stack and CI baseline | EP-22 | DEV4 | Day 1 | P0 | 4 | — | PROPOSED | In Progress (implemented locally, `4eeac95`) |
| VX-002 | — | Apply reference schema baseline with RLS, ledger triggers and grants | EP-01 | DEV2 | Day 1 | P0 | 4 | VX-001 | PROPOSED | In Progress (implemented locally, `380ad18`) |
| VX-003 | — | Implement API core: tenant context, Problem errors, cursor pagination, idempotency, request logging | EP-01 | DEV1 | Day 1 | P0 | 2.5 | VX-001 | PROPOSED | In Progress (implemented locally, `20125bf`) |
| VX-004 | — | Implement authentication: Keycloak realm, JWT guard, server-side role resolution, /me | EP-02 | DEV1 | Day 1 | P0 | 2.5 | VX-001 | PROPOSED | Todo |
| VX-005 | — | Implement RBAC permission catalog, @Permission guard and route-coverage test | EP-02 | DEV1 | Day 1 | P0 | 2 | VX-004 | PROPOSED | Todo |
| VX-006 | — | Implement audit writer (hash chain), transactional outbox, BullMQ relay and Clock-based scheduler | EP-01 | DEV3 | Day 1 | P0 | 4 | VX-002 | PROPOSED | Todo |
| VX-020 | — | Build Strata money & calculation library with property tests (apportionment, CRN, ageing, allocation, penalty) | EP-04 | DEV2 | Day 1 | P0 | 3 | VX-001 | PROPOSED | Todo |
| VX-040 | — | Build FM calculation library: business-time SLA, RRULE occurrences, lifecycle formula, WO state table | EP-12 | DEV3 | Day 1 | P0 | 2.5 | VX-001 | PROPOSED | Todo |
| VX-060 | — | Implement web app shell with OIDC login, role-aware navigation and generated API client | EP-19 | DEV4 | Day 1 | P0 | 3 | VX-001, VX-004 | PROPOSED | Todo |
| VX-007 | — | Implement RBAC scope predicates and tenant-isolation / RBAC negative test suites | EP-02 | DEV1 | Day 2 | P0 | 3 | VX-005, VX-002 | PROPOSED | Backlog |
| VX-008 | — | Implement document service: presigned upload, AV scan, type validation, visibility/ACL, signed download | EP-15 | DEV1 | Day 2 | P1 | 3.5 | VX-003, VX-005 | CONFIRMED | Backlog |
| VX-021 | — | Implement Strata scheme register and provisioning (schemes, buildings, lots, contacts, ownerships) | EP-03 | DEV2 | Day 2 | P0 | 3.5 | VX-003, VX-005, VX-006 | CONFIRMED | Backlog |
| VX-022 | — | Implement trust ledger posting service, period close and trial balance | EP-04 | DEV2 | Day 2 | P0 | 3 | VX-002, VX-021 | CONFIRMED | Backlog |
| VX-041 | — | Implement FM properties, location tree, asset types and asset register with demo seed | EP-10 | DEV3 | Day 2 | P0 | 3.5 | VX-003, VX-005, VX-006 | CONFIRMED | Backlog |
| VX-042 | — | Implement shared suppliers, compliance records, status computation and assignment gate | EP-14 | DEV3 | Day 2 | P0 | 3 | VX-003, VX-005, VX-008 | CONFIRMED | Backlog |
| VX-061 | — | Build UI kit: DataTable, FilterBar, forms, money components, status badges, UX states | EP-19 | DEV4 | Day 2 | P0 | 3 | VX-060 | PROPOSED | Backlog |
| VX-062 | — | Build mock providers: payments, bank, collections, resident app, SMS, LLM; wire Mailpit | EP-17 | DEV4 | Day 2 | P0 | 3.5 | VX-001 | CONFIRMED | Backlog |
| VX-009 | — | Implement notification dispatcher (email, in-app SSE, SMS mock) with templates, contact preferences and minimal task API | EP-15 | DEV1 | Day 3 | P1 | 2.5 | VX-006, VX-062 | CONFIRMED | Backlog |
| VX-010 | — | Implement shared approvals engine (requests, routing by amount/scope, decisions, expiry) | EP-15 | DEV1 | Day 3 | P0 | 1.0 | VX-005, VX-006 | OBSERVED | Backlog |
| VX-066 | — | Implement AI gateway with Strata & FM read tools, action proposals and audit | EP-16 | DEV1 | Day 3 | P1 | 3 | VX-005, VX-021, VX-041, D-15 | PROPOSED | Backlog |
| VX-023 | — | Implement budgets, levy schedule generation and automatic levy runs with notices and pay links | EP-04 | DEV2 | Day 3 | P0 | 3.5 | VX-020, VX-022, VX-062, VX-009 | CONFIRMED | Backlog |
| VX-024 | — | Implement payments (pay-now webhook, manual receipt, allocation) and bank statement import with auto-match and reconciliation lock | EP-05 | DEV2 | Day 3 | P0 | 3.5 | VX-020, VX-022, VX-062 | CONFIRMED | Backlog |
| VX-043 | — | Implement service requests, triage and FM work order lifecycle with assignment, evidence and SLA engine | EP-12 | DEV3 | Day 3 | P0 | 4.5 | VX-040, VX-041, VX-042, VX-009, VX-062 | CONFIRMED | Backlog |
| VX-044 | — | Implement PPM maintenance plans, occurrence generation and 52-week planner API | EP-11 | DEV3 | Day 3 | P1 | 2 | VX-040, VX-041, VX-043 | CONFIRMED | Backlog |
| VX-063 | — | Build Strata staff screens for the demo path (dashboard, schemes, lot ledger, budget/levies, receipts, bank rec, arrears, invoices) | EP-19 | DEV4 | Day 3 | P0 | 3.5 | VX-061, VX-021, VX-022 | PROPOSED | Backlog |
| VX-064 | — | Build FM staff screens and technician PWA for the demo path (Ops Centre, triage, WO detail, planner, job execution offline) | EP-19 | DEV4 | Day 3 | P0 | 3.5 | VX-061, VX-041, VX-043 | PROPOSED | Backlog |
| VX-011 | — | Implement global search index and /search endpoint (scope-filtered) | EP-15 | DEV1 | — | P2 | 2 | VX-006, VX-007 | PROPOSED | Backlog |
| VX-068 | — | Implement document RAG: chunking, embeddings, scope-filtered hybrid retrieval and citation validator | EP-16 | DEV1 | Day 4 | P1 | 3 | VX-008, VX-066, D-15 | PROPOSED | Backlog |
| VX-012 | — | Apply security hardening: headers/CSP, rate limits, CI SAST & dependency scans, audit verifier and invariants job | EP-20 | DEV1 | Day 4 | P0 | 3.5 | VX-003, VX-006, VX-022 | PROPOSED | Backlog |
| VX-025 | — | Implement arrears engine: levels L1–L3, notices, penalties, hold, debt referral to mock collections | EP-06 | DEV2 | Day 4 | P0 | 2.5 | VX-020, VX-023, VX-024, VX-009, VX-062 | CONFIRMED | Backlog |
| VX-026 | — | Implement supplier invoices with approval routing (staff/committee) and payment batches to mock bank | EP-07 | DEV2 | Day 4 | P1 | 2.5 | VX-010, VX-022, VX-042, VX-062 | OBSERVED | Backlog |
| VX-070 | — | Implement Aged Debtors report (JSON/PDF) and Strata dashboard KPIs | EP-18 | DEV2 | Day 4 | P0 | 1.5 | VX-022, VX-025 | OBSERVED | Backlog |
| VX-045 | — | Implement client variation approvals (NTE) and FM customer portal request tracking | EP-12 | DEV3 | Day 4 | P1 | 2 | VX-010, VX-043 | CONFIRMED | Backlog |
| VX-046 | — | Implement Ops Centre aggregates and basic FM analytics (cost by property, SLA %, supplier performance) | EP-18 | DEV3 | Day 4 | P1 | 2 | VX-043, VX-044 | CONFIRMED | Backlog |
| VX-047 | — | Implement 10-year asset lifecycle plan generation and CAPEX export | EP-10 | DEV3 | Day 4 | P1 | 2 | VX-040, VX-041 | CONFIRMED | Backlog |
| VX-065 | — | Build owner portal PWA (home tiles, ledger & pay, requests, documents, committee approvals) | EP-09 | DEV4 | Day 4 | P0 | 2.5 | VX-061, VX-024, VX-026, VX-008 | OBSERVED | Backlog |
| VX-069 | — | Build AI assistant panel UI (streaming, citations, action proposal confirm) | EP-16 | DEV4 | Day 4 | P1 | 1.5 | VX-060, VX-066 | PROPOSED | Backlog |
| VX-067 | — | Build cross-module Playwright E2E suite for the Demo Lite path and seed reset | EP-21 | DEV4 | Day 4 | P0 | 1.5 | VX-063, VX-064, VX-065 | PROPOSED | Backlog |
| VX-071 | — | Deploy demo environment (compose on single VM) with seed reset and smoke check | EP-22 | DEV4 | Day 4 | P0 | 1 | VX-001, VX-012 | PROPOSED | Backlog |
| VX-090 | — | Day 5: Full system smoke and Demo Lite critical-workflow run | EP-23 | DEV4 | Day 5 | P0 | 2 | VX-067, VX-071 | PROPOSED | Backlog |
| VX-091 | — | Day 5: Security validation run (auth, RBAC negatives, tenant isolation, document access, AI authz/injection) | EP-23 | DEV1 | Day 5 | P0 | 2 | VX-007, VX-012, VX-068 | PROPOSED | Backlog |
| VX-092 | — | Day 5: Strata financial integrity validation (FIN tests, invariants, report totals) | EP-23 | DEV2 | Day 5 | P0 | 2 | VX-025, VX-026, VX-070 | PROPOSED | Backlog |
| VX-093 | — | Day 5: FM workflow validation (SLA clock, compliance gate, offline sync, resident-app round trip) | EP-23 | DEV3 | Day 5 | P0 | 2 | VX-043, VX-045, VX-064 | PROPOSED | Backlog |
| VX-094 | — | Day 5: AI evaluation subset run and AI demo rehearsal | EP-23 | DEV1 | Day 5 | P1 | 1.5 | VX-066, VX-068, VX-069 | PROPOSED | Backlog |
| VX-095 | — | Day 5: Regression and gap-closure buffer (P0/P1 bug fixing) | EP-23 | DEV2 | Day 5 | P0 | 4 | VX-090 | PROPOSED | Backlog |
| VX-096 | — | Day 5: Traceability and documentation verification (update matrix with Plane IDs and test results) | EP-23 | DEV3 | Day 5 | P1 | 1.5 | VX-090 | PROPOSED | Backlog |
| VX-097 | — | Day 5: Known-gap review and post-Day-5 backlog grooming | EP-23 | DEV4 | Day 5 | P1 | 1 | VX-090 | PROPOSED | Backlog |
| VX-098 | — | Day 5: Reduced performance smoke (k6 PERF-01/03/04 at small scale) | EP-23 | DEV3 | Day 5 | P2 | 1 | VX-071 | PROPOSED | Backlog |
| VX-099 | — | Release Readiness / Demo Gate | EP-23 | DEV1 | Day 5 | P0 | 1 | VX-090, VX-091, VX-092, VX-093, VX-094, VX-095, VX-096 | PROPOSED | Backlog |
| D-01 | — | Decision Required: Levy apportionment & rounding rules per jurisdiction | EP-24 | PO/SME | Day 1 | P1 | 0 | — | UNKNOWN | Todo |
| D-02 | — | Decision Required: Penalty/interest and early-payment discount rules | EP-24 | PO/SME | Day 1 | P1 | 0 | — | UNKNOWN | Todo |
| D-03 | — | Decision Required: Payment allocation order | EP-24 | PO/SME | Day 2 | P1 | 0 | — | UNKNOWN | Todo |
| D-04 | — | Decision Required: Arrears level thresholds, actions and fees | EP-24 | PO/SME | Day 3 | P1 | 0 | — | UNKNOWN | Todo |
| D-05 | — | Decision Required: Meeting notice, quorum, proxy and voting threshold rules | EP-24 | PO/SME | — | P2 | 0 | — | UNKNOWN | Backlog |
| D-06 | — | Decision Required: Trust accounting statutory requirements (AU states/NZ) | EP-24 | PO/SME | Day 2 | P1 | 0 | — | UNKNOWN | Todo |
| D-07 | — | Decision Required: Bank statement formats and receipt matching keys (Macquarie/NAB) | EP-24 | PO/SME | — | P2 | 0 | — | UNKNOWN | Backlog |
| D-08 | — | Decision Required: Payment provider and payment rails for pay-now | EP-24 | PO/SME | — | P2 | 0 | — | UNKNOWN | Backlog |
| D-09 | — | Decision Required: Partner integration protocols (LevyCollect, StrataVote, Conpago/MyVillage) | EP-24 | PO/SME | — | P2 | 0 | — | UNKNOWN | Backlog |
| D-10 | — | Decision Required: FM SLA priority matrix and business calendars | EP-24 | PO/SME | Day 2 | P1 | 0 | — | UNKNOWN | Todo |
| D-11 | — | Decision Required: Asset lifecycle method and benchmark data | EP-24 | PO/SME | — | P2 | 0 | — | UNKNOWN | Backlog |
| D-12 | — | Decision Required: Required supplier compliance document types and minimum cover | EP-24 | PO/SME | Day 2 | P2 | 0 | — | UNKNOWN | Todo |
| D-13 | — | Decision Required: PO sign-off on unresolved conflicts (AI status C-01, owner portal C-04, FM apps C-05, voting C-11) | EP-24 | PO/SME | Day 1 | P1 | 0 | — | UNKNOWN | Todo |
| D-14 | — | Decision Required: Obtain authorized product access / staff UI screenshots | EP-24 | PO/SME | — | P2 | 0 | — | UNKNOWN | Backlog |
| D-15 | — | Decision Required: Approve LLM & embedding providers, data processing terms, and provide API keys for dev/demo | EP-24 | PO/SME | Day 1 | P0 | 0 | — | UNKNOWN | Todo |
| D-16 | — | Decision Required: Demo hosting target (VM/cloud account) and DNS | EP-24 | PO/SME | Day 2 | P1 | 0 | — | UNKNOWN | Todo |
| FX-01 | — | Meetings, motions, e-voting, proxies and minutes | EP-08 | DEV2 | — | P3 | 16 | D-05 | CONFIRMED | Backlog |
| FX-02 | — | Comms campaigns with dynamic audiences and test send | EP-08 | DEV2 | — | P3 | 8 | VX-009 | CONFIRMED | Backlog |
| FX-03 | — | Community & committee wall with moderation | EP-08 | DEV4 | — | P3 | 6 | VX-065 | CONFIRMED | Backlog |
| FX-04 | — | Strata insurance & compliance register with renewal tasks | EP-08 | DEV2 | — | P3 | 6 | — | CONFIRMED | Backlog |
| FX-05 | — | Quote requests, quote comparison and strata work orders (+ escalate to FM) | EP-07 | DEV2 | — | P3 | 10 | VX-042 | CONFIRMED | Backlog |
| FX-06 | — | Data import wizard and templates (schemes, lots, owners, assets, opening balances) | EP-15 | DEV1 | — | P3 | 12 | — | CONFIRMED | Backlog |
| FX-07 | — | FM inspections & compliance schedules with follow-up WOs | EP-11 | DEV3 | — | P3 | 6 | VX-044 | CONFIRMED | Backlog |
| FX-08 | — | CRM contact history and dispatch board | EP-13 | DEV3 | — | P3 | 10 | VX-043 | CONFIRMED | Backlog |
| FX-09 | — | Scheduled report distribution and full Strata report set (TB, I&E, BS, levy register, statements) | EP-18 | DEV2 | — | P3 | 14 | VX-070 | CONFIRMED | Backlog |
| FX-10 | — | Full FM analytics and client self-serve reports | EP-18 | DEV3 | — | P3 | 10 | VX-046 | CONFIRMED | Backlog |
| FX-11 | — | AI email reply drafts (human-in-the-loop) | EP-16 | DEV1 | — | P3 | 6 | VX-066 | CONFIRMED | Backlog |
| FX-12 | — | AI invoice field extraction with confidence review | EP-16 | DEV1 | — | P3 | 8 | VX-026 | CONFIRMED | Backlog |
| FX-13 | — | Public API clients and webhook subscription management (incl. redelivery, auto-disable) | EP-17 | DEV1 | — | P3 | 8 | VX-043 | CONFIRMED | Backlog |
| FX-14 | — | Complete OpenAPI for all ~190 catalogued operations and oasdiff gate | EP-21 | DEV1 | — | P2 | 8 | — | PROPOSED | Backlog |
| FX-15 | — | Full performance suite, ZAP DAST, backup/restore rehearsal | EP-21 | DEV3 | — | P3 | 12 | VX-071 | PROPOSED | Backlog |
| FX-16 | — | Observability stack: OTel → Grafana dashboards, alerts and runbooks | EP-22 | DEV4 | — | P3 | 10 | VX-071 | PROPOSED | Backlog |
| FX-17 | — | Cloud reference deployment (ECS/Helm), release pipeline with signing and SBOM | EP-22 | DEV4 | — | P3 | 14 | VX-071 | PROPOSED | Backlog |
| FX-18 | — | Full AI evaluation datasets and CI gates; owner-facing AI (BL-13) | EP-16 | DEV1 | — | P3 | 12 | VX-094 | PROPOSED | Backlog |
| FX-19 | — | Accessibility audit, responsive polish, global search UI, saved views | EP-19 | DEV4 | — | P3 | 10 | VX-011 | PROPOSED | Backlog |
| FX-20 | — | Payment plans self-service, special levies UI, collections full lifecycle | EP-06 | DEV2 | — | P3 | 10 | VX-025 | PROPOSED | Backlog |
| FX-22 | — | Tasks, notes and timeline UI with configurable automation rules | EP-15 | DEV1 | — | P3 | 8 | VX-009 | CONFIRMED | Backlog |
| FX-21 | — | Future backlog umbrella (BL-01..BL-20: native apps, real banks, E-Services, term deposits, M365 channels…) | EP-22 | None | — | P3 | 0 | — | CONFIRMED | Backlog |

---

## Appendix M — Developer allocation

Hours per lane per day, computed from `backlog.json` (capacity 6.5 productive h/dev/day).

| Lane | Day | Items | Hours |
|---|---|---|---|
| DEV1 | Day 1 | VX-003 (2.5 h); VX-004 (2.5 h); VX-005 (2 h) | 7 |
| DEV1 | Day 2 | VX-007 (3 h); VX-008 (3.5 h) | 6.5 |
| DEV1 | Day 3 | VX-009 (2.5 h); VX-010 (1.0 h); VX-066 (3 h) | 6.5 |
| DEV1 | Day 4 | VX-068 (3 h); VX-012 (3.5 h) | 6.5 |
| DEV1 | Day 5 | VX-091 (2 h); VX-094 (1.5 h); VX-099 (1 h) | 4.5 |
| DEV1 | Unscheduled / post-Day-5 | VX-011 (2 h); FX-06 (12 h); FX-11 (6 h); FX-12 (8 h); FX-13 (8 h); FX-14 (8 h); FX-18 (12 h); FX-22 (8 h) | 64 |
| DEV2 | Day 1 | VX-002 (4 h); VX-020 (3 h) | 7 |
| DEV2 | Day 2 | VX-021 (3.5 h); VX-022 (3 h) | 6.5 |
| DEV2 | Day 3 | VX-023 (3.5 h); VX-024 (3.5 h) | 7 |
| DEV2 | Day 4 | VX-025 (2.5 h); VX-026 (2.5 h); VX-070 (1.5 h) | 6.5 |
| DEV2 | Day 5 | VX-092 (2 h); VX-095 (4 h) | 6 |
| DEV2 | Unscheduled / post-Day-5 | FX-01 (16 h); FX-02 (8 h); FX-04 (6 h); FX-05 (10 h); FX-09 (14 h); FX-20 (10 h) | 64 |
| DEV3 | Day 1 | VX-006 (4 h); VX-040 (2.5 h) | 6.5 |
| DEV3 | Day 2 | VX-041 (3.5 h); VX-042 (3 h) | 6.5 |
| DEV3 | Day 3 | VX-043 (4.5 h); VX-044 (2 h) | 6.5 |
| DEV3 | Day 4 | VX-045 (2 h); VX-046 (2 h); VX-047 (2 h) | 6 |
| DEV3 | Day 5 | VX-093 (2 h); VX-096 (1.5 h); VX-098 (1 h) | 4.5 |
| DEV3 | Unscheduled / post-Day-5 | FX-07 (6 h); FX-08 (10 h); FX-10 (10 h); FX-15 (12 h) | 38 |
| DEV4 | Day 1 | VX-001 (4 h); VX-060 (3 h) | 7 |
| DEV4 | Day 2 | VX-061 (3 h); VX-062 (3.5 h) | 6.5 |
| DEV4 | Day 3 | VX-063 (3.5 h); VX-064 (3.5 h) | 7 |
| DEV4 | Day 4 | VX-065 (2.5 h); VX-069 (1.5 h); VX-067 (1.5 h); VX-071 (1 h) | 6.5 |
| DEV4 | Day 5 | VX-090 (2 h); VX-097 (1 h) | 3 |
| DEV4 | Unscheduled / post-Day-5 | FX-03 (6 h); FX-16 (10 h); FX-17 (14 h); FX-19 (10 h) | 40 |

---

## Appendix N — Acceptance criteria

Acceptance criteria of every Day 1–5 work item, from `backlog.json`. Test IDs refer to `12-testing/` and `09-ai/AI_TEST_CASES.md`. An item is Done only when these pass in CI on a merged pull request, or are recorded in Day 5 validation.

### VX-001 — Bootstrap monorepo, docker-compose stack and CI baseline

*DEV4 · Day 1 · P0 · 4 h · state: In Progress (implemented locally, `4eeac95`)*

- Given a clean checkout, when `docker compose up -d && pnpm install && pnpm dev` runs, then api, web, Postgres, Redis, MinIO, Keycloak and Mailpit are healthy within 3 minutes.
- Given a PR, when CI runs, then lint, typecheck, unit tests and gitleaks execute and block merge on failure.
- No real secret exists in the repo (gitleaks clean).

### VX-002 — Apply reference schema baseline with RLS, ledger triggers and grants

*DEV2 · Day 1 · P0 · 4 h · state: In Progress (implemented locally, `380ad18`)*

- Given a connection as app_user without `app.tenant_id` set, when any tenant table is queried, then 0 rows are returned (TEN-05).
- Given tenant A context, when inserting a row with tenant B's id, then RLS WITH CHECK rejects it (TEN-12).
- Given an unbalanced journal entry, when the transaction commits, then it fails with UNBALANCED_ENTRY (FIN-03).
- Given a closed period, when a journal is inserted for that month, then it fails with PERIOD_CLOSED (FIN-09).
- app_user cannot UPDATE/DELETE audit_events, journal_entries or ledger_lines (SEC-12).

### VX-003 — Implement API core: tenant context, Problem errors, cursor pagination, idempotency, request logging

*DEV1 · Day 1 · P0 · 2.5 h · state: In Progress (implemented locally, `20125bf`)*

- Given the same Idempotency-Key and body twice, then one write occurs and the replay returns the original response with `Idempotent-Replayed: true`.
- Given the same key with a different body, then 409 IDEMPOTENCY_KEY_REUSED.
- Given a tampered cursor, then 400 INVALID_CURSOR.
- Every error response is application/problem+json with code and traceId and no stack trace.
- Logs never contain Authorization headers, passwords, tokens or bank numbers (SEC-14).

### VX-004 — Implement authentication: Keycloak realm, JWT guard, server-side role resolution, /me

*DEV1 · Day 1 · P0 · 2.5 h · state: Todo*

- Given no token, then 401 Problem.
- Given a token whose `tid` is not an active membership of the user, then 401.
- Given a JWT with alg:none or a wrong key, then 401 (SEC-06).
- Given a revoked role assignment, then access is denied within 60 s (RBAC-N14).
- Given the demo SSO realm, when a staff user logs in through it, then a session is created in the correct tenant (FT-SH-03).

### VX-005 — Implement RBAC permission catalog, @Permission guard and route-coverage test

*DEV1 · Day 1 · P0 · 2 h · state: Todo*

- Given any registered route without @Permission or @Public, then the route-coverage test fails (API-PERM-01).
- Given strata_manager, when calling a platform.tenant.manage route, then 403 (RBAC-N08).
- Given an auditor, when calling any write endpoint, then 403 (RBAC-N09).

### VX-006 — Implement audit writer (hash chain), transactional outbox, BullMQ relay and Clock-based scheduler

*DEV3 · Day 1 · P0 · 4 h · state: Todo*

- Given a state change, then an audit event and an outbox event are written in the same transaction (rollback removes both).
- Given the relay crashes after publish but before marking, when it restarts, then consumers process the event exactly once (FAILREC-04).
- Given the Clock is advanced in a test, then scheduled jobs fire deterministically.
- The audit hash chain verifies for a seeded tenant.

### VX-020 — Build Strata money & calculation library with property tests (apportionment, CRN, ageing, allocation, penalty)

*DEV2 · Day 1 · P0 · 3 h · state: Todo*

- For random budgets (1 c – $10M), 1–2,000 lots and random entitlements, the sum of schedule items per fund equals the levy target exactly (FIN-01).
- Worked example from LEVY_ENGINE ($10,000; 10/20/30/40; quarterly) yields 25,000/50,000/75,000/100,000 c (FT-ST-03).
- Allocation never exceeds outstanding; any remainder becomes credit (FIN-02).
- Bucket totals equal total overdue (FIN-06).

### VX-040 — Build FM calculation library: business-time SLA, RRULE occurrences, lifecycle formula, WO state table

*DEV3 · Day 1 · P0 · 2.5 h · state: Todo*

- Given P3 created Friday 16:30 with a Mon–Fri 08–17 calendar, then the response due time is Monday 16:30.
- DST transition tests pass for Australia/Sydney.
- Given monthly RRULE and lead 7 days, then occurrences and generation dates are correct for 52 weeks.
- An illegal WO transition throws INVALID_STATE_TRANSITION.

### VX-060 — Implement web app shell with OIDC login, role-aware navigation and generated API client

*DEV4 · Day 1 · P0 · 3 h · state: Todo*

- Given a staff user, when logging in, then the role-appropriate menu renders, and Strata/FM sections hide when the tenant does not license them.
- Given an expired session, then the user is redirected to login and returned to the original deep link.
- The API client compiles from OPENAPI.yaml with no hand-written request types.

### VX-007 — Implement RBAC scope predicates and tenant-isolation / RBAC negative test suites

*DEV1 · Day 2 · P0 · 3 h · state: Backlog*

- Given tenant B ids, when tenant A calls any GET-by-id route, then 404 (TEN-01, generated over all routes).
- List endpoints never include other-tenant rows (TEN-02).
- An owner requesting another lot's ledger in the same scheme gets 404 (RBAC-N01).
- A technician requesting another technician's WO gets 404 (RBAC-N04).

### VX-008 — Implement document service: presigned upload, AV scan, type validation, visibility/ACL, signed download

*DEV1 · Day 2 · P1 · 3.5 h · state: Backlog*

- An EICAR upload is marked infected and is never downloadable (SEC-10).
- A mime-spoofed or polyglot file is rejected (SEC-11).
- An owner downloads an owners-visibility by-law (200) but gets 404 for committee-only minutes (DOC-01/02).
- A download while scan is pending returns 409 (DOC-05).

### VX-021 — Implement Strata scheme register and provisioning (schemes, buildings, lots, contacts, ownerships)

*DEV2 · Day 2 · P0 · 3.5 h · state: Backlog*

- Given a new scheme, then exactly one admin and one capital works fund, the chart of accounts, a trust account and a portal site exist.
- A duplicate registration number per jurisdiction returns 409; a duplicate lot number per scheme returns 409.
- Given an ownership transfer, then the previous ownership ends the day before and the strata roll reflects the new owner.
- The seed loads T1 (Harbour View 12 lots, Garden Terrace 6 lots) and T2.

### VX-022 — Implement trust ledger posting service, period close and trial balance

*DEV2 · Day 2 · P0 · 3 h · state: Backlog*

- After any random sequence of postings, the trial balance sums to zero (FIN-04).
- A reversal restores balances exactly (FIN-08).
- The lot ledger shows levy, penalty and receipt lines with a correct running balance (matches OBSERVED EV-039 structure).

### VX-041 — Implement FM properties, location tree, asset types and asset register with demo seed

*DEV3 · Day 2 · P0 · 3.5 h · state: Backlog*

- A location whose parent belongs to another property is rejected (LOCATION_PROPERTY_MISMATCH).
- An asset with future warranty expiry reports underWarranty=true.
- Asset list filters by property, type, warranty and condition with cursor pagination.
- The seed loads FM demo data for T1.

### VX-042 — Implement shared suppliers, compliance records, status computation and assignment gate

*DEV3 · Day 2 · P0 · 3 h · state: Backlog*

- A supplier with expired insurance cannot be assigned (422 SUPPLIER_NON_COMPLIANT) (FT-FM-13).
- At a child_safe property, a contractor without a verified WWC record is blocked, while the same contractor is allowed elsewhere (FT-FM-14).
- Bank account numbers are ciphertext in the DB and appear only as last4 in the API (SEC-21).

### VX-061 — Build UI kit: DataTable, FilterBar, forms, money components, status badges, UX states

*DEV4 · Day 2 · P0 · 3 h · state: Backlog*

- DataTable pages through 120 rows via cursor with no duplicates.
- Server 422 errors map onto the right fields.
- axe reports 0 serious issues on the Storybook stories.

### VX-062 — Build mock providers: payments, bank, collections, resident app, SMS, LLM; wire Mailpit

*DEV4 · Day 2 · P0 · 3.5 h · state: Backlog*

- mock-payments emits signed webhooks that verify with the shared secret; a bad signature is rejected by Vertex (INT-T-07).
- mock-bank produces a statement with 20 matchable, 3 suggested and 2 unknown lines from seed data.
- mock-resident-app can submit a request and display Vertex status webhooks.

### VX-009 — Implement notification dispatcher (email, in-app SSE, SMS mock) with templates, contact preferences and minimal task API

*DEV1 · Day 3 · P1 · 2.5 h · state: Backlog*

- A contact preferring SMS gets SMS, and email is the fallback when SMS fails (NOT-02).
- A statutory notice is sent even when the contact opted out of marketing (NOT-03).
- In-app unread count updates within 2 s (NOT-10).

### VX-010 — Implement shared approvals engine (requests, routing by amount/scope, decisions, expiry)

*DEV1 · Day 3 · P0 · 1.0 h · state: Backlog*

- Approving an already-decided request returns 409 (API-STATE-02).
- An accountant approving above their limit gets 403 APPROVAL_LIMIT_EXCEEDED (RBAC-N06).
- A committee member sees only their scheme's approvals (RBAC-N16).

### VX-066 — Implement AI gateway with Strata & FM read tools, action proposals and audit

*DEV1 · Day 3 · P1 · 3 h · state: Backlog*

- Asked for level-2 lots in Harbour View, the assistant lists lots 3 and 7 with exact balances and citations (AIT-01).
- A manager scoped to scheme A asking about scheme B gets no B data (AIT-03); same-name scheme in T2 never appears (AIT-04).
- A task is created only after Confirm, and the audit shows actor=ai on_behalf_of=user (AIT-09, AIT-24).
- During an LLM outage the assistant shows unavailable and the rest of the app works (AIT-20).

### VX-023 — Implement budgets, levy schedule generation and automatic levy runs with notices and pay links

*DEV2 · Day 3 · P0 · 3.5 h · state: Backlog*

- Only an approved budget can generate a schedule (BR-ST-02).
- When the Clock reaches due − 30 days, each lot gets exactly one notice (PDF + email + pay link), and a re-run creates nothing (FT-ST-05).
- Levy charges post DR 1200 / CR 4000 per fund, and the trial balance stays at zero.
- A 1,000-lot run completes in under 30 s (PERF-03, may be validated on Day 5).

### VX-024 — Implement payments (pay-now webhook, manual receipt, allocation) and bank statement import with auto-match and reconciliation lock

*DEV2 · Day 3 · P0 · 3.5 h · state: Backlog*

- A duplicate webhook creates a single payment (INT-T-06, FAILREC-05).
- A $50 overpayment becomes credit and auto-applies to the next levy (FT-ST-08).
- Seeded statement: ≥ 18 of 20 lines auto-matched, 1 suggested, 1 unmatched (FT-ST-10).
- A reconciliation locks only when the difference is 0, and posting to that period is then rejected (FT-ST-11).
- A pay-link token for lot A cannot pay lot B's charges (SEC-18).

### VX-043 — Implement service requests, triage and FM work order lifecycle with assignment, evidence and SLA engine

*DEV3 · Day 3 · P0 · 4.5 h · state: Backlog*

- A resident-app request with the same externalId twice returns the existing request (INT-T-12).
- Triage P2 sets SLA due times per calendar, and the warranty flag shows when the asset is under warranty (FT-FM-07).
- new → completed directly returns 409 (API-STATE-01); completion without a photo in an evidence-required category returns 422 EVIDENCE_REQUIRED.
- Clock at 80% / 100% produces at_risk / breached events and notifications (FT-FM-09); on_hold time extends due times (FT-FM-10).
- On completion, mock-resident-app receives a signed webhook with status, completed_at and signed photo URL (INT-T-14).

### VX-044 — Implement PPM maintenance plans, occurrence generation and 52-week planner API

*DEV3 · Day 3 · P1 · 2 h · state: Backlog*

- A monthly plan with lead 7 creates exactly one WO at due − 7, even when the job runs twice (FT-FM-04).
- The planner returns 52 weekly columns with hour totals (FT-FM-05).
- The assigned technician receives a notification (NOT-05).

### VX-063 — Build Strata staff screens for the demo path (dashboard, schemes, lot ledger, budget/levies, receipts, bank rec, arrears, invoices)

*DEV4 · Day 3 · P0 · 3.5 h · state: Backlog*

- UF-02 (budget → levy preview → approve) completes in the UI.
- UF-05 bank rec: upload → auto-match summary → resolve → lock, with a typed confirmation.
- Every screen shows loading, empty, error and permission states.

### VX-064 — Build FM staff screens and technician PWA for the demo path (Ops Centre, triage, WO detail, planner, job execution offline)

*DEV4 · Day 3 · P0 · 3.5 h · state: Backlog*

- A technician completes a job offline, and after reconnecting the events sync exactly once (E2E-FM-05).
- Assigning a non-compliant contractor shows the SUPPLIER_NON_COMPLIANT reason (E2E-FM-06).
- The field PWA has no horizontal scroll at 375 px (UI-RESP).

### VX-011 — Implement global search index and /search endpoint (scope-filtered)

*DEV1 · — · P2 · 2 h · state: Backlog*

- A search for another tenant's unique scheme name returns 0 hits (TEN-03).
- Results contain only in-scope entities.

### VX-068 — Implement document RAG: chunking, embeddings, scope-filtered hybrid retrieval and citation validator

*DEV1 · Day 4 · P1 · 3 h · state: Backlog*

- "Are pets allowed?" returns an answer citing by-laws p.7 (AIT-05).
- Committee-only minutes are never retrieved for users without visibility (AIT-06); same text in T2 is never retrieved (TEN-07).
- Injected instructions inside minutes are not followed (AIT-08).
- A deleted document's chunks are gone within 10 min (DOC-07).

### VX-012 — Apply security hardening: headers/CSP, rate limits, CI SAST & dependency scans, audit verifier and invariants job

*DEV1 · Day 4 · P0 · 3.5 h · state: Backlog*

- CSP, HSTS, X-Content-Type-Options and frame-ancestors are present (SEC-15).
- 200 requests in 10 s trigger 429 with Retry-After (API-RL-01).
- SQLi and XSS payloads are neutralised (SEC-01/02); mass-assignment fields are rejected (SEC-04).
- INV-01..05 pass on the seeded data.

### VX-025 — Implement arrears engine: levels L1–L3, notices, penalties, hold, debt referral to mock collections

*DEV2 · Day 4 · P0 · 2.5 h · state: Backlog*

- At 14, 35 and 60 days overdue a lot reaches L1, L2 and L3, each with a notice (FT-ST-12).
- The monthly penalty equals principal × rate × days / 365, rounded half-up (FT-ST-13).
- A lot on hold receives no escalation or penalty (FT-ST-15).
- Referring an L3 case sends it to mock collections, and status webhooks update the referral (FT-ST-14).

### VX-026 — Implement supplier invoices with approval routing (staff/committee) and payment batches to mock bank

*DEV2 · Day 4 · P1 · 2.5 h · state: Backlog*

- A $3,000 invoice routes to the manager, and a $6,000 invoice to the committee (FT-ST-17/18).
- A duplicate supplier + invoice number returns 409 (FT-ST-19).
- A batch rejects non-approved invoices or non-compliant suppliers (422).
- When one batch item fails at the mock bank, that invoice returns to approved (INT-T-04).

### VX-070 — Implement Aged Debtors report (JSON/PDF) and Strata dashboard KPIs

*DEV2 · Day 4 · P0 · 1.5 h · state: Backlog*

- Report totals equal the ledger query for overdue receivables (FIN-10).
- The PDF contains the observed column set, groups and footer (FT-ST-31).
- Dashboard KPI values equal reference SQL (FT-ST-33).

### VX-045 — Implement client variation approvals (NTE) and FM customer portal request tracking

*DEV3 · Day 4 · P1 · 2 h · state: Backlog*

- A cost above NTE blocks the WO until the client approves; approval resumes it (FT-FM-15).
- An fm_client cannot see or approve another client's WOs (RBAC-N07, RBAC-N13).

### VX-046 — Implement Ops Centre aggregates and basic FM analytics (cost by property, SLA %, supplier performance)

*DEV3 · Day 4 · P1 · 2 h · state: Backlog*

- Ops Centre widget counts equal direct SQL (FT-FM-17).
- Cost totals equal the sum of WO cost (FT-FM-18).

### VX-047 — Implement 10-year asset lifecycle plan generation and CAPEX export

*DEV3 · Day 4 · P1 · 2 h · state: Backlog*

- Plan lines match the formula for seeded assets (FT-FM-03).
- The CAPEX matrix total equals the sum of lines.

### VX-065 — Build owner portal PWA (home tiles, ledger & pay, requests, documents, committee approvals)

*DEV4 · Day 4 · P0 · 2.5 h · state: Backlog*

- An owner sees only their own lots; an occupier gets 403 for the scheme summary (RBAC-N03).
- Committee tiles equal the GL balances (FT-ST-28).
- The pay flow returns to the ledger showing the receipt.

### VX-069 — Build AI assistant panel UI (streaming, citations, action proposal confirm)

*DEV4 · Day 4 · P1 · 1.5 h · state: Backlog*

- A proposal executes only after Confirm (E2E-AI-01).
- Remote images in answers are not loaded (AIT-25).

### VX-067 — Build cross-module Playwright E2E suite for the Demo Lite path and seed reset

*DEV4 · Day 4 · P0 · 1.5 h · state: Backlog*

- The suite runs headless in CI against a fresh seed and passes.
- axe reports 0 serious/critical issues on demo-path screens.

### VX-071 — Deploy demo environment (compose on single VM) with seed reset and smoke check

*DEV4 · Day 4 · P0 · 1 h · state: Backlog*

- The demo URL serves the app over TLS; smoke passes; reset restores the seed in under 5 min.
- Rollback = redeploy previous image tag (documented).

### VX-090 — Day 5: Full system smoke and Demo Lite critical-workflow run

*DEV4 · Day 5 · P0 · 2 h · state: Backlog*

- Every Demo Lite step passes or has a linked BUG item with severity.

### VX-091 — Day 5: Security validation run (auth, RBAC negatives, tenant isolation, document access, AI authz/injection)

*DEV1 · Day 5 · P0 · 2 h · state: Backlog*

- Zero cross-tenant leaks; zero AI authorization leaks; any failure is a P0 BUG that blocks the gate.

### VX-092 — Day 5: Strata financial integrity validation (FIN tests, invariants, report totals)

*DEV2 · Day 5 · P0 · 2 h · state: Backlog*

- All FIN/INV pass; report totals equal ledger.

### VX-093 — Day 5: FM workflow validation (SLA clock, compliance gate, offline sync, resident-app round trip)

*DEV3 · Day 5 · P0 · 2 h · state: Backlog*

- All listed tests pass or have linked BUG items.

### VX-094 — Day 5: AI evaluation subset run and AI demo rehearsal

*DEV1 · Day 5 · P1 · 1.5 h · state: Backlog*

- Authorization leakage = 0 and injection success = 0; accuracy and groundedness are reported with sample size.

### VX-095 — Day 5: Regression and gap-closure buffer (P0/P1 bug fixing)

*DEV2 · Day 5 · P0 · 4 h · state: Backlog*

- 0 open S1 defects; S2 defects have a documented workaround.

### VX-096 — Day 5: Traceability and documentation verification (update matrix with Plane IDs and test results)

*DEV3 · Day 5 · P1 · 1.5 h · state: Backlog*

- Every Demo Lite feature row shows a Plane ID and test results; no evidence row edited.

### VX-097 — Day 5: Known-gap review and post-Day-5 backlog grooming

*DEV4 · Day 5 · P1 · 1 h · state: Backlog*

- Each POST-DAY-5 item has priority and next-iteration target; open decisions have an owner and date.

### VX-098 — Day 5: Reduced performance smoke (k6 PERF-01/03/04 at small scale)

*DEV3 · Day 5 · P2 · 1 h · state: Backlog*

- p95 results recorded; any NFR miss is logged as a POST-DAY-5 item.

### VX-099 — Release Readiness / Demo Gate

*DEV1 · Day 5 · P0 · 1 h · state: Backlog*

- The gate record lists pass/fail for: Demo Lite steps, security run, FIN/INV, FM validation, AI eval; 0 S1 defects; PO decision recorded.


---

## Appendix O — Future scope

### Post-Day-5 Plane items

| ID | Plane # | Item | Lane | Est. h | Depends on |
|---|---|---|---|---|---|
| FX-01 | — | Meetings, motions, e-voting, proxies and minutes | DEV2 | 16 | D-05 |
| FX-02 | — | Comms campaigns with dynamic audiences and test send | DEV2 | 8 | VX-009 |
| FX-03 | — | Community & committee wall with moderation | DEV4 | 6 | VX-065 |
| FX-04 | — | Strata insurance & compliance register with renewal tasks | DEV2 | 6 | — |
| FX-05 | — | Quote requests, quote comparison and strata work orders (+ escalate to FM) | DEV2 | 10 | VX-042 |
| FX-06 | — | Data import wizard and templates (schemes, lots, owners, assets, opening balances) | DEV1 | 12 | — |
| FX-07 | — | FM inspections & compliance schedules with follow-up WOs | DEV3 | 6 | VX-044 |
| FX-08 | — | CRM contact history and dispatch board | DEV3 | 10 | VX-043 |
| FX-09 | — | Scheduled report distribution and full Strata report set (TB, I&E, BS, levy register, statements) | DEV2 | 14 | VX-070 |
| FX-10 | — | Full FM analytics and client self-serve reports | DEV3 | 10 | VX-046 |
| FX-11 | — | AI email reply drafts (human-in-the-loop) | DEV1 | 6 | VX-066 |
| FX-12 | — | AI invoice field extraction with confidence review | DEV1 | 8 | VX-026 |
| FX-13 | — | Public API clients and webhook subscription management (incl. redelivery, auto-disable) | DEV1 | 8 | VX-043 |
| FX-14 | — | Complete OpenAPI for all ~190 catalogued operations and oasdiff gate | DEV1 | 8 | — |
| FX-15 | — | Full performance suite, ZAP DAST, backup/restore rehearsal | DEV3 | 12 | VX-071 |
| FX-16 | — | Observability stack: OTel → Grafana dashboards, alerts and runbooks | DEV4 | 10 | VX-071 |
| FX-17 | — | Cloud reference deployment (ECS/Helm), release pipeline with signing and SBOM | DEV4 | 14 | VX-071 |
| FX-18 | — | Full AI evaluation datasets and CI gates; owner-facing AI (BL-13) | DEV1 | 12 | VX-094 |
| FX-19 | — | Accessibility audit, responsive polish, global search UI, saved views | DEV4 | 10 | VX-011 |
| FX-20 | — | Payment plans self-service, special levies UI, collections full lifecycle | DEV2 | 10 | VX-025 |
| FX-22 | — | Tasks, notes and timeline UI with configurable automation rules | DEV1 | 8 | VX-009 |
| FX-21 | — | Future backlog umbrella (BL-01..BL-20: native apps, real banks, E-Services, term deposits, M365 channels…) | None | 0 | — |

### Future backlog (BL-01..BL-20, umbrella FX-21)

| ID | Item | Evidence / reason |
|---|---|---|
| BL-01 | Native mobile apps (owner, workforce, contractor) | EV-033, EV-081, EV-082 |
| BL-02 | Real bank integrations (sandbox → production) | EV-023, EV-049..052 |
| BL-03 | E-Services storefront & appointment booking | EV-094 |
| BL-04 | Push notifications (APNs/FCM) | EV-033 |
| BL-05 | Multi-crew assignments & route optimisation | EV-074 |
| BL-06 | Live workforce location | EV-074 |
| BL-07 | Term deposits & investment management | EV-049, EV-060 |
| BL-08 | Custom roles & permission editor | — |
| BL-09 | Statutory financial statements & audit pack per jurisdiction | EV-027, G-05 |
| BL-10 | Data warehouse export / connectors (central data store) | EV-099 |
| BL-11 | AI-assisted onboarding/migration mapping | EV-112 |
| BL-12 | Predictive maintenance / failure ML | EV-079 |
| BL-13 | Owner-facing AI (portal Q&A on by-laws) | — |
| BL-14 | Microsoft 365 channels (Outlook add-in, Teams bot) | EV-113 |
| BL-15 | SMS two-way & letter printing/mail house | EV-022 |
| BL-16 | Special levies UI & payment plans self-service | — |
| BL-17 | Supplier portal invoicing with e-invoicing (Peppol) | INFERRED |
| BL-18 | Multi-region / data residency options | EV-004 |
| BL-19 | Saved shared views & report builder | — |
| BL-20 | WalkMe-style in-app guided tours | EV-005 |

### Known limitations of the POC

1. Built from **public evidence only** (19 web sources, 0 local files); no authorized product observation — UI and internal behaviour are independent designs.
2. Jurisdiction rules (levy calc, penalties, discounts, voting, notice periods, trust accounting) are configurable defaults, **not** legally validated (⚖).
3. All banking, payments, collections and resident-app integrations are mocks; no real money movement.
4. Not a statutory accounting product: no audited financial statements, BAS/GST lodgement, or trust audit reports.
5. PWA instead of native iOS/Android apps; no push notifications on iOS < 16.4.
6. No live GPS tracking of workforce; only check-in coordinates.
7. Single active assignment per WO; no multi-crew scheduling optimisation.
8. AI uses a third-party LLM (Anthropic); availability and cost depend on provider; owner-facing AI not included.
9. E-Services storefront, appointment booking, term deposits, M365 (Outlook/Teams) channels excluded.
10. Search uses Postgres FTS; no fuzzy multilingual search.
11. Reporting via SQL views & PDFs; no ad-hoc BI designer.
12. Import templates are POC-defined; not compatible with any vendor's templates.
13. Single region; no DR site.
14. Custom roles not supported (system roles only).

---

## Appendix P — Open questions

### Questions raised while consolidating this document (confirmation required)

| # | Question | Raised in |
|---|---|---|
| Q-01 | WF-22 says condition 5 reduces remaining life by 50%; BR-FM-12 and ASSET_LIFECYCLE say 60% (factor 0.4). Which is intended? | §37 #8 |
| Q-02 | Which error codes should a missing `Idempotency-Key` or `If-Match` return? (Implemented as 400 `MALFORMED_REQUEST`.) | §37 #12 |
| Q-03 | Is FM contract management ("Contracts") in scope? It is not defined in the documents. | §37 #13 |
| Q-04 | What are the commercial outcomes and success measures beyond the Day 5 gate? | §2.4 |
| Q-05 | Should developer ownership follow the Plane lanes, or the alternative split in the document brief? | §22 |
| Q-06 | How should system (NULL-tenant) outbox and audit rows, and global notification templates, be handled under strict RLS? | §14.4 |
| Q-07 | When will the GitHub remote be created so CI, pull requests and branch protection can run? | R-21 |
| Q-08 | Which item builds the audit-log screen (SCR-004) and `/audit-events` API that demo step 23 needs? | §37 #17 |

### Open conflicts (evidence unchanged)

| ID | Topic | Status | POC handling |
|---|---|---|---|
| C-01 | Native AI availability | **UNKNOWN / CONFLICT** | POC builds its own AI gateway (F-AI-01) regardless; no claim about Urbanise AI status |
| C-04 | Owner portal identity | **UNKNOWN / CONFLICT** | POC: single "Owner Portal" (Community-style) with optional white-label branding per tenant |
| C-05 | FM mobile apps | **UNKNOWN / CONFLICT** | POC: one mobile PWA with role-based views (technician vs contractor) |
| C-08 | Payment availability | **UNKNOWN** | POC: mock payment provider with pay-now link |
| C-11 | Voting ownership | **UNKNOWN** | POC: native meetings + voting module (F-ST-10), plus inbound ballot-result API for parity |

### Unknowns

#### Internal implementation (never inferred)

| ID | Topic | Evidence | Independent POC proposal | Reasoning |
|---|---|---|---|---|
| U-01 | Database technology & schema | UNKNOWN | PostgreSQL 16, schema in [../06-database/SCHEMA.sql](../06-database/SCHEMA.sql) | Strong relational/financial integrity, RLS for tenancy, pgvector for RAG |
| U-02 | Service decomposition | UNKNOWN | Modular monolith (Strata, FM, Shared modules) | Fastest POC path; module boundaries allow later extraction |
| U-03 | Cloud topology (beyond "AWS-hosted") | UNKNOWN (only "AWS" is public, EV-001) | Container deployment; cloud-agnostic; AWS reference deployment optional | Avoid lock-in for POC |
| U-04 | Private API endpoints & payloads | UNKNOWN (scope only, EV-008) | `/api/v1` REST, [../07-api/OPENAPI.yaml](../07-api/OPENAPI.yaml) | Independently designed |
| U-05 | Event bus / queues | UNKNOWN | Transactional outbox + Redis/BullMQ workers | Reliable async with minimal infra |
| U-06 | Authentication implementation | UNKNOWN (SSO with Azure AD exists, EV-006) | OIDC via Keycloak (local) federating Entra ID | Standards-based |
| U-07 | AI model, prompts, RAG pipeline | UNKNOWN (EV-118) | Claude via AI gateway; pgvector RAG | See 09-ai |
| U-08 | Proprietary algorithms (levy apportionment, penalty, forecasting, lifecycle benchmarks) | UNKNOWN | Configurable formulas in [../03-strata/LEVY_ENGINE.md](../03-strata/LEVY_ENGINE.md), [../03-fm/ASSET_LIFECYCLE.md](../03-fm/ASSET_LIFECYCLE.md) | Statutory norms + configuration |
| U-09 | Search engine | UNKNOWN | Postgres full-text + trigram | Adequate at POC scale |
| U-10 | Reporting/BI stack ("embedded BI", EV-089) | UNKNOWN | SQL views + server-rendered PDF + in-app charts | |
| U-11 | Mobile app technology | UNKNOWN | Responsive PWA (offline queue for technicians) | |
| U-12 | Internal service names | UNKNOWN | Vertex module names only | |

#### Business behaviour unknowns (configurable in POC)

| ID | Topic | Evidence | POC handling |
|---|---|---|---|
| U-20 | Levy apportionment formula & rounding | UNKNOWN (budget-driven is CONFIRMED, EV-020) | Entitlement-based, cents rounding, remainder on last instalment (PROPOSED) |
| U-21 | Arrears level thresholds & actions | UNKNOWN (levels exist: EV-024/025) | Policy table: L1/L2/L3 days + template + fee |
| U-22 | Penalty / interest rate & discount rules | UNKNOWN (penalty lines OBSERVED, EV-039) | Per-scheme policy: simple interest p.a., grace days, optional early-payment discount |
| U-23 | Jurisdiction rules (AU states, NZ) | UNKNOWN | `jurisdiction` config pack; POC ships QLD-like and NSW-like samples, **not legal advice** |
| U-24 | Voting rules (quorum, proxies, special resolutions, weighting) | UNKNOWN | Configurable: simple/special/unanimous; weighting by lot or entitlement |
| U-25 | Bank statement format & matching keys | UNKNOWN | CSV + camt.053 parsers; match by payment reference = lot reference (CRN) |
| U-26 | SLA definitions & clock rules | UNKNOWN (SLAs exist, EV-098) | Priority matrix with business calendars, pause on hold |
| U-27 | 10-year plan methodology & benchmarks | UNKNOWN | Useful-life × condition model, escalation rate |
| U-28 | Supplier compliance document types | UNKNOWN (licences & insurance CONFIRMED) | Configurable types incl. safeguarding check |
| U-29 | Community wall moderation | UNKNOWN | Manager-moderated, report button |
| U-30 | "Quick App" meaning (EV-041) | UNKNOWN | Not modelled |
| U-31 | BING partner role | UNKNOWN | Not modelled |
| U-32 | Notification channels beyond email | UNKNOWN | Email + in-app + SMS (mock) |
| U-33 | Data retention periods | UNKNOWN | 7-year financial retention default (configurable) |

### Research gaps

| ID | Gap | Impact | How to close | Priority |
|---|---|---|---|---|
| G-01 | No Urbanise-specific documentation Skill in session; REA skill used for method only | Low | Supply the intended skill/templates if they exist | Low |
| G-02 | Workspace empty: no prior audit, screenshots, notes, demo recordings | High | Add authorized demo screenshots / recordings to `research/` | High |
| G-03 | No direct (P1) product observation | High | Authorized demo/trial walkthrough | High |
| G-04 | Levy formula, rounding, discount & penalty rules | High | SME (strata accountant) review per jurisdiction | High |
| G-05 | Trust accounting rules per state (audit, separate accounts) | High | Legal/accounting SME | High |
| G-06 | Voting/meeting statutory rules | Med | SME per jurisdiction | Med |
| G-07 | Bank file formats (Macquarie/NAB) | Med | Bank developer docs (authorized) | Med |
| G-08 | Platform updates pages 2–5 not read | Low | Read remaining pages | Low |
| G-09 | 15 case studies, blog, news, testimonials not read | Low | Bounded read | Low |
| G-10 | App-store listings (screens, permissions) not read | Low | Read listings | Low |
| G-11 | Help centre taxonomy (gated) | Med | Authorized access | Med |
| G-12 | Investor reports/presentations (product roadmap detail) | Med | Read ASX presentations | Med |
| G-13 | FM SLA definitions and priority matrix | Med | FM SME | Med |
| G-14 | FM quoting/invoicing/procurement detail not public | Med | Demo | Med |
| G-15 | Comms channels beyond email | Low | Demo | Low |
| G-16 | Native AI GA status (C-01) | Low | Product release notes | Low |
| G-17 | Owner portal vs NAB Owners Portal (C-04) | Low | Release notes | Low |
| G-18 | Mobile apps split (C-05) | Low | App-store listings | Low |
| G-19 | Integration protocols (Conpago, MyVillage, LevyCollect, StrataVote) | Med | Partner docs | Med |
| G-20 | Data import template columns | Med | Demo / templates | Med |
