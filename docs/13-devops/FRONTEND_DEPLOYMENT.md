# Frontend deployment: the two product web apps (INT-01 / Phase 3)

How to run and deploy the two product web apps — `apps/strata-frontend` and `apps/fm-frontend` (the supplied
frontends) or the original `apps/vertex-strata` / `apps/vertex-fm` — together with the shared API.

Both apps are **static builds** with no domain compiled in. Each deployment writes a runtime `config.js`
(`window.__VERTEX_CONFIG__`) from six values:

| Variable | Example (production) | Notes |
|---|---|---|
| `API_BASE_URL` | `https://api.example.com/api/v1` | The shared API |
| `AUTH_BASE_URL` | `https://auth.example.com` | Keycloak (realm path is added by the app) |
| `OIDC_REALM` | `vertex` | Optional, default `vertex` |
| `OIDC_CLIENT_ID` | `vertex-strata` / `vertex-fm` | One public client per product |
| `STRATA_APP_URL` | `https://strata.example.com` | Both products' origins (links between them) |
| `FM_APP_URL` | `https://fm.example.com` | |

The same values must agree in two other places, or sign-in and API calls fail:

- **API CORS:** the API's `STRATA_APP_URL` and `FM_APP_URL` are its CORS allow-list. Set them to the exact
  frontend origins.
- **Keycloak clients:** `vertex-strata` and `vertex-fm` must allow `<origin>/auth/callback` as a redirect URI and
  `<origin>` as a web origin. Build the production realm with
  `pnpm auth:production-realm --strata-url https://strata.<domain> --fm-url https://fm.<domain> --out <file outside git>`
  and check it with `--check <file>` (docs/13-devops/DEPLOYMENT.md, "Production realm").

The containers and the static options both refuse a value that is not https in production
(`infra/web/40-vertex-config.sh`, `infra/web/write-config.mjs`).

## Choosing an option

| | Hosts | Backend (API, Keycloak, Postgres, Redis) | Fits when |
|---|---|---|---|
| **Local stack** | Docker Compose on one machine | same compose | Development, demos on a laptop |
| **A. AWS Amplify** | Both frontends (managed build + CDN) | Not included: use C or D | You want Git-push deploys for the frontends with no infrastructure to manage |
| **B. S3 + CloudFront** | Both frontends (static files + CDN) | Not included: use C or D | You want the cheapest, simplest static hosting under your own CloudFormation |
| **C. ECS Fargate** | Frontends **and** backend (existing DEP-01 stacks) | Included | Production: everything in one AWS environment, CI deploys per product |
| **D. Single server (EC2)** | Frontends **and** backend (existing DEP-02 demo) | Included | Demo / early customers; already live |

Options A and B only host the frontends. The API, Keycloak and the database still need C or D (or another
host). Recommended path: **D now** (it is live and takes one command to update), **C for production**, and A or B
only if the frontends must be hosted apart from the backend.

**Not done and BLOCKED until supplied** (see AWS_DEPLOYMENT.md, "Before the first deploy"): D-16 sign-off to create
billable resources, AWS credentials, a domain with DNS control and ACM certificates, SES for email. Nothing in this
document has been deployed to AWS by INT-01.

## Local stack (Docker Compose)

Backend plus both frontends in containers, on top of the base services (`compose.yaml`):

```sh
docker compose -f compose.yaml -f infra/docker-compose.stack.yml up -d --build
docker compose -f compose.yaml -f infra/docker-compose.stack.yml run --rm migrate   # fresh database only
docker compose -f compose.yaml -f infra/docker-compose.stack.yml run --rm seed      # demo data, optional
```

Strata http://localhost:5173, FM http://localhost:5174, API http://localhost:3000/api/v1. The API runs with
`NODE_ENV=development` and dev-only defaults: local only. Limits and the Keycloak MFA note are in the file header of
`infra/docker-compose.stack.yml`.

## A. AWS Amplify Hosting

`amplify.yml` (repo root) holds the build for both apps (monorepo format). Create one Amplify app per product.
Connect the repository in the Amplify console (GitHub authorisation is yours to grant), or with the CLI:

```sh
export AWS_REGION=ap-southeast-2 DOMAIN=example.com
# Product: strata (app root apps/strata-frontend, client vertex-strata) or fm (apps/fm-frontend, vertex-fm).
P=strata ROOT=apps/strata-frontend CLIENT=vertex-strata
APP_ID=$(aws amplify create-app --name vertex-$P-web --platform WEB \
  --repository https://github.com/<owner>/<repo> --access-token <github-token> \
  --environment-variables AMPLIFY_MONOREPO_APP_ROOT=$ROOT,OIDC_CLIENT_ID=$CLIENT,STRATA_APP_URL=https://strata.$DOMAIN,FM_APP_URL=https://fm.$DOMAIN,API_BASE_URL=https://api.$DOMAIN/api/v1,AUTH_BASE_URL=https://auth.$DOMAIN \
  --custom-rules '[{"source":"</^[^.]+$|\\.(?!(css|gif|ico|jpg|jpeg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>","target":"/index.html","status":"200"}]' \
  --query app.appId --output text)
aws amplify update-app --app-id $APP_ID --custom-headers "$(cat <<EOF
customHeaders:
  - pattern: '**'
    headers:
      - key: Content-Security-Policy
        value: "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://api.$DOMAIN https://auth.$DOMAIN; frame-src https://auth.$DOMAIN; form-action 'self' https://auth.$DOMAIN; frame-ancestors 'none'; base-uri 'self'; object-src 'none'"
      - key: Strict-Transport-Security
        value: max-age=31536000; includeSubDomains
      - key: X-Frame-Options
        value: DENY
      - key: X-Content-Type-Options
        value: nosniff
      - key: Referrer-Policy
        value: strict-origin-when-cross-origin
  - pattern: '/config.js'
    headers:
      - key: Cache-Control
        value: no-store
EOF
)"
aws amplify create-branch --app-id $APP_ID --branch-name main --enable-auto-build
aws amplify start-job --app-id $APP_ID --branch-name main --job-type RELEASE
```

Then add the custom domain (`aws amplify create-domain-association --app-id $APP_ID --domain-name $DOMAIN
--sub-domain-settings prefix=$P,branchName=main`) and repeat for `fm`. Check: `curl https://$P.$DOMAIN/config.js`
shows the production values.

## B. S3 + CloudFront

Template `infra/aws/cloudformation/vertex-static-web.yaml` (private versioned bucket, Origin Access Control, SPA
routing function, security headers policy). Script `infra/aws/static-web-deploy.sh` (build, write `config.js`,
upload, invalidate).

```sh
export AWS_REGION=ap-southeast-2 VERTEX_ENV=prod DOMAIN=example.com
export STRATA_APP_URL=https://strata.$DOMAIN FM_APP_URL=https://fm.$DOMAIN \
       API_BASE_URL=https://api.$DOMAIN/api/v1 AUTH_BASE_URL=https://auth.$DOMAIN
node infra/aws/validate-templates.mjs
for P in strata fm; do
  aws cloudformation deploy --stack-name vertex-$VERTEX_ENV-$P-static-web \
    --template-file infra/aws/cloudformation/vertex-static-web.yaml \
    --parameter-overrides EnvName=$VERTEX_ENV Product=$P ApiOrigin=https://api.$DOMAIN AuthOrigin=https://auth.$DOMAIN \
      DomainName=$P.$DOMAIN CertificateArn=<ACM certificate ARN in us-east-1>
  infra/aws/static-web-deploy.sh $P
done
```

Point `strata.` and `fm.` at each stack's `DistributionDomainName` output (Route 53 alias or CNAME). Without a
custom domain, pass `DomainName=` (empty) and `CertificateArn=none`; the site is then the `SiteUrl` output
(`https://<id>.cloudfront.net`), and that origin is what goes into `STRATA_APP_URL` / `FM_APP_URL`, the API's CORS
settings and the Keycloak clients.
`WEB_APP=vertex-strata` (or `vertex-fm`) deploys the original app instead.

## C. ECS Fargate (existing DEP-01 stacks)

Everything in AWS_DEPLOYMENT.md applies unchanged; only the web image build changes. In step 3 of
"Exact deployment order", build the product images from the supplied frontends:

```sh
docker build -f infra/web/Dockerfile --build-arg APP=strata-frontend --build-arg PKG=@vertex/strata-frontend -t $REG/vertex-$ENV/vertex-strata-web:$TAG .
docker build -f infra/web/Dockerfile --build-arg APP=fm-frontend --build-arg PKG=@vertex/fm-frontend -t $REG/vertex-$ENV/vertex-fm-web:$TAG .
```

They go into the same ECR repositories and run in the same `vertex-web.yaml` stacks; later releases are
`infra/aws/deploy.sh strata <tag>` / `fm <tag>`. The CI workflows (`strata-app.yml`, `fm-app.yml`) still build the
original apps; switching them is a product decision, not made here.

## D. Single server (existing DEP-02 demo)

Follow infra/single-server/README.md, "Update to a newer version", and run `server-install.sh` with:

```sh
STRATA_WEB_APP=strata-frontend FM_WEB_APP=fm-frontend bash /root/server-install.sh <bundle> <tag> <domain> <docs-bucket> <quarantine-bucket>
```

Without those two variables it builds the original apps, as before. The web images, Caddy routes, Keycloak clients
and API CORS are unchanged (same hosts `strata.<domain>` and `fm.<domain>`).

## After any deploy

1. `curl https://strata.<domain>/config.js` and `.../fm.<domain>/config.js`: the production values, https only.
2. `curl -I https://strata.<domain>/app/strata/dashboard`: 200, `Content-Security-Policy` lists the API and auth
   origins, `Strict-Transport-Security` present.
3. Sign in on each product as a staff user (two-step verification), then open the API-backed screens (Strata dashboard,
   aged debtors; FM work orders, ops centre, analytics). A screen that cannot reach the API shows the error; there is
   no fallback data.
4. Options C and D: `infra/aws/smoke.sh <domain> all`.
