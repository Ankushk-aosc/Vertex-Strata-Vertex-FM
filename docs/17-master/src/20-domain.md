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
