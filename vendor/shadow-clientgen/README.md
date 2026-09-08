# Shadow standard client generators (WS6-T01)

Vendored generator machinery ported read-only from Cogit Sprint 014 provisional
clients. Source references (do not edit Cogit copies):

- `cogit-core/packages/agentdb-client-python/openapi-generator.yaml`
- `cogit-core/packages/agentdb-client-python/templates/`
- `cogit-core/scripts/generate-ts-client.mjs`
- `cogit-core/packages/agentdb-client-ts/src/runtime.ts`

AgentDb shadow generation uses **only** committed `docs/openapi.json` as input and
writes to `.shadow-clientgen/` (never `packages/sdk` or `clients/python`).

Canonical target names: `agentdb-client` / `agentdb_client`, `@agentdb/sdk`.
