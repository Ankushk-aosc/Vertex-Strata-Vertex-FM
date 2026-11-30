# Idempotency

Required (`Idempotency-Key` header, 8–128 chars) on: sundry charges, payments/refunds, payment intents, journals/reversals, payment batches & submit, votes, debt referrals, technician sync, inbound integration creates.

Behaviour:
1. Key scoped by (tenant, actor, key). Stored in `platform.idempotency_keys` with request hash (method+path+canonical body).
2. First request: row inserted (status in-progress) inside the transaction; response persisted on commit.
3. Replay with same hash → original status & body, header `Idempotent-Replayed: true`.
4. Same key, different hash → 409 `IDEMPOTENCY_KEY_REUSED`.
5. Concurrent duplicate while in progress → 409 `REQUEST_IN_PROGRESS` with `Retry-After: 1`.
6. TTL 24 h (payments 7 days).

**Levy runs** (`POST /strata/schemes/{id}/levy-runs`) take no `Idempotency-Key`. A run is unique per scheme and due date
(`UNIQUE (scheme_id, period_due_date)` on `strata.levy_runs`), so any repeat, from any user, client or the daily job,
returns the existing run unchanged with **200** and raises no charge or notice (OPENAPI; `test/db/strata-finance.test.ts`).
This is stronger than a per-actor key, which would let a second user or a new key start a second run. QA-D15: chosen by
the repository owner on 2026-11-30 ("Fix the docs").

Natural idempotency in addition: unique constraints (provider_ref, bank_ref, levy_schedule_item_id, (motion, lot), clientEventId, external_refs).
Inbound webhooks are idempotent on provider event id. Consumers of outbox events are idempotent on event id (`processed_events` table per consumer).
