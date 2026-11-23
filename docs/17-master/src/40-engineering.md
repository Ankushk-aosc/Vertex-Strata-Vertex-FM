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
