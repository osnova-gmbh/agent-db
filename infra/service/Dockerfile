# syntax=docker/dockerfile:1
# node:24.23.0-bookworm-slim, linux/amd64; verified December 9, 2026.
# Keep both stages on the same immutable official Node 24 image (ML-DSA receipts need 24.6+).

FROM node@sha256:8e12e31d005d7c14673383bdc64449a483168ec397230792c493fce5c28013e8 AS build
WORKDIR /src
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json tsconfig.json ./
COPY packages packages
COPY services services
COPY migrations migrations
COPY docs/release-manifest.json docs/release-manifest.json
# Optional build-only CA for TLS-intercepting proxies; never copied into a layer.
RUN --mount=type=secret,id=proxy_ca \
    if [ -f /run/secrets/proxy_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca; fi; \
    pnpm install --frozen-lockfile
RUN pnpm --filter @agentdb/agentdb... build

FROM node@sha256:8e12e31d005d7c14673383bdc64449a483168ec397230792c493fce5c28013e8 AS runtime
RUN set -eu; \
    apt-get update; \
    apt-get upgrade -y; \
    rm -rf /var/lib/apt/lists/* /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack; \
    rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
      /usr/local/bin/pnpm /usr/local/bin/pnpx /usr/local/bin/yarn /usr/local/bin/yarnpkg
RUN useradd --system --uid 10001 --gid node --home-dir /app agentdb
# Filesystem artifact root. An empty named volume mounted here inherits this owner and mode.
RUN install -d -o agentdb -g node -m 0700 /var/lib/agentdb/artifacts /var/lib/agentdb/control
WORKDIR /app
COPY --from=build --chown=agentdb:node /src/node_modules ./node_modules
COPY --from=build --chown=agentdb:node /src/packages ./packages
COPY --from=build --chown=agentdb:node /src/services ./services
COPY --from=build --chown=agentdb:node /src/migrations ./migrations
COPY --from=build --chown=agentdb:node /src/docs/release-manifest.json ./docs/release-manifest.json
COPY --from=build --chown=agentdb:node /src/package.json ./package.json
COPY --from=build --chown=agentdb:node /src/pnpm-workspace.yaml ./pnpm-workspace.yaml
# Backend migration tool, used when an install moves artifacts between filesystem and S3.
COPY --chown=agentdb:node scripts/artifact-migrate.mjs ./scripts/artifact-migrate.mjs
USER agentdb
ENTRYPOINT ["node", "services/agentdb/dist/bin.js"]
