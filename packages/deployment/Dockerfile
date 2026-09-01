FROM node:22-bookworm-slim AS build
WORKDIR /workspace
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json tsconfig.base.json ./
COPY packages ./packages
COPY services ./services
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @agentdb/deployment build
RUN pnpm --filter @agentdb/deployment deploy --legacy --prod /opt/agentdb

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /opt/agentdb
COPY --from=build /opt/agentdb ./
COPY migrations ./migrations
COPY docs/release-manifest.json ./docs/release-manifest.json
RUN chmod 755 dist/bin.js
USER node
ENTRYPOINT ["/opt/agentdb/dist/bin.js"]
