#!/usr/bin/env bash
# Deployment option B (docs/13-devops/FRONTEND_DEPLOYMENT.md): build one product web app, write its runtime
# config.js, upload it to the S3 bucket of its vertex-static-web stack and invalidate CloudFront.
#
#   VERTEX_ENV=prod AWS_REGION=ap-southeast-2 \
#   STRATA_APP_URL=https://strata.example.com FM_APP_URL=https://fm.example.com \
#   API_BASE_URL=https://api.example.com/api/v1 AUTH_BASE_URL=https://auth.example.com \
#     infra/aws/static-web-deploy.sh strata
#
# The stack must exist (vertex-<env>-<product>-static-web, from cloudformation/vertex-static-web.yaml). WEB_APP picks
# the app folder: strata-frontend / fm-frontend by default (the supplied frontends), vertex-strata / vertex-fm for the
# original apps. Needs: pnpm, node, the AWS CLI with credentials for the account.
set -euo pipefail

product="${1:?product: strata | fm}"
env="${VERTEX_ENV:?VERTEX_ENV is required}"
: "${AWS_REGION:?AWS_REGION is required}"
case "$product" in
  strata) app="${WEB_APP:-strata-frontend}"; client="vertex-strata" ;;
  fm) app="${WEB_APP:-fm-frontend}"; client="vertex-fm" ;;
  *) echo "unknown product: $product" >&2; exit 1 ;;
esac
stack="vertex-${env}-${product}-static-web"
dist="apps/${app}/dist"
log() { printf '[static-web %s %s] %s\n' "$env" "$product" "$*"; }
output() { aws cloudformation describe-stacks --stack-name "$stack" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }

cd "$(dirname "$0")/../.."
bucket="$(output BucketName)"
distribution="$(output DistributionId)"
[ -n "$bucket" ] && [ "$bucket" != "None" ] || { echo "stack $stack not found or has no BucketName output" >&2; exit 1; }

pkg="$(node -p "require('./apps/${app}/package.json').name")"
log "building ${pkg}"
pnpm --filter "${pkg}" run build
rm -f "${dist}/config.js"
OIDC_CLIENT_ID="${OIDC_CLIENT_ID:-$client}" node infra/web/write-config.mjs "$dist"

log "uploading to s3://${bucket}"
# Hashed bundles never change: cache for a year. Everything else (index.html, config.js, icons) is revalidated.
aws s3 sync "${dist}/assets" "s3://${bucket}/assets" --delete --cache-control "public, max-age=31536000, immutable"
aws s3 sync "$dist" "s3://${bucket}" --delete --exclude "assets/*" --cache-control "no-store"

log "invalidating CloudFront ${distribution}"
aws cloudfront create-invalidation --distribution-id "$distribution" --paths "/index.html" "/config.js" "/" --query Invalidation.Id --output text
log "done: $(output SiteUrl)"
