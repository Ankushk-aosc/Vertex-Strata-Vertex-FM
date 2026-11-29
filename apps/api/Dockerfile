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

FROM node:22-alpine
ENV NODE_ENV=production ROLE=api NODE_EXTRA_CA_CERTS=/app/rds-ca.pem
WORKDIR /app
COPY --from=build --chown=node:node /out /app
ADD --chmod=644 https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem /app/rds-ca.pem
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:3000/healthz || [ "$ROLE" = worker ]
CMD ["sh", "-c", "if [ \"$ROLE\" = worker ]; then exec node dist/worker.js; else exec node dist/main.js; fi"]
