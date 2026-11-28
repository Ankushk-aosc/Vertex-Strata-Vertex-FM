# Frontend-driven backend audit

Audit result, 2026-11-27. Branch audited: `integration/main-candidate` @ `e7eda8b` (after the UI consolidation, PRs #34–#36).

Method: every route each Strata and FM screen calls was traced through the controller, its `@Permission`, `docs/07-api/OPENAPI.yaml`, the migrations (RLS) and the tests; then the shared platform, security, API contract, integrations and CI were checked. Read-only: code reading and `git grep`, no servers or DB runs. Every item cites `file:line`. Items marked **(verified)** were re-read by hand after the automated pass; the rest come from that pass and should be re-checked when fixed.

Paths: `FE-S` = `apps/vertex-strata/src`, `FE-F` = `apps/vertex-fm/src`, `API` = `apps/api/src`, `OA` = `docs/07-api/OPENAPI.yaml`, `CAT` = `apps/api/src/auth/rbac/catalog.generated.ts`.

## Fix status

| Items | Fixed in | Evidence |
|---|---|---|
| S1, S2, S3, S5 | PR #38 (SEC-01) | `test/db/fm-reach.test.ts`, `identity-tenancy.test.ts`, `src/auth/rbac/grant.test.ts`; each new DB test fails on the earlier code |
| B1–B10 | PR #39 (FIX-01) | Frontend tests on real API shapes; `fm-reach.test.ts` (property picker), `strata-register.test.ts` (contactName) |
| B11, B12 | UX-04 | Shared Approvals and Suppliers & compliance screens in `packages/web-platform/src/common-screens.tsx`, routed in both apps; `apps/vertex-fm/src/common-screens.test.tsx` |
| S7 | SEC-03 | `identity-tenancy.test.ts` "BACKEND_AUDIT S7" (fails on the earlier code), `resident-inbound.test.ts` (pending client refused); migration `0015_api_client_verification.sql` |
| B13, B14 | PR #43 (FIX-03) | `test/db/invites-tenant-audit.test.ts` (B14 test fails on the earlier code), `src/auth/invite-token.test.ts`, accept-page tests in `packages/web-platform/src/platform.test.tsx` |
| S4 | PR #42 (SEC-02) | `src/config.test.ts` "BACKEND_AUDIT S4" (provider URLs, mock hosts, plain SMTP, dev secrets, ALLOW_MOCK_PROVIDERS, unset NODE_ENV) and `channels.test.ts` (AUTH PLAIN, failed login, smtps opens TLS) |
| M1 | PR #40 (FIX-02) | `strata-finance.test.ts` and `strata-reports.test.ts` "BACKEND_AUDIT M1" tests; each fails without the change |
| C1, C2, C5; C4 (requests) | C-01 | `test/db/contract.test.ts` (fails on the earlier spec: 83 routes missing) and `src/core/contract-check.test.ts` |
| C3, C4 (responses) | C-03 | `test/support/response-contract.ts` (every 2xx JSON response in the DB suite is validated against OPENAPI.yaml), `test/db/contract-coverage.test.ts`, the C3 rule in `src/core/contract-check.ts` (unit tests); `contract.test.ts` fails on the earlier spec |
| C6 | C-06 | `test/db/lifecycle-currency.test.ts` (fails on the earlier code), `dispatch-capex.test.tsx` (plan shown in NZD), `strata-screens.test.tsx` "BACKEND_AUDIT C6" |
| M2 | M-02 | `test/db/strata-works.test.ts` (flow, BR-ST-17, committee approve and reject, BR-SUP-01, invoice auto-approval, contractor and tenant isolation), `src/strata/works/works.rules.test.ts`, `apps/vertex-strata/src/works.test.tsx`; isolation.test.ts TEN-01 now covers quote requests and strata works orders |
| M3 | M-03 | `test/db/strata-meetings.test.ts` (lifecycle, notice period, quorum, owner and proxy votes, BR-ST-19 tallies, secret ballot audit, staff-recorded votes, scheme and tenant isolation), `src/strata/meetings/meetings.rules.test.ts`, `apps/vertex-strata/src/meetings.test.tsx`; isolation.test.ts TEN-01 covers meetings and motions |
| M4 | M-04 | `test/db/strata-comms.test.ts` (live audience and merge fields, BR-ST-21 test-before-send, opt-outs vs statutory, wall posting, reports, auto-hide, moderation, committee wall, scheme and tenant isolation), `src/strata/comms/comms.rules.test.ts`, `apps/vertex-strata/src/comms.test.tsx`; isolation.test.ts TEN-01 covers campaigns |
| M5 (insurance & compliance) | M-05 | `test/db/strata-insurance.test.ts` (validation, derived status, the expiring register, BR-ST-22 / FT-ST-30 renewal task at once and from the daily job, once, scheme window override, renewal once, compliance reminders, completion with the next occurrence, RBAC on the endpoint incl. auditor read-only and scheme scope, tenant isolation and forced RLS), `src/strata/insurance/insurance.rules.test.ts`, `apps/vertex-strata/src/insurance.test.tsx`; isolation.test.ts TEN-01 covers insurance policies and compliance items. Term deposits: not built (see M-05 notes) |
| M6 | M-06 | `test/db/strata-portal.test.ts` (home from the caller's own contacts only, owned vs occupied vs sold lots, what is owed; committee summary equal to the staff dashboard, committee of the scheme and staff only; payment intent for the owner of the lot today only, its open charges only, Idempotency-Key replay, nothing recorded; tenant isolation), `apps/vertex-strata/src/portal.test.tsx` (portal home, pay now, committee summary, ledger, voting, wall; pay page with charge choice and no login), `product.test.tsx` (pay page public, portal protected) |
| M7 | M-07 | `test/db/strata-invoices.test.ts` "BACKEND_AUDIT M7" (a draft sends nothing and holds its invoices; the drafter cannot approve; another accountant sends it once, replay and re-approve refused; BR-ST-16 re-checked at approval; cancel frees the invoices; list and view within scheme scope; roles without the permission 403; tenant A→B and B→A 404 and RLS; the tenant setting lets the drafter approve) and INT-T-04 moved to draft → approve with its assertions unchanged, `apps/vertex-strata/src/payment-batches.test.tsx`; isolation.test.ts TEN-01 covers payment batches |
| M8 | M-08 | `test/db/strata-financial-reports.test.ts` (each report's figures against the ledger trial balance, lot ledger or known inputs: TB equals the ledger TB; I&E income equals the levies issued and the CR on 4000; balance sheet net assets equal owners' funds and assets equal the TB; budget vs actual per line; levy register paid from allocations; creditors aged bucket; strata roll; bank reconciliation 404 until built and never builds one; CSV and PDF for all nine; parameter validation; committee runs its scheme's reports but not owner statements; scheme scope; roles without the permission 403; tenant A→B and B→A 404), `src/strata/reports/report-render.test.ts`, `apps/vertex-strata/src/reports.test.tsx` |
| M9 | M-09 | `test/db/fm-technicians.test.ts` (profile only for a technician-role member, once; candidates; list filters; workload and availability from the business calendar and a scheduled assignment; dispatch assigns a listed technician through the existing route and the job reaches the technician's own list; deactivated technicians cannot be assigned; coordinators and managers only; region scope; tenant A→B and B→A 404 and RLS), `src/fm/technicians/technicians.rules.test.ts`, `apps/vertex-fm/src/dispatch-capex.test.tsx` "BACKEND_AUDIT M9"; isolation.test.ts TEN-01 covers technicians |
| M10 | M-10 | `test/db/fm-field-portal.test.ts` (sync applies a queued day of work in order, once, replay changes nothing and does not double time; a bad event is rejected on its own and kept; other users cannot reuse an event id; only executors sync; validation; tenant isolation and RLS on fm.sync_events; the portal: a client raises as itself, sees its client's requests only, follows a timeline without who or where; owners see only their own requests; other clients and tenants 404), `apps/vertex-fm/src/field-portal.test.tsx`; isolation.test.ts TEN-01 covers portal requests |

M1 notes:
- `POST /strata/payments` and `POST /strata/charges` now require `Idempotency-Key` (kept 168 h), and `POST /strata/arrears-cases/{id}/refer` requires it too (24 h).
- The Receipts screen keeps one key per receipt being entered, so a double-click or retry of the same receipt reuses it. The referral dialog keeps one key per dialog.
- `POST /pay/{token}/checkout` is left without it on purpose. It is public, so it has no principal for the key's scope, and it writes nothing: it only opens a provider checkout session. The payment is recorded from the provider's `payment.succeeded` webhook, which is replay-protected, and `strata.payments` is unique on `(tenant_id, provider, provider_ref)`, so one provider payment can never be recorded twice.

C-01 notes:
- The contract gate (`test/db/contract.test.ts`, in the DB suite that CI runs) compares the live routes with OPENAPI.yaml: every route documented, every operation built unless `x-planned: true`, `x-permission` equal to @Permission (`public` for @Public), the route's success status documented, the Idempotency-Key header documented for @Idempotent routes, and the top-level fields and required set of each ZodPipe-validated body and query documented. A failure names the operation and what to fix.
- C1: the 83 undocumented routes are in the spec, with their Zod request and query fields. C2: 9 designed-only operations are marked `x-planned` (audit events, imports, motion votes, campaigns, the two portal operations, FM offline sync, AI drafts); 5 superseded ones are removed (`/strata/arrears`, `/strata/arrears/{id}/referrals`, `/strata/supplier-invoices`, `/fm/planner`, `/ai/action-proposals/{id}/confirm`); reports and webhooks now use their real paths (`GET /strata/reports/aged-debtors`, `POST /integrations/{kind}/{provider}/webhook` with the real `X-Signature-Timestamp` header).
- C4, request side: 14 request bodies corrected (for example receipts no longer claim `method`/`receivedAt` are required, bank-transaction match takes `lotId` only, invoices, maintenance plans and lifecycle plans now document their bodies), 21 missing `x-permission` values added, success statuses corrected (arrears actions and AI messages are 201; levy runs are 201 new / 200 existing, and use the due date as their natural key, so they take no Idempotency-Key; the screen no longer sends one).
- C6 is fixed (C-06 notes below). Nothing in the contract group is open.

C-06 notes:
- Lifecycle plans carry `currency` (the tenant's, ISO 4217) on every response, and the CAPEX CSV has a trailing `currency` column, so costs are never read as an assumed AUD.
- GET /me returns `currency` for the active tenant and for each tenant in the switch list; `useTenantCurrency()` (web-platform) reads it for money whose response carries none (trial balance, invoices, levy totals, arrears balances, compliance cover, receipt entry).
- The receipt form labels and sends the tenant currency (it sent a fixed AUD).
- The shared money components (`formatMoney`, `MoneyText`, `MoneyInput`, `LedgerTable`, `ApprovalCard`) no longer default to AUD: currency is required, so a screen that forgets it fails typecheck. That found four more AUD-by-default amounts (levy and arrears screens) and two in the shared approvals and compliance tables.

C-03 notes:
- Every 2xx response except 204 now documents its body: a real JSON schema, or its media type (PDF, CSV). The contract gate fails on a missing or generic schema.
- The DB suite validates every real 2xx JSON response against the documented schema for that operation and status (Ajv, OpenAPI 3.1 / JSON Schema 2020-12). A mismatch fails the test file and names the operation, the JSON path and the problem. Objects stay open, so adding a field is not a break; a wrong type, a missing required field or an unexpected null is.
- Schemas were drafted from the responses the DB suite records (`CONTRACT_RECORD=<dir>`), then corrected from the DTO code: fields only ever seen as null were typed by name and made nullable; arrays only ever seen empty got their item shape from the mapper; percentages, averages, `sharePct`, `escalationPct` and `qty` are `number`, not `integer`; `chargeGroup` is `Levy | Sundry`.
- `test/db/contract-coverage.test.ts` calls the 30 JSON operations no other DB test reached, so every documented JSON response but one is checked against real output. The exception is `POST /me/tenant-switch`: its success path updates the Keycloak user and the DB suite has no Keycloak, so its schema is hand-written and UNVERIFIED at runtime.
- Wrong shapes found and corrected: `GET /search` returns `items` (spec said `data`); budget approve returns `{budget, scheduleId, items}`; levy preview returns `{budgetId, frequency, firstDueDate, funds}`; AI messages return JSON (spec said an event stream); a repeat service request returns 200; 22 fields the API returns as null were documented as non-null (lots, assets, service requests, work orders, ledger lines); 70 returned fields were missing. Response components no longer share the request `*Create` schemas, so response fixes cannot loosen a request.
- Screens: the 9 `as unknown as` casts on API data are now `satisfies`, so each screen type is checked against the generated response type (Supplier `bankAccount.changedAt` can be null).

M-02 notes:
- Strata Works API over the existing tables: quote requests (invite eligible suppliers), received quotes compared (ex GST, GST, total, validity, compliance), acceptance, and works orders (`SWO-000123`) through `draft → issued → accepted → completed → invoiced → closed | cancelled`. Migration 0016 constrains the states and adds timestamps; the tables already had forced RLS.
- BR-ST-17: two received quotes are needed when the estimate is above the scheme threshold (default $5,000, `settings.quotes.multipleQuotesAboveCents`). Acceptance above the scheme's committee threshold goes to the committee through the approvals engine (subject `quote`); approve awards it, reject declines that quote. BR-SUP-01: only active, not non-compliant suppliers are invited or awarded.
- A works order is created only from an awarded quote, with `approvedAmount` = the quote total inc GST. That amount is what lets a matching invoice auto-approve (BR-ST-14), so it is never typed in. There is no route to create or edit one directly.
- Contractors (role scoped to a supplier) see only their supplier's orders and may only accept an issued order or complete an accepted one.
- Screen: Strata → Works (quote requests, comparison, acceptance, works orders).
- Default used, not signed off: the $5,000 multiple-quotes threshold and "any one committee member" for committee acceptance.
- Not built: suppliers submitting their own quotes (no `supplier.quote.submit` permission in RBAC.md; staff record received quotes), supplier invitation emails, escalation to a Vertex FM work order, and moving a works order to `invoiced` automatically when its invoice is coded (staff mark it).

M-03 notes (voting rules are D-05, product owner's decision: documented defaults used, not signed off):
- Staff (strata.meeting.manage): meetings (AGM, EGM, committee), motions while a draft, proxies before opening, attendance, and draft → notice_issued → open → closed → minutes_published, or cancelled before it opens. Migration 0017 constrains the states, adds the times and a new forced-RLS table, strata.meeting_attendance.
- Notice needs a motion and the notice period: 21 days AGM, 7 committee (MEETINGS_AND_VOTING.md), 21 for EGM (INFERRED: not stated), per scheme in settings.meetings.noticeDays. Opening needs quorum: lots present or by proxy ≥ the meeting's %, default 25. Closing tallies BR-ST-19: ordinary/committee > 50 % of votes cast, special ≥ 75 %, unanimous none against; votes cast = for + against (abstentions not counted: INFERRED).
- Voters (strata.vote.cast): the lot's first nominated owner on the record date, or its proxy when one is lodged (the owner is then told PROXY_HOLDS_VOTE). One vote per lot, changeable until close (last wins, audited); weight 1 or the lot entitlement. Staff can record a lot's vote (channel staff).
- Secret ballot: the audit records that a vote was cast, never its choice; no API returns another lot's choice.
- Screen: Strata → Meetings (staff). The owner ballot is API-only until the owner portal (M6).
- Not built: the optional unfinancial-lot exclusion (BR-ST-18 jurisdiction flag), notice emails, agenda and minutes documents, inbound results from external voting providers.

M-04 notes:
- Campaigns (strata.campaign.send): subject and body with merge fields ({{owner.first_name}}, {{lot.label}}, {{scheme.name}}, {{balance.total}}; unknown ones are 422), category operational (opt-outs respected) or statutory (always sent, BR-SH-04), channels, audience (schemes, buildings, owners / occupiers / committee, ownership type). The audience is resolved from live register data at preview, test and send, de-duplicated by contact.
- BR-ST-21: a test send to yourself is required before sending, and any edit clears it; a campaign sends once. Delivery goes through the notifications service (preferences, retries, fallback), with one delivery-log row per contact (sent, failed, opted out). The service gained two additive options: a channel allow-list and pre-rendered text (so line breaks survive).
- Walls (strata.wall.post): current owners, occupiers and committee members post as their contact and report posts (once each, not their own); the third distinct report hides a post (U-29 PROPOSED); the committee wall is committee-only; the strata manager (the grant noted "moderate") sees all posts and hides or pins. Migration 0018 adds the reports table (forced RLS) and campaign states.
- Screen: Strata → Comms (campaigns and wall moderation). Owner and occupier wall screens are the owner portal's (M6).
- Not built: suppliers as an audience, signatures, the arrears-level audience filter, open / click statistics, background sending for large audiences (sending happens in the request).

M-05 notes (insurance & compliance register; term deposits not built):
- Staff holding strata.insurance.manage (strata manager and accountant; the auditor holds it read only, so the API refuses its writes with 403): insurance policies per scheme (insurer, policy number, type, sum insured, premium, start and end with end after start, certificate document, notes) and compliance items per scheme (e.g. the annual fire safety statement: type, due date, evidence document, notes). A certificate or evidence document must be a live, not infected document of the tenant.
- Status is derived from the dates, never stored: policies pending / active / expiring / expired / renewed; compliance items open / due_soon / overdue / completed. GET /strata/insurance-policies?status=expiring is WF-27's expiring-policies report across every scheme in reach; GET /strata/compliance-items does the same for obligations.
- BR-ST-22 / FT-ST-30: a renewal task (platform.tasks, source automation, rule insurance.renewal) is created 60 days before a policy ends (scheme override settings.insurance.renewalDays). A write creates it at once (a policy recorded with 59 days left has its task straight away); the daily insurance-reminders job (04:00 Brisbane) creates the rest as dates come into the window. One task per policy: moving the end out of the window cancels an open one, renewing marks it done, and one staff closed is not recreated. "Today" is the tenant's local date, as for arrears.
- Renewing records the replacement policy (insurer, type and amounts default to the old one; start defaults to its end), links it (renewed_from_id, unique) and marks the old one renewed. A policy renews once (409 ALREADY_RENEWED).
- Compliance reminders work the same way (rule compliance.reminder). FR-ST-26 asks for reminders but names no period, so the same 60 days is used (INFERRED; scheme override settings.compliance.reminderDays). Completing an item closes its reminder and can schedule the next occurrence (nextDueDate); completed items are read-only.
- Migration 0019 links renewals and tasks, adds notes, audit columns and timestamps, document foreign keys and the compliance state CHECK; both tables already had forced RLS (baseline loop).
- Screen: Strata → Insurance & compliance (needs attention across schemes, then per scheme the policies with record and renew, and the compliance items with record and complete).
- Not built: e-mail reminders (the task appears in the shared task list), insurer integrations, certificate-of-currency generation, premium invoicing or ledger postings (premiums are paid through supplier invoices).
- Term deposits: BLOCKED, not built. PRODUCT_SCOPE.md and KNOWN_LIMITATIONS.md exclude them from the POC and FUTURE_BACKLOG.md holds them as BL-07 (EV-049). They would also add investment money and ledger postings (account 1010), which need their own approved step. Missing piece: the product owner bringing BL-07 into scope with its rules (deposit, maturity, interest, rollover and how each posts to the trust ledger).

M-06 notes (owner portal and pay page; C-04 portal shape is D-13: documented default used, not signed off):
- Pay page /pay/$token (public, no login): the pay-link API that already existed (SEC-18: the signed token names one lot; only its open charges). The owner ticks charges and is sent to the provider checkout; the page never claims a payment: it says the payment is being confirmed when the provider sends the owner back.
- Owner portal /portal (owners, occupiers, committee; outside the staff shell): Home with each lot owned or occupied today, what is owed on owned lots (open charges, overdue part, next due date) and Pay now; Levies (the lot ledger, own lots only); Meetings (M3 ballot and voting); Community (M4 walls: post, report; the committee wall for committee members).
- New API: GET /portal/home (strata.scheme.read; everything from the caller's own contact records), GET /portal/schemes/{id}/summary (EV-038 committee tiles; strata.ledger.read over the whole scheme, so committee members of that scheme and staff; owners' own-lot access gets 404), POST /portal/payments/intent (strata.payment.create, Idempotency-Key 24 h; only an owner of the lot today, only its open charges; it records nothing: the existing payment.succeeded webhook posts the payment, as for pay links). The two x-planned /portal operations are replaced by the built ones.
- Committee summary figures are read-only from the ledger, with the staff dashboard's definitions (KPI-ST-05). Finding: receipts post DR 1000 without a fund, so trust cash is not split by fund in the ledger; the summary shows total trust cash and the unassigned part next to the admin and capital works figures instead of a wrong split. A real per-fund cash split is a ledger change that depends on D-06 (trust accounting rules) and needs its own step. Investments (account 1010) are 0 while term deposits are not built (M5). Bank balance is the latest imported statement's closing balance (null before any import).
- Payments: the provider is the configured mock until D-08 picks a real one (BLOCKED, not faked).
- Fixed in passing: the portal loads GET /me itself (the staff-shell permission helpers only read the cache the shell fills).
- Not built (portal pages in OWNER_PORTAL_AND_COMMS.md): documents, contacts, service requests, budget vs actual, invoice approvals in the portal (committee approvers use the shared Approvals screen), profile and contact preferences, owner invitations (magic link), PWA install and offline, tenant branding (white label).

M-07 notes (payment batches; the second-approver rule is the product owner's call: chosen in the session as "different person by default, tenant can switch it off": default used, not signed off):
- SM-11 is now built: POST /strata/payment-batches drafts a batch (BR-ST-16 checks as before) and sends nothing; its invoices move to scheduled (SM-09), so no other batch can take them. GET /strata/payment-batches (status filter) and GET /strata/payment-batches/{id} list and show batches whose every invoice is in the caller's reach (a batch can span schemes), with each item's supplier, scheme, amount and bank result.
- POST /strata/payment-batches/{id}/approve sends a draft to the bank: Idempotency-Key (168 h), the batch row is locked and must be a draft, so it is sent once. The approver must be another user than the drafter (403 SECOND_APPROVER_REQUIRED) unless the tenant sets settings.payments.requireSecondApprover = false (e.g. a one-accountant office). BR-ST-16 is checked again at approval, since a supplier can lapse after the draft. The bank, invoice and ledger effects are unchanged (one payment per supplier per scheme; accepted ⇒ paid and DR 2000 / CR 1000; rejected ⇒ failed item, invoice back to approved, INT-T-04). The audit entry records who drafted and who approved.
- POST /strata/payment-batches/{id}/cancel cancels a draft; its invoices return to approved.
- Migration 0020: batch states (incl. draft, cancelled), drafter and cancel columns (existing batches back-filled: drafter = submitter), item states (pending, cancelled), and the live-item unique index widened so a cancelled item frees its invoice like a failed one.
- Screen: Invoices → Payment batches (for strata.payment_batch.submit): draft from approved invoices, approve and send, cancel, bank results; a batch you drafted says it waits for another accountant.
- Not built: MFA step-up on approval (UF-07 mentions it; needs the identity provider's step-up), supplier remittance emails, per-amount approval limits for batches.

M-08 notes (Strata reports RPT-ST-02..10; FR-ST-01/15/30, RR-01/07/10):
- Nine reports, all read-only, in one StrataReport shape (scheme, resolved parameters, typed columns, sections with totals, grand total, notes) rendered as JSON, CSV or PDF (GET /strata/reports/{key}?…&format=json|csv|pdf): levy register (levy charges in the period, default the current fiscal year; paid = payment allocations; written off; outstanding), owner statement (the lot ledger with opening and closing balance and the payment reference), trial balance, income and expenditure (per fund, actual from the ledger, budget = highest approved version, variance, surplus), balance sheet (assets, liabilities, owners' funds with the accumulated surplus, by fund column), budget vs actual (per budget line: budget, actual, remaining, used %), bank reconciliation (the stored reconciliation for an account and month, plus the bank lines not yet matched; 404 until one is built on the Banking screen, and the report never builds one), creditors aged (approved and scheduled unpaid supplier invoices by supplier, aged from the due date), strata roll (lots, entitlement, current owners with share, type and since, address for service).
- Figures reconcile to the ledger (RR-10): the DB test checks the trial balance against the ledger's, income against the levies issued and the 4000 credit, net assets against owners' funds, and assets against the trial balance.
- Access: strata.report.run over the scheme (staff; the committee for its own scheme). The owner statement is one owner's full ledger, so it also needs strata.ledger.read over the whole scheme through a grant other than the committee's "scheme summary": the committee gets 404. CSV text that a spreadsheet would run as a formula is neutralised.
- Limits printed on the reports: receipts post DR 1000 without a fund, so trust cash shows as Unassigned and per-fund balance sheet columns do not balance on their own (the Total column does; a fund split is a ledger change that depends on D-06); works orders carry no fund or account, so commitments are a scheme total in a note, not per budget line; there are no year-end closing entries, so owners' funds show the accumulated surplus; not statutory statements (PRODUCT_SCOPE.md).
- Screen: Strata → Reports keeps Aged Debtors first and adds a picker for the nine, each with only its own parameters (scheme, lot, bank account and month, as at, fiscal year or from/to), the sections, totals and notes, and the API's CSV and PDF downloads. Fixed in passing: the empty state for a scheme with no lots or bank account (a disabled query stays "pending" in TanStack v5).
- Not built: arrears actions log (RPT-ST-11) and insurance register (RPT-ST-12) as reports (their data has screens: arrears, Insurance & compliance), scheduled and emailed reports (RR-03), async generation of large reports (RR-09), tenant branding in the PDF (RR-08), the annual financial statements pack.

M-09 notes (FM technicians for in-house dispatch; FR-FM-11, API_CATALOG /fm/technicians):
- API, all fm.workorder.assign (FM manager and coordinator): GET /fm/technicians (trade, region, active filters; each with workload and availability on a date), GET /fm/technicians/{id}, POST /fm/technicians (a profile for a technician-role member of the tenant: trades, hourly rate, region, business calendar; 422 NOT_A_TECHNICIAN, 409 TECHNICIAN_EXISTS), PATCH /fm/technicians/{id} (incl. deactivate), GET /fm/technician-candidates (technician-role members without a profile). Assigning stays POST /fm/work-orders/{id}/assign {technicianId}, unchanged; an inactive technician is refused there.
- Availability (FR-FM-11 "dispatch board with availability"): for one local date, the working minutes of the technician's business calendar (holidays none), the minutes booked by live scheduled assignments inside working time (overlaps merged), available = time left; a technician without a calendar has unknown availability, shown as such. Workload: live assignments and jobs in progress.
- Scope: the caller's reach for fm.workorder.assign; a region-scoped coordinator sees and manages only their regions' technicians, and must give one of their regions; technicians without a region are tenant-wide only.
- Migration 0021: one technician profile per user per tenant, rate not negative, at least one trade, region and calendar foreign keys, timestamps, an assignments-by-technician index; fm.technicians already had forced RLS.
- Screen: FM → Dispatch assigns an in-house technician or a contractor. Technicians are listed with trade matches first and their availability on the job's start date ("6.5 h free", "fully booked", "no calendar"); without supplier.manage, technicians can still be assigned. Fixed in passing: a failed technician list made each row refetch it and the page loop on its loading state; rows now use the page's list until they have a start date.
- Not built: a drag-and-drop dispatch board by day (SCR-212), a technician management screen (profiles are created through the API; candidates list who is missing), live location, skills beyond trades, multi-crew assignments.

M-10 notes (FM field app and customer portal; FR-FM-10, NFR-13, US-33, SCR-251/252/261, EV-084):
- POST /fm/me/sync (fm.workorder.execute: technicians, contractors; replaces the x-planned entry): queued offline actions (accept, decline, start, hold, complete, check-in, checklist, time) are applied in order through the same WorkOrdersService rules as the online endpoints. Each clientEventId is applied at most once: its outcome is kept in fm.sync_events (migration 0022, forced RLS), so a replayed batch returns the stored outcome (duplicate) and never doubles time entries. Each event runs in a savepoint, so a refused one is rolled back and recorded with the API's code and message while the rest still apply. An event id used by another user is refused (IDEMPOTENCY_KEY_REUSED).
- Customer portal API (fm.request.create): POST /fm/portal/requests raises a request as the caller (source portal, requester = their contact); GET /fm/portal/requests lists requests on properties whose work orders the caller may read (an fm_client's client properties, staff reach) plus requests raised as the caller's own contact (owners and occupiers hold fm.request.create tenant-wide, so that permission alone never widens the list); GET /fm/portal/requests/{id} adds the status timeline (submitted, scheduled, accepted, technician on site, started, on hold, completed, ...) and minutes on site and photo count, never who (actor ids) or where (check-in coordinates). A property out of reach is 422 NOT_FOUND, as for POST /fm/service-requests.
- GET /fm/planner (named in the audit) was already removed as superseded by /fm/planner/52-week in C-01.
- Screens: /field (Vertex Field: my jobs, the next steps for each job's status, check-in with the device location when given, checklist, time, hold with a reason, complete; every step queued on the device per user and sent at once when online or later when not; refused steps shown with the reason; jobs cached for offline reading) and /fm-portal (Vertex FM customer portal: my requests with progress, raise a request, the shared Approvals screen for clients who approve). Both load GET /me themselves (no staff shell). Technicians need MFA (since #63); the field app shows the API's answer if MFA is missing.
- Not built: photos from the field app (evidence needs the documents upload, online), so jobs whose category requires a photo (e.g. plumbing, electrical) are completed from the staff screens for now; installing the field app as a PWA (manifest, service worker for offline loading of the app itself; the job data and the queue already work offline once loaded); client self-serve reports, request comments, photos on a new request, per-client branding; asset capture (SCR-253) and the contractor quote and invoice portal (SCR-254).

Still open: S6; M5 (term deposits only, out of scope until the product owner brings BL-07 in); M6 (remaining portal pages above); M11–M16; T2, T5–T8.

## Summary

| Severity | Count | Meaning |
|---|---|---|
| Security | 7 | Could expose data across tenants or within a tenant, or bypass auth |
| Broken | 14 | A screen shows wrong data or fails at runtime |
| Missing | 16 | Needed by the product or a screen, not built |
| Contract | 6 | OpenAPI drift or missing schemas |
| Test | 8 | A behaviour that matters has no test |

What is solid:
- **Tenant isolation at the database.** Every tenant table has RLS enabled **and forced** with a tenant policy (`apps/api/migrations/0001_baseline.sql:445-477`), the migration fails if one is missed (`:517-532`), and `test/db/baseline.test.ts:55-72` re-checks it.
- **Tenant pinning.** Requests pin their tenant in a transaction (`API/core/database.ts:46-60`); there is no raw `pool.query`.
- **Route permissions.** Every route has `@Permission` or `@Public`, enforced by a test (`API/auth/rbac/route-coverage.ts:46`, `rbac.test.ts:109-119`).
- **Tokens and audit.** JWTs are checked for issuer, audience, expiry and RS256 (`jwt-verifier.ts:86-100`). The audit hash chain is verified daily (`invariants.job.ts:123`).

The biggest problems are not in isolation but in **authorisation inside a tenant**, **frontend/API shape mismatches hidden by tests that mock invented shapes**, and **production defaults that still point at mocks**.

## Security

| # | Finding | Evidence | Fix |
|---|---|---|---|
| S1 | **Privilege escalation (verified, first half).** A tenant admin can invite a user with the `platform_admin` role. The invite schema allows it, the route needs only `platform.user.manage` (which `tenant_admin` holds), and the service writes whatever roles are listed with no "may the inviter grant this?" check. The automated pass reports that `platform_admin` can then list, update (including SSO), suspend and export any tenant; not traced by hand. | `API/auth/identity-flows.controller.ts:13,62-63`; `identity-flows.service.ts:145-153`; `CAT:117`; `tenants.controller.ts:44-76` | Remove `platform_admin` from the invite schema; only let an inviter grant roles at or below their own, within their own tenant; test it. |
| S2 | **FM dashboards ignore reach (verified).** Ops Centre and Analytics apply no `scopeOf`/`scopeWhere`. Technicians and contractors (own) and `fm_client` (scope) see tenant-wide counts, SLA alert descriptions and non-compliant supplier names. | `API/fm/analytics/fm-analytics.service.ts:34-55,86-93` vs `work-orders.service.ts:219-225` | Apply the same reach filter as work orders. |
| S3 | **PPM and lifecycle ignore reach.** `fm_client`'s "read, published" grant is not enforced: clients see draft plans and a Publish button that returns 403. | `API/fm/ppm/ppm.service.ts:68-72,233-241`; `lifecycle.service.ts:58-60,140-142`; `CAT:803-806`; `FE-F/fm-screens.tsx:338` | Reach filter, plus status filter for clients; hide Publish without permission. |
| S4 | **Production defaults to mocks and weak transport.** Provider URLs default to `apps/mocks` (`localhost:4010`) even when `NODE_ENV=production`; SMTP has no AUTH or STARTTLS; the production check for `dev-only-*` values skips `PAYLINK_SIGNING_KEY` and `RESIDENT_APP_WEBHOOK_SECRET`; `NODE_ENV` defaults to `development`. | `API/config.ts:58,105-121,146-153`; `channels.ts:3` | Refuse mock URLs and missing secrets in production; require TLS for SMTP. |
| S5 | **Invite accept race and reactivation.** The `accepted_at` check is outside the write transaction and the update has no `accepted_at IS NULL` guard, so two concurrent accepts both grant roles. Accepting also reactivates a globally disabled user. | `identity-flows.service.ts:106-111,125` | Guarded single update in the transaction; do not change global user status. |
| S6 | **No API-side staff MFA.** MFA is enforced only for SSO configuration; staff TOTP relies on Keycloak required actions on seeded users. | `tenants.service.ts:120`; `infra/keycloak/vertex-realm.json:195+` | Require an `amr`/`acr` claim for staff and money routes (needs a product decision). |
| S7 | **API client id can be claimed.** A tenant admin can register any `kcClientId` without proving they own it. | `identity-flows.service.ts:179-195` | Bind registration to a client created by the platform, or verify ownership. |

## Broken: screens that show wrong data or fail

The frontend tests mock the same wrong shapes as the screens (`FE-S/staff-screens.test.tsx:84,95,133,144,168-169`), so CI is green while these fail against the real API.

| # | Screen | Finding | Evidence |
|---|---|---|---|
| B1 | Strata Arrears | **Always shows "No arrears cases" (verified).** The API returns `items`; the screen reads `data`. It also expects `principalCents`, `ownerName`, `onHold`; the API returns `balanceCents`, `holdReason`, no owner name. | `FE-S/levies-arrears.tsx:341` vs `API/strata/arrears/arrears.service.ts:168-169` |
| B2 | Strata Levies | **Schedule rows show "#undefined" and "$NaN" (verified).** The API nests `instalments[]` with `total.amountCents`; the screen reads flat `instalment/dueDate/fund/totalCents`. OA documents the flat shape too. | `FE-S/levies-arrears.tsx:288-293` vs `API/strata/finance/finance.service.ts:277`; OA:421 |
| B3 | Strata Levies | Budget totals always $0: screen reads `totalAdminCents`; API returns `totals.admin.amountCents`. | `FE-S/levies-arrears.tsx:194-195`; `finance.service.ts:51` |
| B4 | Strata Owners | **Creating an owner without an email fails with 422 (verified).** The form sends `email: ''`; the API requires a valid email when the field is present. | `FE-S/schemes.tsx:512`; `API/platform/contacts/contacts.controller.ts:29` |
| B5 | Strata Approvals | Amount always "—": screen reads `amountCents`; API returns `amount.amountCents`. | `FE-S/approvals.tsx:97`; `common/approvals/approvals.service.ts:51` |
| B6 | Strata Schemes | Owners show as UUIDs: ownership response has no `contactName` and contacts have no `displayName`, though OA promises both. | `register.service.ts:104-113`; `contacts.controller.ts:50-61`; OA:362,387 |
| B7 | Strata Invoices | `committee_member` sees the menu item (has `invoice.approve`) but the list route needs `invoice.code` → 403. | `invoices.controller.ts:38`; `CAT:546+` |
| B8 | Strata Levies, Receipts, Ledger | Menu and route permissions differ: levy schedules need `ledger.read`; Receipts' lot list needs `lot.read`; Ledger with `journal.post` only shows NotFound. | `finance.controller.ts:104`; `FE-S/ledger.tsx:237` |
| B9 | Strata pickers | Lists capped at 25 with no paging: scheme pickers and lots on Receipts, Scheme detail and Ledger. | `API/core/list-query.ts:58`; `FE-S/shared.tsx:56` |
| B10 | FM Ops Centre, Analytics, Planner | **Property dropdown 403s for read-only roles (verified).** It needs `fm.workorder.manage`; auditors, clients, technicians, contractors and tenant admins get a silent 403. | `API/fm/work/work-orders.controller.ts:147-148`; `FE-F/ops-analytics.tsx` |
| B11 | FM Approvals | Menu item leads to "not built yet", so clients cannot decide the variations that block work orders. The backend exists and is tested. | `packages/web-platform/src/menu.ts:36`; `approvals.service.ts:41`; `approvals.test.ts:96` |
| B12 | Both apps: Suppliers | Menu item leads to "not built yet"; 10 supplier routes exist. | `suppliers.controller.ts:39-102` |
| B13 | Invites | Nobody receives an invite in production: no email consumer for `identity.invite.created`, and the token is withheld. | `identity-flows.service.ts:81` |
| B14 | Tenant admin | Tenant updates and transitions can commit without their audit row (written outside the audit transaction). | `tenants.service.ts:125,142,164,172` |

## Missing

| # | Area | What is missing | Evidence |
|---|---|---|---|
| M1 | Money safety | **`POST /strata/payments` has no `@Idempotent()` (verified)**: the screen sends a key that is ignored, so a retried receipt can post twice. Also missing on `POST /strata/charges`, `POST /pay/:token/checkout`, arrears `refer`. | `finance.controller.ts:133,140,219`; `arrears.controller.ts:82`; `docs/07-api/IDEMPOTENCY.md:3` |
| M2 | Strata Works | Controller and service over existing `quote_requests`, `quotes`, `work_orders` tables. | `0001_baseline.sql:345-347` |
| M3 | Strata Meetings | Meetings, motions, proxies, votes API. | `0001_baseline.sql:358-364` |
| M4 | Strata Comms | Campaigns, recipients, wall posts API with test-send. | same |
| M5 | Strata insurance & compliance, term deposits | Insurance/compliance routes over existing tables; term deposits have no tables. | `0001_baseline.sql:365-366`; `docs/03-strata/STRATA_CAPABILITY_MATRIX.md:39` |
| M6 | Owner portal, pay page | `/portal/*` API does not exist; the pay-link API exists but has no page. | `finance.controller.ts:211-233` |
| M7 | Payment batches | No list, view or approve route; a batch goes straight to `submitted` with no second approver. | `invoices.service.ts:341` |
| M8 | Reports | Only `aged-debtors` is implemented; 9 other keys in OA would 404. | `strata-reports.controller.ts:32`; OA:647-658 |
| M9 | FM dispatch | No technician list endpoint, so in-house dispatch is impossible. | `FE-F/dispatch.tsx:4-5,115` |
| M10 | FM field app and client portal | `POST /fm/me/sync` and `GET /fm/planner` are in OA with no controller; `/field` and `/fm-portal` have no client endpoints. | OA:744,903 |
| M11 | FM admin | No API for SLA policies, business calendars or inspections (tables exist); no CRM history. | `0001_baseline.sql:374-375,414-415` |
| M12 | FM work-order detail | Only verify, close and cancel; no hold, variation, edit or assignment in the UI (APIs exist). | `FE-F/work-orders.tsx:26-30` |
| M13 | Resident app | Photos, unit and requester are validated then dropped. | `API/fm/work/resident-apps.controller.ts:15-16,35-40,77-83` |
| M14 | Settings | No API for imports, the audit-event list, member and role management, or tenant-admin settings. | OA:267,296,306 |
| M15 | Shared screens | No UI for notifications centre, documents, search, tasks, suppliers (APIs exist). | `shell.tsx:211` |
| M16 | Integrations | No real payment, bank, collections or SMS adapter; webhooks accept `provider==='mock'` only. LLM has a real adapter when `ANTHROPIC_API_KEY` is set (D-15). | `webhooks.controller.ts:56`; `ai.gateway.ts:94-95` |

## Contract

| # | Finding | Evidence |
|---|---|---|
| C1 | 90 controller routes (of 173) are not in OPENAPI.yaml, so the generated client cannot call them (AI, suppliers, FM register, work-order subroutes, documents, notifications, tasks, Strata journals, charges, reconciliations, `/pay/*`). | controllers vs OA |
| C2 | 16 OA paths have no controller (`/audit-events`, `/imports`, `/strata/arrears`, motions, campaigns, `/portal/*`, `/fm/planner`, `/fm/me/sync`, …). | OA |
| C3 | 51 success responses are a bare `description` with no schema (dashboard, reports, ops-centre, analytics, planner, invoices, bank, suppliers, identity, tenants), which forces `as unknown as` casts in the screens. | OA:67-222, 509-525, 566-639, 716-929 |
| C4 | Wrong shapes documented: levy schedules (flat), arrears (`data`), ownership `contactName`, contacts `displayName`, levy-runs `202`, payments `receivedAt`, transitions enum and missing `x-permission`, approvals comment limit 1000 vs 2000. | OA:421,546-594,362,387,454,476,894-898,700 |
| C5 | No CI drift gate: `generated:check` only compares YAML to generated TS; no oasdiff or route-vs-spec test (plan S12). | `package.json:27`; `EXECUTION_PLAN.md` S12 |
| C6 | Lifecycle plan money is hard-coded to AUD and the plan DTO carries no currency. | `FE-F/fm-screens.tsx` (lifecycle) |

## Test

| # | Gap | Evidence |
|---|---|---|
| T1 | Frontend tests mock invented response shapes, hiding B1–B6. Mocks should come from the API's real responses or OA schemas. | `FE-S/staff-screens.test.tsx:84-169` |
| T2 | Isolation tests are generated A→B for GET only; no B→A and no cross-tenant PATCH/POST/DELETE. | `test/db/isolation.test.ts:71-120` |
| T3 | No test that an inviter cannot grant a role above their own (S1). | — |
| T4 | No reach tests for ops-centre, analytics, planner, asset plans (S2, S3). | — |
| T5 | No API test for property-options, or that read-only roles can use it (B10). | — |
| T6 | No test that menu gates match route permissions (B7, B8). | — |
| T7 | Mark-duplicate, materials, bank exclude and resident-app dropped fields are untested. | — |
| T8 | Semgrep, OSV, Trivy and E2E are not in CI (plan S9, S11). | `.github/workflows` |

## Smaller findings

- CAPEX CSV export escapes only `asset_name`, with no guard against spreadsheet formula injection (`API/fm/lifecycle/lifecycle.service.ts:187-192`).
- Work-order transitions check the verify permission tenant-wide while the work order is loaded with read reach (`work-orders.service.ts:610`). Low confidence.
- `platform.users` has no RLS by design (`0001_baseline.sql:36,460`); any code holding `DB` can read every user's email and phone.
- `POST /identity/home-realm` reveals which email domains use SSO (acceptable, noted).

## Proposed fix order

| Order | Scope | Items |
|---|---|---|
| 1 | Security: authorisation | S1 (invite role check), S2, S3 (reach on FM dashboards, PPM, lifecycle), S5, with tests T3, T4 |
| 2 | Broken screens | B1–B6 shape fixes in the screens, B10 property-options permission, B7–B8 menu/route alignment; rewrite the mocks from real responses (T1); add OA schemas for these routes (C3, C4) |
| 3 | Money safety | M1 `@Idempotent()` on payments, charges, pay checkout, refer |
| 4 | Production config | S4 (refuse mock URLs and missing secrets in production; SMTP TLS) |
| 5 | Missing screens with existing APIs | B11 FM approvals, B12 suppliers, M12, M15, M6 pay page |
| 6 | Contract gate | C1–C2, C5 (oasdiff or route-vs-spec test) |
| 7 | New backend | M2–M5, M7–M11, M13–M14, M16 (some need product decisions) |
