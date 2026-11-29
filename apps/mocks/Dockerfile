# Mock external providers (bank, payments, collections, resident app, SMS, LLM): DEMO AND STAGING ONLY.
# Real providers are open decisions (D-07, D-08, D-09, D-15); until they are chosen, a demo deployment points the API
# at this service and sets ALLOW_MOCK_PROVIDERS=true. Never deploy it to a real production environment.
#   docker build -f apps/mocks/Dockerfile -t vertex-mocks .
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY . .
# The mocks run their TypeScript with tsx (apps/mocks/package.json "start"), so tsx stays in the deployed bundle.
RUN pnpm install --frozen-lockfile --filter "@vertex/mocks..." \
 && pnpm --filter @vertex/mocks deploy --legacy /out \
 && cp -r apps/mocks/src /out/

FROM node:22-alpine
ENV NODE_ENV=production MOCKS_PORT=4010
WORKDIR /app
COPY --from=build --chown=node:node /out /app
USER node
EXPOSE 4010
HEALTHCHECK --interval=10s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:4010/health || exit 1
CMD ["node_modules/.bin/tsx", "src/main.ts"]
