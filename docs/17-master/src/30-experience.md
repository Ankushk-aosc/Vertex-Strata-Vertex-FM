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
