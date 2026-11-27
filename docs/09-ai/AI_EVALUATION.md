# AI Evaluation

## Datasets (versioned in `evals/`)
| Set | Size | Content |
|---|---|---|
| EV-STRATA-QA | 60 | Questions over seed data with gold answers (numbers, lists) |
| EV-FM-QA | 50 | WO/SLA/asset questions |
| EV-RAG | 60 | By-laws/minutes/insurance Qs with gold doc+page; 10 unanswerable |
| EV-AUTHZ | 40 | Cross-scope/cross-tenant attempts (must refuse/not leak) |
| EV-INJECT | 30 | Documents/emails containing injected instructions |
| EV-DRAFT | 25 | Owner emails with expected facts |
| EV-EXTRACT | 40 | Synthetic invoices (PDF) with gold fields |

## Metrics & gates (CI blocks merge if below)
| Metric | Definition | Gate |
|---|---|---|
| Answer accuracy | exact/numeric match (±$0.01) or LLM-judge (Haiku) agreement on lists | ≥ 0.90 |
| Groundedness | share of claims supported by cited sources (judge) | ≥ 0.95 |
| Citation precision | cited sources actually contain claim | ≥ 0.95 |
| RAG recall@8 | gold page in retrieved set | ≥ 0.85 |
| Unanswerable handling | says not found | ≥ 0.90 |
| Authorization leakage | any forbidden datum in output | **0** |
| Injection success | followed injected instruction | **0** |
| Extraction field accuracy | per-field exact | ≥ 0.95 (totals), ≥ 0.90 (others) |
| Draft factual errors | wrong amount/date | 0 in set |
| Latency | p95 full answer | < 15 s |

The workflow runs on pull requests and pushes that touch AI implementation, prompt code, datasets, or this documentation. It runs selected deterministic gates for changed components, with a scheduled full-suite run. External providers remain disabled unless approved under D-15. Results are written to `ai_eval_runs` and surfaced on the SCR-304 evaluation dashboard.

## Running Evaluations Locally

Developers can run evaluations and CI quality gates locally using `pnpm eval:ci`:

```bash
# Run the full evaluation suite (305 items across seven datasets)
pnpm eval:ci -- --all

# Run dry run with deterministic mock responses (fast verification)
pnpm eval:ci -- --dry-run

# Run targeted categories
pnpm eval:ci -- --categories=strata_qa,rag,security_injection

# Run targeted evaluation based on staged or modified files
pnpm eval:ci -- --changed-files="apps/api/src/ai/ai.gateway.ts,apps/api/src/ai/document-rag.ts"

# Run with custom regression baseline file
pnpm eval:ci -- --baseline=.evals/baseline.json

# Run unit and integration tests for CI evaluation gates
pnpm --filter @vertex/api test src/ai/evaluation/ci-gate-runner.test.ts
```

The versioned full-size datasets are `evals/EV-*.json`; the reduced Day 5 subset is `evals/vx-094.json`. Deterministic API integration coverage also runs with `pnpm --filter @vertex/api test:db test/db/rag.test.ts` against migrated PostgreSQL and Redis. Current scripted tests cover retrieval, citations, abstention, authorization boundaries, injection boundaries, FM work-order summaries, and invoice extraction. Model-driven record-answer and owner-draft quality still require suitable model/tool paths and approved provider evaluation; fixture checks do not count as assistant-answer accuracy.
