# Vertex on one server (DEP-02)

**Live demo since 2026-11-29.** AWS account `655149633293`, region Stockholm (`eu-north-1`), CloudFormation stack
`vertex-demo`. Both products run on a single EC2 server with Docker Compose.

| | |
|---|---|
| Vertex Strata | https://strata.16-192-205-200.sslip.io |
| Vertex FM | https://fm.16-192-205-200.sslip.io |
| API | https://api.16-192-205-200.sslip.io (`/healthz`, `/readyz`) |
| Sign-in (Keycloak) | https://auth.16-192-205-200.sslip.io |
| Demo mailbox (every email the app sends) | https://mail.16-192-205-200.sslip.io (user `demo`) |
| Server | `i-0a8b737194f58d557`, m7i-flex.large (2 vCPU, 8 GB, +4 GB swap), 30 GB encrypted disk, IP 16.192.205.200 |

**This is a DEMO environment.**
- The data is synthetic (seed/*.json): the tenants Northshore and Riverbend and the contractor Bright Electrical.
- Payments, bank, collections, SMS and the resident app are the mock providers.
- Email goes to the demo mailbox, not to real inboxes.
- AI answers are off: there is no `ANTHROPIC_API_KEY` (D-15).

Demo sign-ins are in `/opt/vertex/demo-users.txt` on the server. Each user has their own random password. Staff
set up MFA with an authenticator app at their first sign-in.

## Cost

Roughly USD 81 a month while running, paid from the Free-plan credits:
- m7i-flex.large: USD 0.10175 an hour (AWS price list, eu-north-1);
- disk and public IP: about USD 7 a month.

A stopped server costs only the disk and the IP, about USD 7 a month. Stop it from the console (EC2 → Instances →
`vertex-demo` → Instance state → Stop) when nobody needs the demo; start it again the same way. The app restarts by
itself and keeps the same address.

A budget alarm (`vertex-demo-monthly`, USD 40 a month) emails when actual spend passes 80 % or the forecast passes
100 %.

**The Free plan ends on 2027-04-12, or earlier when the credits run out.** At that point AWS stops the account
unless it is upgraded to a paid plan.

## Administer (no SSH)

Use AWS console → EC2 → `vertex-demo` → **Connect** → **Session Manager**. Then:

```sh
sudo -i
cd /opt/vertex
docker compose --env-file .env ps            # status
docker compose --env-file .env logs -f api   # logs (api, worker, keycloak, caddy, …)
docker compose --env-file .env restart api   # restart one service
```

**Keycloak admin console:** it is never public (403 from the internet). Open it through an SSM port forward from
your computer:

```sh
aws ssm start-session --target i-0a8b737194f58d557 --document-name AWS-StartPortForwardingSession --parameters portNumber=8080,localPortNumber=8080
```

Then open `http://localhost:8080/admin/` and sign in as `bootstrap-admin`. The password is `KEYCLOAK_ADMIN_PASSWORD`
in `/opt/vertex/.env`.

## Update to a newer version

From the repository, on a machine with AWS access:

```sh
TAG=$(git rev-parse --short=12 HEAD)
git archive --format=tar.gz -o /tmp/$TAG.tar.gz HEAD
aws s3 cp /tmp/$TAG.tar.gz s3://vertex-demo-backupbucket-hf25rfnmfztk/bundle/$TAG.tar.gz
aws s3 cp infra/single-server/server-install.sh s3://vertex-demo-backupbucket-hf25rfnmfztk/bundle/server-install.sh
```

Then, on the server (Session Manager, as root):

```sh
aws s3 cp s3://vertex-demo-backupbucket-hf25rfnmfztk/bundle/server-install.sh /root/ && bash /root/server-install.sh \
  s3://vertex-demo-backupbucket-hf25rfnmfztk/bundle/$TAG.tar.gz $TAG 16-192-205-200.sslip.io \
  vertex-demo-documentsbucket-xmvkdkjo5198 vertex-demo-quarantinebucket-kizbg05ufn0t
```

`server-install.sh` builds the new images on the server. `setup.sh` then runs the new migrations and restarts the
containers. Secrets, data and the realm are kept.

## Backups and restore

Every night at 02:30 UTC, `backup.sh` copies these to `s3://vertex-demo-backupbucket-hf25rfnmfztk/backups/<date>/`
(kept 30 days):
- `vertex.dump`: the application database;
- `keycloak.dump`: users, MFA devices and client secrets;
- `env`: every secret; without it the dumps cannot be used.

Documents are in their own versioned S3 bucket. To restore onto a fresh server:
1. Run `server-install.sh` once.
2. Copy `env` to `/opt/vertex/.env`.
3. Run `docker compose --env-file .env up -d db`.
4. Run `docker compose exec -T db pg_restore -U postgres -d <db> --clean --if-exists < <db>.dump` for `vertex` and
   for `keycloak`.
5. Run `./setup.sh`.

## Files

| File | What |
|---|---|
| `compose.yml` | All services. Only Caddy has open ports (80, 443) |
| `Caddyfile` | TLS (Let's Encrypt), host routing, Keycloak admin blocked from the internet, demo mailbox behind a password |
| `setup.sh` | First start and safe re-runs (secrets, database, demo data, demo realm, client secrets) |
| `build-demo-realm.mjs` | Demo realm: production hardening, plus the demo users (random passwords) and the API's service account |
| `server-install.sh` | Download a source bundle, build the images on the server, run setup |
| `backup.sh` | Nightly backup to S3 |
| `compose.localtest.yml` | Local test only (S3 stand-in, internal TLS) |
| `../aws/cloudformation/vertex-single-server.yaml` | The AWS resources |

## Verified on 2026-11-29

- `infra/aws/smoke.sh 16-192-205-200.sslip.io all` passed all 16 checks, run from outside over the internet with real
  certificates. They cover routing, TLS, API readiness (Postgres and Redis), 401 without sign-in, CORS for the
  product origins only, the issuer, Keycloak admin returning 403, each web app's config and CSP, and SPA deep links.
- The API's service account can use the Keycloak admin API: a token is issued (200) and `users/count` returns 200
  with 10 users.
- All 11 containers are healthy. Memory use is 2.6 GB of 8 GB, swap is unused, and the disk is 32 % full.
- The first backup ran: 640 KB in S3.

- Browser sign-in works (reported by the owner on 2026-11-29, demo staff account, first sign-in with MFA set up).

Not yet tested:
- tenant isolation in the live app;
- a document upload through the virus scan;
- invites through the demo mailbox.
