# seed

Synthetic data only; no real customer data in any environment (docs/13-devops/ENVIRONMENTS.md).

- Strata scheme register seed (VX-021): run `pnpm seed` after `pnpm db:migrate`. It uses fixed IDs and can be rerun without replacing existing records. T1 has Harbour View (12 lots) and Garden Terrace (6 lots). T2 has a separate Harbour View (2 lots). Trust account records are synthetic display fixtures. The command seeds the scheme register, not the later financial, FM, or AI fixtures.
- FM seed: VX-041
- Seed reset for E2E and the demo: VX-067 / VX-071
