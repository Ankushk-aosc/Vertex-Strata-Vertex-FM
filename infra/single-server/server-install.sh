#!/usr/bin/env bash
# Install or update Vertex on the single server from a source bundle (DEP-02). Run as root on the server, e.g. via
# SSM Run Command:
#   server-install.sh s3://<backup-bucket>/bundle/<tag>.tar.gz <tag> <domain> <documents-bucket> <quarantine-bucket>
# 1. downloads and unpacks the source (git archive of one commit) into /opt/vertex-src/<tag>
# 2. builds the four images on the server, tagged <tag> (no registry needed)
# 3. copies the single-server files, seed data and dev realm (input of the demo realm) to /opt/vertex
# 4. runs setup.sh (first run: secrets, database, demo data, Keycloak; later runs: new images + migrations)
set -euo pipefail
bundle="${1:?s3 bundle url}" tag="${2:?tag}" domain="${3:?domain}" docs="${4:?documents bucket}" quarantine="${5:?quarantine bucket}"
region="$(TOKEN=$(curl -sX PUT http://169.254.169.254/latest/api/token -H 'X-aws-ec2-metadata-token-ttl-seconds: 60') && curl -s -H "X-aws-ec2-metadata-token: $TOKEN" http://169.254.169.254/latest/meta-data/placement/region)"
log() { printf '\n[install %s] %s\n' "$(date -u +%T)" "$*"; }

cloud-init status --wait >/dev/null 2>&1 || true
docker compose version >/dev/null

src="/opt/vertex-src/$tag"
log "source $bundle -> $src"
mkdir -p "$src"
aws s3 cp --only-show-errors "$bundle" /tmp/vertex-src.tar.gz
tar -xzf /tmp/vertex-src.tar.gz -C "$src"
rm -f /tmp/vertex-src.tar.gz

log "building images ($tag)"
cd "$src"
docker build -q -f apps/api/Dockerfile -t "vertex-api:$tag" . && log "vertex-api built"
docker build -q -f apps/mocks/Dockerfile -t "vertex-mocks:$tag" . && log "vertex-mocks built"
# Which app folder each product image is built from: the original apps by default; STRATA_WEB_APP=strata-frontend
# and FM_WEB_APP=fm-frontend ship the supplied frontends instead (docs/13-devops/FRONTEND_DEPLOYMENT.md).
strata_app="${STRATA_WEB_APP:-vertex-strata}" fm_app="${FM_WEB_APP:-vertex-fm}"
pkg_of() { sed -n 's/^  "name": "\(.*\)",$/\1/p' "apps/$1/package.json"; }
docker build -q -f infra/web/Dockerfile --build-arg APP="$strata_app" --build-arg PKG="$(pkg_of "$strata_app")" -t "vertex-strata-web:$tag" . && log "vertex-strata-web built ($strata_app)"
docker build -q -f infra/web/Dockerfile --build-arg APP="$fm_app" --build-arg PKG="$(pkg_of "$fm_app")" -t "vertex-fm-web:$tag" . && log "vertex-fm-web built ($fm_app)"

log "files -> /opt/vertex"
install -d -m 700 /opt/vertex
cp infra/single-server/{compose.yml,Caddyfile,setup.sh,backup.sh,build-demo-realm.mjs} /opt/vertex/
cp infra/keycloak/vertex-realm.json /opt/vertex/vertex-realm.dev.json
rm -rf /opt/vertex/seed && cp -r seed /opt/vertex/seed
chmod 700 /opt/vertex/setup.sh /opt/vertex/backup.sh

cd /opt/vertex
if [ -f .env ]; then sed -i "s|^TAG=.*|TAG=$tag|" .env; fi
log "setup"
DOMAIN="$domain" TAG="$tag" S3_REGION="$region" S3_BUCKET_DOCS="$docs" S3_BUCKET_QUARANTINE="$quarantine" ./setup.sh
docker image prune -f >/dev/null
log "installed $tag on https://strata.$domain and https://fm.$domain"
