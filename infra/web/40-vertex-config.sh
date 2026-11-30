#!/bin/sh
# Writes the product app's runtime config (window.__VERTEX_CONFIG__) from the container environment, so one
# image can be deployed to any domain. Refuses to start when a value is missing or unsafe.
set -eu

fail() {
  echo "vertex-config: $1" >&2
  exit 1
}

for name in STRATA_APP_URL FM_APP_URL API_BASE_URL AUTH_BASE_URL OIDC_CLIENT_ID; do
  eval "value=\${$name:-}"
  [ -n "$value" ] || fail "$name is required"
  # URLs and the client id only: letters, digits and URL punctuation (no quotes, spaces, < > or backslash).
  printf '%s' "$value" | grep -Eq '^[A-Za-z0-9._~:/?#@!$&()*+,;=%-]+$' || fail "$name contains characters that are not allowed"
done
for name in STRATA_APP_URL FM_APP_URL API_BASE_URL AUTH_BASE_URL; do
  eval "value=\${$name}"
  printf '%s' "$value" | grep -Eq '^https?://' || fail "$name must be an http(s) URL"
done
OIDC_REALM="${OIDC_REALM:-vertex}"
printf '%s' "$OIDC_REALM" | grep -Eq '^[A-Za-z0-9_-]+$' || fail "OIDC_REALM is invalid"

# scheme://host[:port] of a URL (CSP sources are origins here).
origin_of() { printf '%s' "$1" | sed -E 's|^(https?://[^/?]+).*$|\1|'; }
API_ORIGIN="$(origin_of "$API_BASE_URL")"
AUTH_ORIGIN="$(origin_of "$AUTH_BASE_URL")"
# Optional: the object-storage origin browsers upload documents to with the API's presigned PUT URL (in AWS
# https://s3.<region>.amazonaws.com). Without it the CSP blocks uploads whenever storage is not the API's origin.
STORAGE_ORIGIN="${STORAGE_ORIGIN:-}"
if [ -n "$STORAGE_ORIGIN" ]; then
  printf '%s' "$STORAGE_ORIGIN" | grep -Eq '^https?://[A-Za-z0-9.-]+(:[0-9]+)?$' || fail "STORAGE_ORIGIN must be an origin such as https://s3.ap-southeast-2.amazonaws.com"
fi
sed -e "s#@API_ORIGIN@#${API_ORIGIN}#g" -e "s#@AUTH_ORIGIN@#${AUTH_ORIGIN}#g" -e "s# @STORAGE_ORIGIN@#${STORAGE_ORIGIN:+ $STORAGE_ORIGIN}#g" /etc/nginx/vertex/default.conf.template > /etc/nginx/conf.d/default.conf

cat > /usr/share/nginx/html/config.js <<CONFIG
window.__VERTEX_CONFIG__ = {"apiBaseUrl":"${API_BASE_URL}","authBaseUrl":"${AUTH_BASE_URL}","oidcRealm":"${OIDC_REALM}","oidcClientId":"${OIDC_CLIENT_ID}","strataAppUrl":"${STRATA_APP_URL}","fmAppUrl":"${FM_APP_URL}"};
CONFIG
echo "vertex-config: wrote config.js for ${OIDC_CLIENT_ID} (API ${API_ORIGIN}, auth ${AUTH_ORIGIN})"
