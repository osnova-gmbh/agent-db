FROM node:22-bookworm-slim AS build
WORKDIR /workspace
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json tsconfig.base.json ./
COPY packages ./packages
COPY services ./services
COPY migrations ./migrations
COPY docs/release-manifest.json ./docs/release-manifest.json
RUN pnpm install --frozen-lockfile
RUN pnpm build
RUN pnpm --filter @agentdb/deployment deploy --prod --legacy /image

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production AGENTDB_ROOT=/app
COPY --from=build /image ./
COPY --from=build /workspace/migrations ./migrations
COPY --from=build /workspace/docs/release-manifest.json ./docs/release-manifest.json
RUN chmod 0555 /app/dist/bin.js && ln -s /app/dist/bin.js /usr/local/bin/agentdb
USER node
ENTRYPOINT ["agentdb"]
