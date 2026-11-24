# One image per product web app, built from this shared Dockerfile (no per-app copy):
#   docker build -f infra/web/Dockerfile --build-arg APP=vertex-strata --build-arg PKG=@vertex/strata-app -t vertex-strata-web .
#   docker build -f infra/web/Dockerfile --build-arg APP=vertex-fm     --build-arg PKG=@vertex/fm-app     -t vertex-fm-web .
# The image holds only static files. Its domain, API, identity provider and OIDC client come from the container
# environment at start (apps/<app>/deploy/app.env.example), so the same image deploys to any domain.
FROM node:22-alpine AS build
ARG APP
ARG PKG
RUN test -n "$APP" && test -n "$PKG" && corepack enable
WORKDIR /repo
COPY . .
# Only this app and the workspace packages it depends on are installed and built.
RUN pnpm install --frozen-lockfile --filter "${PKG}..." \
 && pnpm --filter "${PKG}" run build \
 && rm -f "apps/${APP}/dist/config.js"

FROM nginx:1.27-alpine
ARG APP
COPY --from=build /repo/apps/${APP}/dist /usr/share/nginx/html
COPY infra/web/nginx.conf.template /etc/nginx/vertex/default.conf.template
COPY --chmod=755 infra/web/40-vertex-config.sh /docker-entrypoint.d/40-vertex-config.sh
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1/healthz || exit 1
