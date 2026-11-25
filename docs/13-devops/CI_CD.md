# CI/CD (GitHub Actions)

## Workflows
| Workflow | Trigger | Jobs |
|---|---|---|
| `ci.yml` | PR, push main | workspace lint, generated files, typecheck, unit tests, builds, Gitleaks and Compose validation, summarized by `Required CI` |
| `platform.yml` | PR/push main touching the shared platform or a shared contract | api/worker, mocks, domain-kit, contracts: typecheck → unit → build → DB tests → `vertex-api` image → deploy (off until D-16) |
| `strata-app.yml` | PR/push main touching the Strata app, a shared web package or a shared contract | lint → typecheck → test → build → `vertex-strata-web` image + smoke → deploy to strata.<domain> (off until D-16) |
| `fm-app.yml` | PR/push main touching the FM app, a shared web package or a shared contract | lint → typecheck → test → build → `vertex-fm-web` image + smoke → deploy to fm.<domain> (off until D-16) |
| `nightly.yml` | cron 02:00 | full E2E, ZAP baseline, k6 PERF-01/03/04 (reduced), AI live evals, dependency scan |
| `release.yml` | tag `v*` | build & sign images, SBOM, push to registry, deploy staging, run migrations, smoke, manual approval → demo env |

## Promotion
`main` → auto deploy **dev**; tag → **staging** → approval → **demo** (POC "prod"). Same immutable image digest across envs. Migrations run as a pre-deploy job (`node dist/migrate.js up`) with lock.

## Conventions
Trunk-based, short-lived branches, Conventional Commits, changelog via release-please. Protect `main` with a pull request requirement and the `Required CI` status check from GitHub Actions. Select the check after it has run on a pull request. Review any additional path-filtered checks that ran before merging. The product-specific image and deployment workflows remain independent ([PRODUCT_DEPLOYMENT.md](../05-architecture/PRODUCT_DEPLOYMENT.md)).
