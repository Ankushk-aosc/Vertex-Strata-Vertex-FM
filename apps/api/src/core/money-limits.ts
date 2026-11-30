/**
 * Upper bound for one money amount entered by a person or an integration (QA-D10, APISEC-56). Before this, a manual
 * receipt of 9,007,199,254,740,991 cents ($90 trillion) was accepted and posted to the ledger.
 *
 * $10,000,000.00 per transaction: far above any single levy receipt, sundry charge or supplier invoice of a strata
 * scheme, and well inside exact integer arithmetic. Signed off by the repository owner on 2026-11-29 ("Yes, keep
 * $10M"); per-scheme limits can replace it later. Budgets are not limited by this (a capital works plan can be larger).
 */
export const MAX_TRANSACTION_CENTS = 1_000_000_000;
