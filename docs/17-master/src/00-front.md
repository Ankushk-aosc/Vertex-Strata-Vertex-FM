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
