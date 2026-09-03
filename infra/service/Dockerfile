# node:22.18.0-bookworm-slim@sha256:0d130e2ee18e88e1561375276daced6bff032539200173f2daf48c2e33f38ff5
# (docker.io/library/node:22.18.0-bookworm-slim, amd64). Do not float the base tag.

FROM node@sha256:0d130e2ee18e88e1561375276daced6bff032539200173f2daf48c2e33f38ff5 AS build
WORKDIR /src
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json tsconfig.json ./
COPY packages packages
COPY services services
COPY migrations migrations
COPY docs/release-manifest.json docs/release-manifest.json
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @agentdb/agentdb... build

FROM node@sha256:0d130e2ee18e88e1561375276daced6bff032539200173f2daf48c2e33f38ff5 AS runtime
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
