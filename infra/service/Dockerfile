# node:22.23.3-bookworm-slim, linux/amd64; verified October 1, 2026.
# Keep both stages on the same immutable official Node 22 image.

FROM node@sha256:25330af3531fb5e23318554a0aa911125b6e91b1b777edf7655501d207c067a2 AS build
WORKDIR /src
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json tsconfig.json ./
COPY packages packages
COPY services services
COPY migrations migrations
COPY docs/release-manifest.json docs/release-manifest.json
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @agentdb/agentdb... build

FROM node@sha256:25330af3531fb5e23318554a0aa911125b6e91b1b777edf7655501d207c067a2 AS runtime
RUN set -eu; \
    apt-get update; \
    apt-get upgrade -y; \
    rm -rf /var/lib/apt/lists/* /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack; \
    rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
      /usr/local/bin/pnpm /usr/local/bin/pnpx /usr/local/bin/yarn /usr/local/bin/yarnpkg
RUN useradd --system --uid 10001 --gid node --home-dir /app agentdb
WORKDIR /app
COPY --from=build --chown=agentdb:node /src/node_modules ./node_modules
COPY --from=build --chown=agentdb:node /src/packages ./packages
COPY --from=build --chown=agentdb:node /src/services ./services
COPY --from=build --chown=agentdb:node /src/migrations ./migrations
COPY --from=build --chown=agentdb:node /src/docs/release-manifest.json ./docs/release-manifest.json
COPY --from=build --chown=agentdb:node /src/package.json ./package.json
COPY --from=build --chown=agentdb:node /src/pnpm-workspace.yaml ./pnpm-workspace.yaml
USER agentdb
ENTRYPOINT ["node", "services/agentdb/dist/bin.js"]
