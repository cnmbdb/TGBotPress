FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages ./packages
RUN npm ci
COPY . .
RUN npm run build \
 && ./node_modules/.bin/esbuild src/worker/platform-worker.ts --bundle --platform=node --target=node22 --format=esm --packages=external --outfile=.output/worker.mjs \
 && ./node_modules/.bin/esbuild src/worker/monitor-wallet-worker.ts --bundle --platform=node --target=node22 --format=esm --packages=external --outfile=.output/monitor-wallet-worker.mjs \
 && npm prune --omit=dev \
 && rm -rf packages/plugin-groups node_modules/@tgbotpress/plugin-groups \
 && test -z "$(find .output -name plugin-groups -print -quit)" \
 && test ! -e node_modules/@vitejs/plugin-react \
 && test ! -e node_modules/typescript \
 && test ! -e node_modules/tsx

FROM node:22-bookworm-slim AS production
ARG BUILD_COMMIT=unknown
ARG BUILD_DATE=unknown
ENV GROUPS_NPM_ONLY=1 NODE_ENV=production PORT=8083 HOST=0.0.0.0 PLATFORM_PROCESS_MODE=all APP_BUILD_COMMIT=$BUILD_COMMIT APP_BUILD_DATE=$BUILD_DATE
ENV NPM_CONFIG_PRODUCTION=true
RUN apt-get update && apt-get install -y --no-install-recommends gosu tar gzip && rm -rf /var/lib/apt/lists/*
LABEL org.opencontainers.image.revision=$BUILD_COMMIT org.opencontainers.image.created=$BUILD_DATE
WORKDIR /app
COPY --from=build --chown=node:node /app/.output ./.output
COPY --from=build --chown=node:node /app/node_modules ./node_modules
# npm file: dependencies are links to these package directories.
COPY --from=build --chown=node:node /app/packages ./packages
COPY --from=build --chown=node:node /app/migrations ./migrations
COPY --from=build --chown=node:node /app/legacy ./legacy
COPY --from=build --chown=node:node /app/scripts/migrate-production.mjs ./scripts/migrate-production.mjs
COPY --from=build --chown=node:node /app/scripts/migration-readiness.mjs ./scripts/migration-readiness.mjs
COPY --from=build --chown=node:node /app/scripts/legacy-db-initializer.mjs ./scripts/legacy-db-initializer.mjs
COPY --chown=node:node scripts/groups-npm.mjs scripts/start.mjs scripts/process-supervisor.mjs scripts/webhook-proxy.mjs scripts/builtin-plugin-overrides.mjs scripts/builtin-plugin-storage.mjs scripts/builtin-plugin-contract.mjs scripts/builtin-plugin-migrations.mjs scripts/initialize-energy-plugin.mjs ./scripts/
COPY --chmod=644 scripts/builtin-plugin-storage.mjs /usr/local/lib/tgbotpress/builtin-plugin-storage.mjs
COPY --chmod=755 scripts/container-entrypoint.sh /usr/local/bin/tgbotpress-entrypoint
ENTRYPOINT ["/usr/local/bin/tgbotpress-entrypoint"]
EXPOSE 8083 8084
HEALTHCHECK --interval=15s --timeout=3s --start-period=30s --retries=3 CMD ["env", "-u", "NODE_OPTIONS", "-u", "NODE_PATH", "node", "-e", "fetch('http://127.0.0.1:8083/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "scripts/start.mjs"]

