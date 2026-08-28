FROM node:22-bookworm-slim AS build
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /workspace
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm build
RUN pnpm deploy --filter @agentdb/deployment --prod --legacy /image

FROM node:22-bookworm-slim AS service
WORKDIR /app
COPY --from=build /image/ ./
COPY --from=build /workspace/migrations/core /app/migrations/core
COPY --from=build /workspace/docs/release-manifest.json /app/docs/release-manifest.json
RUN chmod +x /app/dist/cli.js && ln -s /app/dist/cli.js /usr/local/bin/agentdb
USER node
ENTRYPOINT ["agentdb"]
