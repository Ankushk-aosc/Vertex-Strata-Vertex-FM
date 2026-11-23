-- Migration 0007: Data Dictionary Comments (DATA_GOVERNANCE.md)
-- Column-level and table-level definitions derived from DOMAIN_MODEL.md, SCHEMA.sql, and GLOSSARY.md

-- ============ PLATFORM ============
COMMENT ON SCHEMA platform IS 'Cross-product foundations: tenancy, identity, authorization, audit, and document storage.';
COMMENT ON TABLE platform.tenants IS 'Tenant root for multi-tenant isolation. Every tenant-owned record references this table.';
COMMENT ON COLUMN platform.tenants.slug IS 'URL-safe identifier for tenant subdomains and tenant routing.';
COMMENT ON COLUMN platform.tenants.products IS 'Array of enabled products for this tenant (strata, fm).';
COMMENT ON COLUMN platform.tenants.status IS 'Lifecycle state: provisioning, active, suspended, offboarding, deleted.';

COMMENT ON TABLE platform.users IS 'Global user identities federated via Keycloak OIDC.';
COMMENT ON COLUMN platform.users.kc_subject IS 'Keycloak subject UUID link.';

COMMENT ON TABLE platform.memberships IS 'Associates a global user identity with a specific tenant.';
COMMENT ON TABLE platform.role_assignments IS 'Scoped RBAC role assignments granting permissions within a tenant, scheme, or property.';

COMMENT ON TABLE platform.contacts IS 'CRM contacts representing owners, occupiers, agents, suppliers, and committee members.';
COMMENT ON TABLE platform.audit_events IS 'Append-only tamper-evident audit log with cryptographic hash chain (prev_hash -> hash).';
COMMENT ON TABLE platform.idempotency_keys IS 'Ensures exact-once execution of mutating HTTP operations using Idempotency-Key headers.';

-- ============ COMMON ============
COMMENT ON SCHEMA common IS 'Shared domain entities utilized across both Strata and Facilities Management.';
COMMENT ON TABLE common.suppliers IS 'Master directory of contractors, suppliers, and service providers.';
COMMENT ON COLUMN common.suppliers.compliance_status IS 'Real-time evaluation: compliant, expiring, or non_compliant based on valid insurance and licenses.';
COMMENT ON TABLE common.compliance_records IS 'Verification certificates and insurance documents backing supplier compliance.';
COMMENT ON TABLE common.approval_requests IS 'Monetary authorization gates required before committing invoices, variations, or quotes.';

-- ============ STRATA ============
COMMENT ON SCHEMA strata IS 'Body corporate / owners corporation management: trust accounting, roll, levies, and meetings.';
COMMENT ON TABLE strata.schemes IS 'Strata plan / body corporate entity representing a titled community or building.';
COMMENT ON COLUMN strata.schemes.registration_no IS 'Official land titles registration number / plan identifier.';
COMMENT ON COLUMN strata.schemes.gst_registered IS 'Whether the strata scheme is registered for GST (affects levy & invoice tax accounting).';

COMMENT ON TABLE strata.lots IS 'Individual titled unit/lot within a strata scheme, carrying unit entitlements for levy apportionment.';
COMMENT ON COLUMN strata.lots.crn IS 'Customer Reference Number for automated bank payment matching, generated via Luhn algorithm.';
COMMENT ON COLUMN strata.lots.entitlement IS 'Unit of entitlement determining proportional voting power and levy share.';

COMMENT ON TABLE strata.ownerships IS 'Historical and current ownership records linking contacts to lots.';
COMMENT ON TABLE strata.occupancies IS 'Current residents / tenants occupying a lot.';
COMMENT ON TABLE strata.funds IS 'Statutory trust funds maintained per scheme: administrative fund and capital works / sinking fund.';
COMMENT ON TABLE strata.gl_accounts IS 'Scheme-specific chart of accounts adhering to standard trust accounting taxonomy.';
COMMENT ON TABLE strata.bank_accounts IS 'Statutory trust bank accounts with encrypted account numbers (Restricted data).';
COMMENT ON COLUMN strata.bank_accounts.account_no_enc IS 'AES-256-GCM encrypted bank account number.';
COMMENT ON COLUMN strata.bank_accounts.account_last4 IS 'Last 4 digits for masked display in user interfaces and logs.';

COMMENT ON TABLE strata.periods IS 'Accounting periods representing calendar months. Closed periods lock all journal postings.';
COMMENT ON TABLE strata.journal_entries IS 'Double-entry journal transactions. Symmetrical reversals reference reversal_of.';
COMMENT ON TABLE strata.ledger_lines IS 'Immutable balanced ledger lines (debit_cents and credit_cents) enforcing zero-sum at transaction commit.';
COMMENT ON TABLE strata.charges IS 'Receivables due from lots (levies, special levies, interest, penalties, sundry charges).';
COMMENT ON TABLE strata.reconciliations IS 'Monthly bank reconciliations verifying bank statement balances against general ledger.';

-- ============ FM ============
COMMENT ON SCHEMA fm IS 'Facilities management: properties, spaces, asset registers, maintenance plans, and workforce dispatch.';
COMMENT ON TABLE fm.properties IS 'Managed commercial, residential, or public buildings and real estate sites.';
COMMENT ON TABLE fm.locations IS 'Hierarchical space tree modeled using PostgreSQL ltree (Property -> Building -> Floor -> Zone -> Room).';
COMMENT ON TABLE fm.assets IS 'Equipment and plant asset register with lifecycle, criticality, condition, and QR tagging.';
COMMENT ON TABLE fm.work_orders IS 'Reactive, planned, and inspection jobs dispatched to internal technicians or external contractors.';
COMMENT ON COLUMN fm.work_orders.priority IS 'SLA priority tier: P1 (emergency), P2 (urgent), P3 (standard), P4 (routine).';
COMMENT ON COLUMN fm.work_orders.sla_state IS 'Real-time SLA status: ok, at_risk, breached, met.';
COMMENT ON TABLE fm.maintenance_plans IS 'Planned Preventative Maintenance (PPM) templates with RRULE recurring schedule logic.';

-- ============ AI ============
COMMENT ON SCHEMA ai IS 'AI assistant gateway: scoped conversations, tool invocation audits, and pgvector RAG embeddings.';
COMMENT ON TABLE ai.conversations IS 'Multi-turn chat threads between users and AI assistants.';
COMMENT ON TABLE ai.messages IS 'Individual chat messages with token counts for billing and usage tracking.';
COMMENT ON TABLE ai.tool_calls IS 'Audited execution of external service tools invoked by the AI gateway.';
COMMENT ON TABLE ai.document_chunks IS 'RAG vector store storing 1024-dimensional embeddings (HNSW index) for semantic by-law and policy search.';

