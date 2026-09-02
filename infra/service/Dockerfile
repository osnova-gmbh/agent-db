FROM node:22-bookworm-slim AS build
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
WORKDIR /opt/agentdb
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /opt/agentdb
COPY --from=build --chown=node:node /opt/agentdb /opt/agentdb
RUN chmod 755 packages/deployment/dist/cli.js \
  && ln -s /opt/agentdb/packages/deployment/dist/cli.js /usr/local/bin/agentdb
USER node
ENTRYPOINT ["agentdb"]
