# The API and the web app in one image, so the app can move to any EU host. Both stages use
# node:26-alpine, pinned by the digest of its multi-arch index (Renovate updates the digest).

# Build: installs the workspace, builds it and deploys the API with its production dependencies.
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS build
WORKDIR /repo
# The root `prepare` script runs `vp config`; the image needs no Git hooks (as in ci.yml).
ENV VP_GIT_HOOKS=0
# Node 26 ships no Corepack, so npm installs the pnpm that `packageManager` names. pnpm needs no
# install script: it finds its platform binary when it runs.
COPY package.json ./
RUN npm install --global --ignore-scripts --no-audit --no-fund --no-update-notifier \
	"$(node -p "require('./package.json').packageManager")"
COPY . .
RUN pnpm install --frozen-lockfile
# The API build (`pnpm run gen`) bakes the version into `apps/api/src/version.ts`.
ARG APP_VERSION=dev
ENV APP_VERSION=${APP_VERSION}
RUN pnpm run build
RUN pnpm deploy --filter @wegweiser/api --prod /out/api

# Runtime: the deployed API (`dist/`, `drizzle/`, production dependencies) and the web build.
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
ENV NODE_ENV=production PORT=8080 WEB_DIST_DIR=/app/web FILE_STORAGE_DIR=/app/files
WORKDIR /app/api
COPY --from=build /out/api ./
COPY --from=build /repo/apps/web/dist/web/browser /app/web
# The uploaded files. A new named volume mounted here takes over this owner; a bind mount or an
# existing volume of root keeps its own, so make it writable for the user `node` (uid 1000).
RUN mkdir /app/files && chown node:node /app/files
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=2s \
	CMD node -e "fetch('http://localhost:8080/api/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
# A single instance migrates before it starts; Vercel migrates in the deploy workflow instead.
# `exec` makes Node the main process, so `docker stop` reaches the app's shutdown hooks.
CMD ["sh", "-c", "node dist/db/migrate.js && exec node dist/main.js"]
