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
