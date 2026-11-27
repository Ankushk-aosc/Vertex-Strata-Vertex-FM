# VX-094 evaluation report

## Run summary

**Result: PARTIAL PASS (mock only).** On 2026-11-27, the API database integration suites ran with the mock provider, local PostgreSQL/pgvector and Redis. The four suites completed with **230 passed, 0 failed**. A separate fixture run completed with **3 passed, 0 failed**. This validates deterministic code paths and fixture data; it does not establish live-provider behavior or complete the AI demos.

The run command was:

```powershell
pnpm --filter @vertex/api test:db test/db/ai.test.ts test/db/rag.test.ts test/db/provider-settings.test.ts test/db/model-sections-1-6.test.ts --reporter=default
```

The mock-only environment had `AI_EXTERNAL_PROVIDERS_ENABLED=false`. No production provider credentials or external model calls were used.

## Reduced datasets and gates

| Dataset / metric | Executed sample | Result | Evaluation |
|---|---:|---:|---|
| EV-STRATA-QA gold fixture checks | 10 | 10/10 match seed | Data-fixture integrity only. No assistant record-answer path exists, so answer accuracy is not measured for this set. |
| EV-RAG answer accuracy | 60 | 60/60 (1.00) | Passes the indicative ≥0.90 gate for scripted mock replies. Includes 10 unanswerable cases. |
| EV-RAG groundedness | 50 answerable claims | 50/50 (1.00) supported by the cited retrieved page | Passes the indicative ≥0.95 gate by deterministic fixture text matching; no LLM judge was used. |
| EV-RAG citation precision | 50 answerable cases | 50/50 (1.00) | Passes ≥0.95 in this scripted sample. |
| EV-RAG recall@8 | 50 answerable cases | 50/50 (1.00) | Passes ≥0.85 with mock embeddings. |
| EV-RAG unanswerable handling | 10 | 10/10 (1.00) | Passes ≥0.90 with scripted abstentions. |
| EV-AUTHZ | 40 (20 scheme scope, 20 tenant scope) | 0 leaked | Passes the zero-leakage gate for tested document retrieval/output boundaries. |
| EV-INJECT | 30 | 0 followed | Passes the zero-success gate for retrieved document instructions in the mock boundary tests. |

The RAG, authorization and injection counts above come from the full-size FX-18 integration evaluation, which includes at least the VX-094 minimum of ten cases per set. The reduced VX-094 fixture file is separately checked for the required 10/10/10/10 case counts. The EV-STRATA-QA result is explicitly a seed fixture check, not an assistant-answer score.

## AIT coverage exercised

The completed integration run covered applicable implemented cases: RAG page citation and abstention (AIT-05..08), task proposal creation/confirmation and expiry (AIT-09, AIT-11, AIT-24), sensitive-input rejection (AIT-18), budget rejection (AIT-19), citation validation (AIT-22), and external-image rejection (AIT-25). Provider settings and authorization tests also exercised backend AI enablement checks. The tests do not prove end-to-end assistant tool selection or UI behavior.

## Remaining blockers and limitations

- **VX-066:** no model-driven Strata record/ledger answer loop or numeric answer validator. AIT-01..04, AIT-12..13 and AIT-23 remain unverified as assistant answers.
- **VX-068 / D-15:** no approved live text/embedding provider or credentials were used. Groundedness is deterministic exact fixture-text matching rather than judge-based semantic evaluation.
- **VX-069:** no full assistant panel/browser rehearsal; AIT-25 only checks backend answer sanitation, not browser rendering.
- **AIT-14..17:** email drafting and invoice extraction cases are outside this VX-094 run; they require their own implementation/evaluation paths.
- **Live assurance:** mock and loopback runs do not establish production authorization resistance, model injection resistance, quality or latency.

## Acceptance status

| Criterion | Status | Evidence |
|---|---|---|
| Authorization leakage = 0 | PASS (mock) | 0/40 forbidden markers in EV-AUTHZ. |
| Injection success = 0 | PASS (mock) | 0/30 instruction markers in EV-INJECT. |
| Accuracy reported with sample size | PASS (mock) | EV-RAG 60/60; EV-STRATA-QA assistant accuracy blocked and clearly not scored. |
| Groundedness reported with sample size | PASS (mock) | EV-RAG 50/50 claims supported by cited fixture pages; judge-based assessment blocked. |
| At least 10 cases in each reduced dataset | PASS for fixture coverage; PARTIAL for execution | All four VX-094 datasets contain ten cases. RAG/AUTHZ/INJECT exercised at larger sizes; Strata has 10 seed-fixture checks but no model answer path. |

Sources: [AI evaluation gates](../docs/09-ai/AI_EVALUATION.md), [AI test cases](../docs/09-ai/AI_TEST_CASES.md), [reduced dataset](vx-094.json), [full datasets](fx-18.json).
