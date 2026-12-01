#!/usr/bin/env bash
# Post-deploy smoke test of a deployed Vertex environment over its public URLs (no credentials needed).
#   infra/aws/smoke.sh <domain> [platform|strata|fm|all]
# Exits non-zero on the first failed check, printing what failed. What it proves: the load balancer routes each
# host, TLS works, the API is up and ready (Postgres + Redis), authentication is enforced on the API, Keycloak serves
# the vertex realm with the right issuer, its admin console is not public, CORS admits only the product origins,
# and each web app serves its own runtime config and CSP. What it does NOT prove: sign-in, MFA, tenant isolation,
# uploads, email, or AI (see the test matrix in docs/13-devops/AWS_DEPLOYMENT.md).
set -uo pipefail

domain="${1:?domain, e.g. staging.example.com}"
scope="${2:-all}"
fails=0
pass() { printf 'PASS  %s\n' "$1"; }
fail() { printf 'FAIL  %s\n' "$1"; fails=$((fails + 1)); }
check() { if eval "$2"; then pass "$1"; else fail "$1"; fi; }
status() { curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$@"; }
body() { curl -fsS --max-time 15 "$@"; }

if [ "$scope" = all ] || [ "$scope" = platform ]; then
  api="https://api.$domain"
  auth="https://auth.$domain"
  for _ in $(seq 1 30); do [ "$(status "$api/healthz")" = 200 ] && break; sleep 5; done
  check "api liveness $api/healthz" '[ "$(status "$api/healthz")" = 200 ]'
  check "api readiness (postgres + redis)" 'body "$api/readyz" | grep -q "\"status\":\"ready\""'
  check "api refuses an anonymous request (401)" '[ "$(status "$api/api/v1/me")" = 401 ]'
  check "api CORS admits https://strata.$domain" 'curl -s -o /dev/null -D - -X OPTIONS -H "Origin: https://strata.$domain" -H "Access-Control-Request-Method: GET" "$api/api/v1/me" | grep -qi "access-control-allow-origin: https://strata.$domain"'
  check "api CORS ignores an unknown origin" '! curl -s -o /dev/null -D - -X OPTIONS -H "Origin: https://not-vertex.example" -H "Access-Control-Request-Method: GET" "$api/api/v1/me" | grep -qi "access-control-allow-origin"'
  check "http is redirected to https" 'case "$(status "http://api.$domain/healthz")" in 301|308) true;; *) false;; esac'
  check "keycloak realm vertex, issuer $auth/realms/vertex" 'body "$auth/realms/vertex/.well-known/openid-configuration" | grep -q "\"issuer\":\"$auth/realms/vertex\""'
  if [ "${SMOKE_FROM_ADMIN_RANGE:-0}" != 1 ]; then
    check "keycloak admin console is not public (403)" '[ "$(status "$auth/admin/master/console/")" = 403 ]'
  fi
fi

for product in strata fm; do
  [ "$scope" = all ] || [ "$scope" = "$product" ] || continue
  web="https://$product.$domain"
  for _ in $(seq 1 30); do [ "$(status "$web/healthz")" = 200 ] && break; sleep 5; done
  check "$product web liveness" '[ "$(status "$web/healthz")" = 200 ]'
  check "$product config.js names client vertex-$product and the API" 'body "$web/config.js" | grep -q "\"apiBaseUrl\":\"https://api.$domain/api/v1\"" && body "$web/config.js" | grep -q "\"oidcClientId\":\"vertex-$product\""'
  # Any root element counts: the supplied frontends (apps/*-frontend) render <div id="root" class="h-full">.
  check "$product deep link serves the app shell" 'body "$web/some/deep/link" | grep -q "<div id=\"root\"[ >]"'
  check "$product CSP allows only the API, auth and storage origins" 'curl -fsSI --max-time 15 "$web/" | grep -i "content-security-policy" | grep -q "connect-src '"'"'self'"'"' https://api.$domain https://auth.$domain https://s3\."'
done

echo
if [ "$fails" -gt 0 ]; then echo "smoke: $fails check(s) failed"; exit 1; fi
echo "smoke: all checks passed for $scope on $domain"
