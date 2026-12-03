# Shared platform image (docs/13-devops/DEPLOYMENT.md: vertex-api, non-root; runs `api` or `worker` by ROLE).
# Serves both product apps; it is redeployed only when the shared platform changes, not for a Strata- or
# FM-app-only change.
#   docker build -f apps/api/Dockerfile -t vertex-api .
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile --filter "@vertex/api..." \
 && pnpm --filter "@vertex/api..." run build \
 && pnpm --filter @vertex/api deploy --prod --legacy /out \
 && cp -r apps/api/dist apps/api/migrations apps/api/scripts /out/
# AWS RDS only: node-postgres treats sslmode=require as verify-full, so the tasks must trust the RDS certificate
# authority. The AWS deploy build passes the official bundle URL (and its SHA-256); the task then sets
# NODE_EXTRA_CA_CERTS=/app/rds-ca.pem. Local and GHCR builds leave it empty and ship no bundle.
ARG RDS_CA_BUNDLE_URL=
ARG RDS_CA_BUNDLE_SHA256=
RUN if [ -n "$RDS_CA_BUNDLE_URL" ]; then \
      wget -q -O /out/rds-ca.pem "$RDS_CA_BUNDLE_URL" && grep -q "BEGIN CERTIFICATE" /out/rds-ca.pem \
      && { [ -z "$RDS_CA_BUNDLE_SHA256" ] || echo "$RDS_CA_BUNDLE_SHA256  /out/rds-ca.pem" | sha256sum -c -; }; \
    fi

FROM node:22-alpine
ENV NODE_ENV=production ROLE=api
# The base image can lag Alpine security fixes (FIX-13: libcrypto3/libssl3 CVE-2026-124709, fixed in 3.5.9-r2, while
# node:22-alpine still shipped 3.5.9-r0). Upgrade OpenSSL from the Alpine repo so Trivy's HIGH gate sees the patched build.
# DEMO-01: busybox / busybox-binsh / ssl_client CVE-2026-140044 (HIGH), fixed in 1.37.0-r32, same lag.
RUN apk upgrade --no-cache libcrypto3 libssl3 busybox busybox-binsh ssl_client
# The tasks run `node` only (API, worker, migrate, bootstrap, seed). The base image's npm, npx, corepack and yarn are
# never used at run time and carried most of the image's HIGH findings (FIX-04 Trivy baseline), so they are removed.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx       /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-*
WORKDIR /app
COPY --from=build --chown=node:node /out /app
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:3000/healthz || [ "$ROLE" = worker ]
CMD ["sh", "-c", "if [ \"$ROLE\" = worker ]; then exec node dist/worker.js; else exec node dist/main.js; fi"]
