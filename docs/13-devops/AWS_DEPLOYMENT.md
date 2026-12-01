# AWS deployment (DEP-01)

**Status, 2026-11-29: prepared, not deployed.** No AWS resource exists for Vertex. Everything below was built and
checked locally (images, database bootstrap and migrations, template structure); nothing has run in an AWS account.
Hosting itself is decision **D-16** (owner: product owner). AWS is the documented default used here, **not signed
off**. Deploying needs an explicit go-ahead, AWS credentials and the inputs listed under "Before the first deploy".

Related: [DEPLOYMENT.md](DEPLOYMENT.md) (images, environments, release rules),
[CONFIGURATION.md](CONFIGURATION.md), [MIGRATIONS.md](MIGRATIONS.md),
[PRODUCT_DEPLOYMENT.md](../05-architecture/PRODUCT_DEPLOYMENT.md).

> **Infrastructure tool: CloudFormation (chosen 2026-11-29 by the repository owner).** Open PRs #13 and #14 (another
> developer, 2026-11-25, base `main`) define a **Terraform** environment for **Vertex Strata only**: no FM web
> service, and Keycloak and ClamAV must already exist elsewhere. That approach is not the one used. The PRs are left
> open for their author and are not deployed. Never run both against one account. PR #14 independently found three of
> the same defects fixed here: Redis TLS, the RDS CA bundle, and `node-pg-migrate` as a production dependency.

## Architecture

One shared platform (API, worker, Keycloak, Postgres, Redis, storage) serves both products. Each product has its
own web image, its own ECS service, its own subdomain and its own deploy pipeline. The platform deploys separately
from either product.

```
                        Route 53 / external DNS  (api., auth., strata., fm.<domain>  →  ALB)
                                         │  ACM certificate *.<domain>
┌──────────────────────────── VPC 10.40.0.0/16, two availability zones ───────────────────────────────┐
│ public subnets   ALB :443 (TLS 1.2+, host rules)  ── :80 redirects to https        NAT gateway        │
│                    │ api.        │ auth.            │ strata.          │ fm.                          │
│ private subnets  ┌─▼──────────┐ ┌▼───────────┐   ┌──▼─────────────┐ ┌──▼─────────────┐                 │
│ (ECS Fargate,    │ api ×2     │ │ keycloak ×1│   │ strata-web ×2  │ │ fm-web ×2      │  ← product stacks│
│  no public IP)   │ worker ×1  │ │ 26.1       │   │ nginx + CSP    │ │ nginx + CSP    │    deploy alone   │
│                  └─┬───┬───┬──┘ └─────┬──────┘   └────────────────┘ └────────────────┘                 │
│                    │   │   └─ clamav (Cloud Map clamav.vertex-<env>.local:3310)                         │
│                    │   └───── mocks (demo/staging only, mocks.vertex-<env>.local:4010)                  │
│ data subnets     ┌─▼─────────────────────┐  ┌▼──────────────────────┐                                    │
│ (no internet)    │ RDS PostgreSQL 16     │  │ ElastiCache Redis 7.1 │   S3 (gateway endpoint):           │
│                  │ vertex + keycloak DBs │  │ TLS + auth token      │   documents, quarantine, logs      │
│                  └───────────────────────┘  └───────────────────────┘                                    │
└─────────────────────────────────────────────────────────────────────────────────────────────────────────┘
 Secrets Manager (all secrets) · CloudWatch Logs /vertex/<env>/* · alarms → SNS · ECR (4 repositories)
 AI: Anthropic Messages API over NAT, only when ANTHROPIC_API_KEY is set (D-15)
```

| Question from the brief | Decision | Why (from the code) |
|---|---|---|
| Separate frontend deployments | Yes: one stack and one pipeline per product | `strata-app.yml` and `fm-app.yml` are already path-filtered. Each web image is self-contained |
| Separate ECS services | Yes for web. API and worker are shared | The API serves both products (`/api/v1`, product modules in one Nest app) |
| Separate subdomains | `strata.`, `fm.`, plus `api.` and `auth.` | The API's CORS allow-list is exactly STRATA_APP_URL and FM_APP_URL. Keycloak SSO spans both |
| Shared backend, database, auth | Yes | One schema with forced RLS per tenant (ADR-002) and one Keycloak realm `vertex` |
| Frontend on S3 + CloudFront | **No** (nginx on Fargate) | The web image writes `config.js` and the CSP at start from env values (`infra/web/40-vertex-config.sh`), so one image works on any domain. S3 would need a build or edge function per environment. CloudFront can still be added in front of the ALB (`AlbIngressPrefixListId`) |
| Valkey or Redis | Redis 7.1 | BullMQ needs `noeviction`; local compose runs redis 7.4 |

## Files

| Path | What |
|---|---|
| `infra/aws/cloudformation/vertex-ecr.yaml` | 4 ECR repositories (immutable tags, scan on push, keep 30) |
| `infra/aws/cloudformation/vertex-network.yaml` | VPC, subnets, NAT, S3 endpoint, **all security groups** |
| `infra/aws/cloudformation/vertex-data.yaml` | RDS, ElastiCache, S3 buckets, every secret |
| `infra/aws/cloudformation/vertex-services.yaml` | ECS cluster, Cloud Map, IAM, ALB and rules, api, worker, keycloak, clamav, mocks, migrate and bootstrap tasks, logs, alarms |
| `infra/aws/cloudformation/vertex-web.yaml` | One product web app. Deployed twice (`Product=strata`, `Product=fm`) |
| `infra/aws/cloudformation/vertex-github-deploy.yaml` | GitHub OIDC deploy role (push images, run migrations, roll ImageTag only) |
| `infra/aws/env/*.env.example` | Every variable per container, with its class and source (placeholders only) |
| `infra/aws/deploy.sh` | Roll out `platform` (migrate first) or `strata` / `fm` |
| `infra/aws/smoke.sh` | Public-URL smoke test after a deploy |
| `infra/aws/validate-templates.mjs` | Structural checks across the templates (CI job `infra.yml`) |
| `apps/api/scripts/bootstrap-database.mjs` | RDS roles, extensions and the keycloak database (the production twin of `infra/postgres/init`) |
| `apps/mocks/Dockerfile` | Mock providers image (demo and staging only) |

## AWS resources required (per environment)

| Resource | Size (default) | Notes |
|---|---|---|
| VPC, 2 public + 2 app + 2 data subnets, IGW, 1 NAT gateway (2 optional), S3 gateway endpoint | — | `vertex-network` |
| Application Load Balancer, 2 listeners, 6 rules | — | ACM certificate for `*.<domain>` is an input |
| ECS Fargate: api 2×(1 vCPU, 2 GB), worker 1×(0.5, 1), keycloak 1×(1, 2), clamav 1×(1, 4), web 2+2×(0.25, 0.5), mocks 1×(0.25, 0.5) demo only | — | x86_64 |
| RDS PostgreSQL 16, db.t4g.medium, 50 GB gp3 (autoscale to 500), encrypted, forced TLS, 7-day backups | Multi-AZ off (on for production) | Holds `vertex` and `keycloak` databases |
| ElastiCache Redis 7.1, cache.t4g.small, TLS + auth token, noeviction | 1 node (2 with failover) | |
| S3: documents, quarantine (7-day expiry), access logs | — | Versioned, encrypted, TLS-only, public access blocked |
| Secrets Manager: 13 secrets (12 + the RDS-managed master) | — | |
| CloudWatch log groups (6 + 1 per web app), alarms (4 + 1 per web app), 1 SNS topic | 90-day retention (ops 365, clamav and mocks 30) | |
| ECR ×4, Cloud Map namespace, IAM roles ×3 | — | |

Rough monthly cost for one demo environment, on-demand in ap-southeast-2, at the defaults: about USD 400–500. NAT,
ALB, RDS and Fargate make up most of it. This is an estimate, **not checked with the AWS pricing calculator**.

## Before the first deploy (BLOCKED until supplied)

| Missing piece | Needed for | Who |
|---|---|---|
| D-16 sign-off (hosting = AWS) and the go-ahead to create billable resources | everything | product owner |
| AWS account, region and operator credentials (`aws login`; the local CLI session has expired) | everything | owner / ops |
| Domain and DNS control; an ACM certificate for `*.<domain>` in the region | ALB, Keycloak hostname, CORS | ops |
| SES: verified sending domain and SMTP credentials | `SMTP_URL` (the API refuses to start without it) | ops |
| Keycloak production realm: `pnpm auth:production-realm` (SEC-18, PR #73, merged 2026-11-29, 7fb40a2) | sign-in | other session |
| Client-address rate limiting behind the ALB: `TRUST_PROXY` (SEC-17, PR #72, merged 2026-11-30, 1df5089) | rate limits per client | other session |
| Real providers (D-07 bank, D-08 payments, D-09 collections, SMS). Without them a demo runs `DeployMocks=true` | production money flows | product owner |
| `ANTHROPIC_API_KEY` and D-15 approval. Without them AI answers are unavailable | AI | product owner |
| A KMS path for `LOCAL_MASTER_KEY` (the code has none; the key is a generated secret) | production key management | engineering |

## Exact deployment order (first time)

Run from the repository root with an operator AWS session. Set these once:

```sh
export AWS_REGION=ap-southeast-2 ENV=staging DOMAIN=staging.example.com
export CERT_ARN=arn:aws:acm:...   ADMIN_CIDR=203.0.113.0/24   INGRESS_CIDR=203.0.113.0/24   # or 0.0.0.0/0: a deliberate choice
export TAG=$(git rev-parse HEAD)  CFN=infra/aws/cloudformation  P=vertex-$ENV
out() { aws cloudformation describe-stacks --stack-name "$1" --query "Stacks[0].Outputs[?OutputKey=='$2'].OutputValue" --output text; }
```

1. **Validate locally.** Run `node infra/aws/validate-templates.mjs`, then
   `pip install "cfn-lint>=1,<2" && cfn-lint $CFN/*.yaml`. CI job `infra.yml` runs both.
2. **ECR repositories.**
   `aws cloudformation deploy --stack-name $P-ecr --template-file $CFN/vertex-ecr.yaml --parameter-overrides EnvName=$ENV`
3. **Build and push the images** with the RDS CA bundle (the platform image must have it):
   ```sh
   REG=$(aws sts get-caller-identity --query Account --output text).dkr.ecr.$AWS_REGION.amazonaws.com
   aws ecr get-login-password | docker login --username AWS --password-stdin $REG
   docker build -f apps/api/Dockerfile --build-arg RDS_CA_BUNDLE_URL=https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem -t $REG/vertex-$ENV/vertex-api:$TAG .
   docker build -f apps/mocks/Dockerfile -t $REG/vertex-$ENV/vertex-mocks:$TAG .
   docker build -f infra/web/Dockerfile --build-arg APP=vertex-strata --build-arg PKG=@vertex/strata-app -t $REG/vertex-$ENV/vertex-strata-web:$TAG .
   docker build -f infra/web/Dockerfile --build-arg APP=vertex-fm --build-arg PKG=@vertex/fm-app -t $REG/vertex-$ENV/vertex-fm-web:$TAG .
   for i in vertex-api vertex-mocks vertex-strata-web vertex-fm-web; do docker push $REG/vertex-$ENV/$i:$TAG; done
   ```
   To ship the supplied frontends (`apps/strata-frontend`, `apps/fm-frontend`) instead, build the two web images
   with `APP=strata-frontend PKG=@vertex/strata-frontend` / `APP=fm-frontend PKG=@vertex/fm-frontend`
   (FRONTEND_DEPLOYMENT.md, which also covers Amplify and S3 + CloudFront for the frontends).
4. **Network** (VPC, NAT, security groups):
   `aws cloudformation deploy --stack-name $P-network --template-file $CFN/vertex-network.yaml --parameter-overrides EnvName=$ENV AlbIngressCidr=$INGRESS_CIDR`
5. **Data** (RDS takes about 10–20 minutes):
   `aws cloudformation deploy --stack-name $P-data --template-file $CFN/vertex-data.yaml --parameter-overrides EnvName=$ENV NetworkStack=$P-network DomainName=$DOMAIN`
6. **Operator secrets.** Write a JSON file **outside git** with `SMTP_URL` (smtps://…SES…),
   `KEYCLOAK_ADMIN_CLIENT_SECRET` (placeholder until step 10), `MOCK_RESIDENT_CLIENT_SECRET` and
   `ANTHROPIC_API_KEY` (empty = AI off), then run
   `aws secretsmanager put-secret-value --secret-id $(out $P-data OperatorSecretsArn) --secret-string file://<that file>`.
   With real providers, also replace the three generated webhook secrets with the values the providers issue.
7. **Services with nothing running yet.** On the first create, api, worker and keycloak start at 0: their database
   roles do not exist until step 8.
   ```sh
   aws cloudformation deploy --stack-name $P-services --template-file $CFN/vertex-services.yaml --capabilities CAPABILITY_IAM \
     --parameter-overrides EnvName=$ENV NetworkStack=$P-network DataStack=$P-data EcrStack=$P-ecr ImageTag=$TAG DomainName=$DOMAIN \
       CertificateArn=$CERT_ARN KeycloakAdminCidr=$ADMIN_CIDR DeployMocks=true "MailFrom=Vertex <no-reply@$DOMAIN>" \
       ApiDesiredCount=0 WorkerDesiredCount=0 KeycloakDesiredCount=0
   ```
   (`DeployMocks=true` is a demo or staging environment. A real environment passes the five provider URLs instead.)
8. **Database bootstrap** (once: extensions, `migrator`, `app_user`, `keycloak` role and database). This one-off task
   is the only place the RDS master credentials are used.
   ```sh
   run() { aws ecs run-task --cluster $(out $P-services ClusterName) --launch-type FARGATE --task-definition "$1" \
     --network-configuration "awsvpcConfiguration={subnets=[$(out $P-network PrivateSubnets)],securityGroups=[$(out $P-network ApiSecurityGroup)],assignPublicIp=DISABLED}" \
     --query 'tasks[0].taskArn' --output text; }
   T=$(run $(out $P-services BootstrapTaskDefinition)); aws ecs wait tasks-stopped --cluster $(out $P-services ClusterName) --tasks $T
   aws ecs describe-tasks --cluster $(out $P-services ClusterName) --tasks $T --query 'tasks[0].containers[0].exitCode'   # must be 0
   ```
   Logs: `/vertex/$ENV/ops`, stream `bootstrap/...`. Expect `bootstrap-database: vertex ready (...; keycloak role and database)`.
9. **Migrations:** the same way with `$(out $P-services MigrateTaskDefinition)`. The exit code must be 0, and the
   log says `Applied N migration(s)`.
10. **Start the platform**, then identity:
    - Redeploy step 7 with `ApiDesiredCount=2 WorkerDesiredCount=1 KeycloakDesiredCount=1`.
    - DNS: point `api.`, `auth.`, `strata.` and `fm.` at `$(out $P-services LoadBalancerDnsName)` (Route 53 alias or CNAME).
    - Build the realm: `pnpm auth:production-realm --strata-url https://strata.$DOMAIN --fm-url https://fm.$DOMAIN --out <file outside git>`, then `--check` it (PR #73, merged).
    - Sign in at `https://auth.$DOMAIN/admin/` from `ADMIN_CIDR` as `bootstrap-admin`. The password is in secret `KeycloakAdminPasswordArn`.
    - Import the realm. Create a named admin and delete `bootstrap-admin`.
    - Copy the `vertex-api-admin` and `mock-resident-app` client secrets into the operator secret (step 6).
    - Run `aws ecs update-service --force-new-deployment` for api, worker and mocks.
11. **Product web apps.** Run this once with `strata` and once with `fm`. Each is independent.
    ```sh
    aws cloudformation deploy --stack-name $P-strata-web --template-file $CFN/vertex-web.yaml --parameter-overrides \
      EnvName=$ENV Product=strata NetworkStack=$P-network ServicesStack=$P-services EcrStack=$P-ecr ImageTag=$TAG DomainName=$DOMAIN
    ```
12. **Smoke test:** `infra/aws/smoke.sh $DOMAIN all`. It must end with `smoke: all checks passed`.
13. **Then the manual checks** in the test matrix below (sign-in, MFA, tenant isolation, upload, email, AI).
    Record each with the command or screenshot and the result.
14. **CI.** Deploy the deploy role:
    `aws cloudformation deploy --stack-name $P-github --template-file $CFN/vertex-github-deploy.yaml --capabilities CAPABILITY_IAM --parameter-overrides EnvName=$ENV GitHubRepository=<owner>/<repo>`
    Then in GitHub, on each of the environments `platform`, `strata` and `fm`, set the variables
    `AWS_DEPLOY_ROLE_ARN`, `AWS_REGION`, `VERTEX_ENV` and `VERTEX_DOMAIN`. On the repository, set
    `DEPLOY_ENABLED=true` and `DEPLOY_TARGET=aws`.

## Routine deploys (CI, after the first deploy)

A push to `main` runs only the workflows whose paths changed:

| Workflow | Deploys | Steps |
|---|---|---|
| `platform.yml` | api, worker, mocks | checks → DB suite → image checks (migrations runnable, refuses without config, mocks health) → ECR push → `deploy.sh platform`: **migrate task, which must exit 0**, then ImageTag rollout (ECS circuit breaker rolls back a failing release) → `smoke.sh platform` |
| `strata-app.yml` | strata web | checks → image smoke → ECR push → `deploy.sh strata` → `smoke.sh strata` |
| `fm-app.yml` | fm web | checks → image smoke → ECR push → `deploy.sh fm` → `smoke.sh fm` |
| `infra.yml` | nothing | validate-templates, cfn-lint, shellcheck |

The CI role can only push images, run the migrate task and change ImageTag (task definitions and services). A
commit that also changes other infrastructure fails in CI by design. An operator applies it with step 4, 5 or 7.

**Rollback:** redeploy the previous ImageTag (`deploy.sh platform <previous-sha>`, or `deploy.sh strata …`).
Migrations are forward-only and expand-first ([MIGRATIONS.md](MIGRATIONS.md)), so the previous image keeps working
on the newer schema.

## Environment variables required

The full lists, with class (PUBLIC, SERVER, SECRET, DATABASE, AUTH, STORAGE, AWS, THIRD-PARTY, AI) and source
(task env or secret), are in `infra/aws/env/`: [api](../../infra/aws/env/api.env.example),
[web](../../infra/aws/env/web.env.example), [keycloak](../../infra/aws/env/keycloak.env.example),
[mocks](../../infra/aws/env/mocks.env.example). Every value is wired in the templates. What an operator supplies:

- **Stack parameters:** EnvName, DomainName, CertificateArn, AlbIngressCidr or AlbIngressPrefixListId,
  KeycloakAdminCidr, MailFrom, DeployMocks, and either the provider URLs or the mocks.
- **Operator secret:** SMTP_URL, KEYCLOAK_ADMIN_CLIENT_SECRET, MOCK_RESIDENT_CLIENT_SECRET, ANTHROPIC_API_KEY.
- **Generated by the data stack, never seen by a person:** the database passwords, the Redis token,
  CURSOR_SECRET, LOCAL_MASTER_KEY, PAYLINK_SIGNING_KEY, the webhook secrets and the Keycloak bootstrap admin password.
- DATABASE_URL and REDIS_URL are assembled inside the container from those secrets, so no password is ever in a
  task definition. S3 has no access keys: the task role grants access.

## Defects found and fixed while preparing (DEP-01)

| TEST | EXPECTED | ACTUAL (before) | ROOT CAUSE | FIX | RESULT |
|---|---|---|---|---|---|
| Migration task from the production image | `node scripts/migrate.mjs up` applies migrations | `ERR_MODULE_NOT_FOUND: node-pg-migrate` | devDependency, dropped by `pnpm deploy --prod` | moved to dependencies (lockfile updated, same version) | 20 migrations applied from the image against pgvector pg16; CI now checks it |
| API and worker on ElastiCache (TLS) | readiness ready, queues connect | plain TCP to a TLS port; never ready | `rediss://` ignored | TLS for `rediss://` in BullMQ options and the readiness PING | unit tests (TLS ClientHello, plain PING) |
| Readiness with an auth-token-only URL | `AUTH <token>` | `AUTH default <token>` | user name invented when the URL had none | `AUTH <password>` when no user | unit test |
| Document upload from a deployed web app | browser PUTs to the S3 presigned URL | blocked by CSP `connect-src` (storage origin not allowed) | CSP lists only the API and auth origins | optional `STORAGE_ORIGIN` added to `connect-src` (validated) | container check with and without it; a bad value refuses start; CI asserts it |
| Postgres TLS to RDS | verified TLS | node-postgres treats `sslmode=require` as verify-full; RDS CA not trusted | no CA bundle in the image | `RDS_CA_BUNDLE_URL` build arg + `NODE_EXTRA_CA_CERTS` in tasks | **not tested** (the download runs only in the AWS build) |
| RDS roles | `app_user` without BYPASSRLS, `migrator` separate | only the local init SQL (dummy passwords) | no managed-database path | `bootstrap-database.mjs` (URL or PG* env; optional keycloak DB) | idempotent; roles `rolsuper=f rolbypassrls=f`; refuses short or dev-only passwords |
| Mocks on ECS | an image | no Dockerfile | — | `apps/mocks/Dockerfile` (non-root) | `/health` ok, user `node` |

## Test matrix

Evidence key: **L** = local (this machine), **CI** = GitHub Actions, **AWS** = a deployed environment (none yet).

| Area | Test | How | Status |
|---|---|---|---|
| Production build | 4 images build | `docker build` ×4 | DONE (L) |
| Production build | web image: config.js, SPA deep link, CSP, refuses without env | same commands as CI | DONE (L) |
| Production build | API refuses to start without config | `docker run -e NODE_ENV=production` → exit 1 with every missing variable listed | DONE (L) |
| Production build | API image serves; `/readyz` reports Postgres and Redis | container on local compose services: `/healthz` 200, `/readyz` ready, `/api/v1/me` 401 | DONE (L) |
| Production build | worker role starts | `vertex-worker started: 7 scheduled job(s), 4 consumer(s)` | DONE (L) |
| Database operations | bootstrap + migrate from the image | throwaway pgvector pg16 container | DONE (L) |
| Infrastructure code | template structure, references, defaults | `validate-templates.mjs` passes; a seeded broken copy fails with all 6 seeded defects | DONE (L) |
| Infrastructure code | cfn-lint, service-side validation | CI `infra.yml`; `aws cloudformation validate-template` needs credentials | NOT TESTED |
| Production deployment | stacks create; services stable | deployment order above | NOT TESTED (AWS) |
| API integration | smoke.sh (routing, TLS, readiness, 401, CORS, issuer, admin 403, web config) | `infra/aws/smoke.sh` | NOT TESTED (AWS); syntax only |
| Login / logout | OIDC code flow + PKCE through auth.<domain>, sign-out | browser | NOT TESTED (AWS); needs the production realm (PR #73, merged) |
| Authorization / RBAC | staff MFA required, `@Permission` on every route | DB suite (API-PERM-01) runs in CI | other session's audit; NOT TESTED in AWS |
| Tenant isolation | A→A allowed, A→B and B→A denied | DB suite TEN-01 in CI | other session's audit; NOT TESTED in AWS |
| Strata / FM workflows | levy run, works order, dispatch, portal | DB suite + app tests in CI | NOT TESTED in AWS |
| File uploads | presigned PUT to quarantine → ClamAV → documents | browser against AWS | NOT TESTED (AWS); CSP fix verified locally |
| Email | invite email via SES | real send | NOT TESTED; SES not set up |
| AI | real provider answer | needs ANTHROPIC_API_KEY (D-15) | NOT TESTED; BLOCKED |
| Error handling | problem+json 404 and 401 from the built image | container check above | DONE (L) |

## Final status

| AREA | STATUS | EVIDENCE | PROBLEM | ACTION REQUIRED |
|---|---|---|---|---|
| API / worker image | DONE | built; boots on local services; `/readyz` ready; worker 7 jobs | — | — |
| Migrations from the image | DONE | 20 applied from the image (L) | was BROKEN (devDependency) | — |
| Web images (Strata, FM) | DONE | CI smoke commands pass locally, incl. `STORAGE_ORIGIN` | upload CSP was BROKEN | — |
| Mocks image | DONE | `/health` ok, non-root | demo only | — |
| Redis TLS / auth | DONE | unit tests | not run against ElastiCache | first AWS deploy |
| Postgres TLS to RDS | PARTIAL | build arg + env wired | CA download and verify-full never run | first AWS build |
| RDS bootstrap | DONE | throwaway pg16: idempotent, roles checked | not run on RDS | step 8 |
| Env templates | DONE | `infra/aws/env/*` cover every `config.ts` variable | docs list 6 variables the code does not read | correct CONFIGURATION.md later |
| CloudFormation templates | PARTIAL | structural validator + negative test | no cfn-lint run yet, no AWS validation | CI or an operator with credentials |
| CI deploy paths | PARTIAL | workflows parse; image checks run in CI | deploy jobs never run: deploy only on push to main with `DEPLOY_ENABLED`; no GitHub environments or vars | create environments `platform`/`strata`/`fm` with reviewers; set vars |
| CI in general | DONE | PR checks green since billing was restored (2026-11-30); security scans added (FIX-04: pnpm audit, Semgrep, Trivy) | — | — |
| AWS deployment | MISSING | nothing deployed | D-16 not signed off; no credentials | owner go-ahead |
| Keycloak production realm | PARTIAL | PR #73 merged | live demo: real staff tokens carry `amr: []`, so staff get 403 MFA_REQUIRED (2026-11-30, under investigation) | fix and verify a real OTP sign-in |
| Rate limit behind ALB | DONE (code) | PR #72 merged; `TRUST_PROXY` = VPC CIDR in the templates; demo verified (live probe 15/15) | not run on ECS | — |
| Keycloak HA | MISSING | one task | needs cache clustering for >1 | later |
| KMS for LOCAL_MASTER_KEY | MISSING | code reads no KMS_KEY_ID | key is a generated secret | engineering item |
| Email (SES) | NOT TESTED | — | domain and SMTP credentials | ops |
| Providers (bank, payments, collections, SMS) | MISSING | mocks only | D-07, D-08, D-09 open | product owner |
| AI | NOT TESTED | gateway uses the key only when set | no key, D-15 | product owner |
| Tenant isolation / RBAC | NOT TESTED in AWS | CI suites exist (other session audits) | — | step 13 after deploy |
| Monitoring | PARTIAL | 4 platform alarms + 1 per web app, logs | no cache alarm, no ALB access logs, no tracing | later |

### A. What is already working

- All four production images build.
- The API refuses unsafe or missing config. Started against local services, it serves traffic and reports
  readiness for Postgres and Redis.
- The worker starts its jobs.
- Migrations and the database bootstrap run from the image.
- The web images render their runtime config and CSP for any domain.
- Mocks serve `/health`.
- The templates pass the structural checks.

### B. What is partially working

- RDS TLS verification: wired, never run.
- CloudFormation: structure validated only.
- CI deploy paths: written, never run.
- Production realm and proxy-aware rate limit: PRs #73 and #72 are open.
- Monitoring: basic.

### C. What is broken

- GitHub Actions does not run (billing).
- Nothing else is known broken after the fixes above.

### D. What is missing

- An AWS deployment.
- Real providers.
- A KMS key path.
- Keycloak clustering.
- SES setup.
- CloudFront and WAF (optional).
- ALB access logs.

### E. What must be fixed before AWS

- D-16 sign-off and credentials.
- ACM certificate and DNS.
- SES.
- Merge PR #73 (realm) and PR #72 (TRUST_PROXY).
- Tell the author of PRs #13/#14 that CloudFormation was chosen, so the Terraform setup is not applied.
- Restore CI.

### F. What can be deployed now

A demo or staging environment with `DeployMocks=true`, once E is done. Its limits:
- the AI is unavailable without a key;
- email works only once SES is set up.

### G. What cannot yet be deployed

A production environment. It needs:
- real providers (D-07, D-08, D-09);
- a KMS key path;
- Multi-AZ, plus Keycloak HA if required;
- the D-15 AI decision.

### H. Exact deployment order

See "Exact deployment order (first time)", steps 1–14.

### I. Exact files changed

See the DEP-01 PR. In summary:
- `infra/aws/**` (new);
- `apps/mocks/Dockerfile`, `apps/api/scripts/bootstrap-database.mjs` (new);
- `apps/api/{Dockerfile,package.json}`, `pnpm-lock.yaml`;
- `apps/api/src/core/readiness.ts`, `apps/api/src/events/events.module.ts`, and the test `redis-tls.test.ts`;
- `infra/web/{40-vertex-config.sh,nginx.conf.template}`;
- `.dockerignore`;
- `.github/workflows/{platform,strata-app,fm-app,infra}.yml`;
- this file and `EXECUTION_PLAN.md`.

### J. Exact commands to run

The deployment order above, then `infra/aws/smoke.sh <domain> all`.

### K. AWS resources required

See the table above.

### L. Environment variables required

See above and `infra/aws/env/`.

### M. Remaining risks

- None of the templates has met CloudFormation or cfn-lint. Expect first-deploy fixes.
- Path-style S3 URLs (`forcePathStyle: true`) are relied on for presigned URLs on AWS.
- Keycloak hostname behaviour for the internal token URL used by the mocks is unverified.
- ClamAV needs about 3 GB of memory and several minutes to load its signatures.
- A single NAT gateway is a single point of egress.
- The Terraform PRs #13/#14 stay open. If one were applied to the same account, it would create a second, conflicting environment.
- The cost estimate is unverified.
