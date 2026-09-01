FROM node:22-bookworm-slim AS build
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /workspace
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build && pnpm deploy --legacy --filter @agentdb/deployment --prod /opt/agentdb

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /opt/agentdb
COPY --from=build /opt/agentdb ./
COPY --from=build /workspace/migrations ./migrations
COPY --from=build /workspace/docs/release-manifest.json ./docs/release-manifest.json
ENV PATH=/opt/agentdb/node_modules/.bin:$PATH
ENTRYPOINT ["agentdb"]
