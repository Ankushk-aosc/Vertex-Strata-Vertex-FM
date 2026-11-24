# Data Classification, Retention & Integrity

## Classification
| Class | Examples | Handling |
|---|---|---|
| Restricted | Bank account numbers, supplier bank details, MFA secrets, API secrets | App-level encryption (AES-256-GCM, KMS data key); masked in UI (last 4); never logged; never sent to AI |
| Confidential-PII | Contact names, emails, phones, addresses, ledger balances per lot, votes | RBAC + audit on staff reads of individual ledgers; AI only via tools scoped to user |
| Confidential-Business | Budgets, invoices, WOs, assets | RBAC |
| Internal | Templates, configuration | Staff only |

## Retention (U-33 defaults)

Retention is evaluated by data class and jurisdiction. A tenant may shorten a configurable period only where the resulting value remains at or above an applicable statutory minimum. Tenants may extend any period unless a privacy or contractual requirement sets a maximum. A legal hold suspends deletion regardless of the configured period.

| Data | Default retention | Configuration rule |
|---|---|---|
| Ledger, journals, payments, invoices, bank statements | 7 years after FY end | Jurisdiction rules may require a longer period; tenants may extend only |
| Meeting minutes, motions, vote tallies | Life of scheme + 7 years; individual secret-ballot values 1 year after meeting | Jurisdiction rules may require a longer period |
| Business audit events | 7 years | Tenants may extend only |
| Security audit events and security logs | 12 months | Security incidents and legal holds may extend retention |
| Ordinary work orders and evidence | 7 years after closure | May be changed separately when contract and jurisdiction rules are approved |
| Building work orders and evidence | 7 years after closure | Jurisdiction rules may require a longer period |
| Safety/statutory work orders and evidence | 7 years after closure | Jurisdiction rules may require a longer period; tenants may extend only |
| AI conversations/messages | 90 days | Configurable 0–365 days; 90 days is the default, not a minimum; tool-call audit follows business-audit retention |
| Transient notifications | 90 days | Applies only to delivery/read-status messages with no statutory or business-record purpose |
| Statutory notifications | Applicable legal period | Determined by jurisdiction and notice type; never handled by transient cleanup |
| Other business notifications | 2 years | Tenant configurable where permitted |
| Current strata roll | Life of scheme | Retained as the current authoritative view |
| Historical strata-roll changes | Life of scheme + 7 years | Jurisdiction rules may require a longer period |
| Application debug logs | 30 days | Debug logging is disabled in production by default |
| Deleted tenant | Export provided, purge after 30 days except retained financial records | Retained records move to the approved cold archive |

Database records carry a retention classification where one table contains records with different rules:

- `platform.notifications.retention_class` is `transient`, `business`, or `statutory`.
- `platform.audit_events.audit_class` is `business` or `security`.
- `fm.work_orders.record_class` is `ordinary`, `building`, or `safety`.
- Ownership effective dates preserve historical strata-roll changes separately from the current roll projection.

Automatic cleanup must select by retention classification, observe legal holds, operate in tenant-scoped batches, and write an immutable audit summary. Notification cleanup deletes only records explicitly classified as `transient`. Statutory and business notifications require separate archive-aware lifecycle jobs.

## Integrity rules (DB-enforced)
- Balanced journal entries (deferred constraint trigger).
- Period lock trigger.
- Unique constraints for idempotency: `charges.levy_schedule_item_id`, `payments(provider, provider_ref)`, `bank_transactions(bank_account_id, bank_ref)`, `votes(motion_id, lot_id)`, `maintenance_schedules(plan_id, due_date)`, `one_active_assignment`.
- No UPDATE/DELETE grants on audit and ledger tables for app role.
- Nightly invariants job:

| ID | Invariant |
|---|---|
| INV-01 | Σ charges.outstanding per lot = receivable sub-ledger (1200/1210) balance for that lot − credits (2100) |
| INV-02 | Trial balance per scheme sums to zero |
| INV-03 | Audit hash chain valid per tenant |
| INV-04 | No WO `closed`/`verified` without `completed_at` |
| INV-05 | Stored supplier compliance_status equals recomputation (BR-SUP-01) |

## Data dictionary
Column-level definitions live as `COMMENT ON` statements generated from [SCHEMA.sql](SCHEMA.sql) during migration (MIGRATIONS.md), and entity meanings in [DOMAIN_MODEL.md](DOMAIN_MODEL.md) and [../01-product/GLOSSARY.md](../01-product/GLOSSARY.md).
