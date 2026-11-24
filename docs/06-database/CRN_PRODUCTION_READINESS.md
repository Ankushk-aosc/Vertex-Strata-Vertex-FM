# CRN Production Readiness

## Implemented safely

- `LotCrn` remains the scheme API integration boundary.
- `ProfiledLotCrn` separates provider constraints, body construction and check-digit calculation.
- Profiles declare versioned ID, length bounds, exact allowed characters, prefix, check-digit algorithm, uniqueness scope and leading-zero handling.
- The existing numeric Luhn POC output and `numeric-luhn-poc` configuration selector remain compatible.
- POC generation remains unavailable in production.
- CRNs remain PostgreSQL `text`, preserving leading zeros.
- New references record `crn_profile`, `crn_uniqueness_scope` and `crn_issued_at`. Existing references are labelled `legacy` and keep an unknown issuance time rather than receiving a fabricated timestamp.
- A database trigger prevents ordinary updates from changing an issued reference or its provenance.
- The existing tenant-wide unique constraint provides atomic collision enforcement for the current POC. Duplicate concurrent inserts resolve to one success and one conflict.

## Uniqueness migration

The existing `UNIQUE (tenant_id, crn)` constraint is retained because no production scope is approved. A provider approval must result in a reviewed forward migration:

1. Freeze issuance during the constraint transition.
2. Inventory issued CRNs by profile and detect collisions under the new scope.
3. Define any provider-account identifier required by the approved scope.
4. Add the new unique constraint or index before removing the tenant constraint.
5. Keep existing CRNs unchanged. Resolve collisions through an approved business migration, never automatic regeneration.
6. Validate concurrent issuance against the final constraint.

## Decision Required

| ID | Provider decision required |
|---|---|
| D-CRN-01 | Provider and authoritative specification, including specification version and approval owner |
| D-CRN-02 | Total minimum/maximum or exact CRN length |
| D-CRN-03 | Exact allowed character set and case-sensitivity rules |
| D-CRN-04 | Required prefix and the source/order/width of body fields |
| D-CRN-05 | Check-digit algorithm, weighting, worked examples and invalid-reference behaviour |
| D-CRN-06 | Leading-zero preservation, padding and display/transmission rules |
| D-CRN-07 | Uniqueness scope: tenant, scheme, provider account or global; reuse rules and provider-account identifier |
| D-CRN-08 | Maximum input lengths, normalization rules and official acceptance test vectors |
| D-CRN-09 | Migration strategy for existing `legacy` and `numeric-luhn-poc-v1` references |
| D-CRN-10 | Provider certification, sandbox process, operational ownership and failure handling |

## Production gate

Production lot creation remains blocked until the decisions above are approved, a provider adapter and check-digit algorithm are implemented from the authoritative specification, official vectors pass, the uniqueness migration is reviewed, and the profile is explicitly enabled in production code. Supplying an environment variable cannot bypass this gate.

## Validation status

- Unit tests cover legacy POC output, profile constraints, prefixes, allowed characters, length limits, leading zeros, registered and unavailable check-digit algorithms, and the production gate.
- Database integration coverage verifies leading-zero persistence, stored provenance, concurrent collision handling and CRN immutability.
- Migrations `0008_retention_classification.sql` and `0009_crn_provenance_and_immutability.sql` applied successfully to local PostgreSQL. Migration status reports no pending migrations.

Local verification on 2026-11-24:

| Check | Result |
|---|---|
| `pnpm lint` | Passed |
| `pnpm typecheck` | Passed across all workspace projects |
| `pnpm test` | Passed: API 46, web 2, mocks 7, domain-kit 2 |
| `pnpm build` | Passed for API and web |
| `pnpm db:migrate` | Passed: migrations 0008 and 0009 applied; no migrations pending |
| `pnpm test:db` | Passed: 63 tests across 10 test files |
