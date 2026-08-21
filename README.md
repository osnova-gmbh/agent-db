# agent.db

Standalone implementation of Cogit Proposal 012: the one durable agent-platform
database and coordination product used by Cogit agents in local and hosted
deployments.

This first run is a local repository at `C:\ai\_experiments\agent-db`. After
Slice A passes and a remote exists, it can be pinned in `cogit-core` as the
`agent-db/` submodule. Do not treat this directory as a Cogit submodule yet.

## Product name vs repository name

- Product: `agent.db`
- Directory and repository: `agent-db`

## Normative specification

Factory and coding agents must read the complete set. Do not replace these
files with a summary:

- `C:\cogit\cogit-core\docs\proposals\012-agent-db.md`
- `C:\cogit\cogit-core\docs\proposals\012-agent-db\01-research-and-current-state.md`
- `C:\cogit\cogit-core\docs\proposals\012-agent-db\02-architecture.md`
- `C:\cogit\cogit-core\docs\proposals\012-agent-db\03-schema.md`
- `C:\cogit\cogit-core\docs\proposals\012-agent-db\04-database-contracts-and-security.md`
- `C:\cogit\cogit-core\docs\proposals\012-agent-db\05-coordination-and-long-running-cases.md`
- `C:\cogit\cogit-core\docs\proposals\012-agent-db\06-compatibility-and-migration.md`
- `C:\cogit\cogit-core\docs\proposals\012-agent-db\07-packaging-and-roadmap.md`

Slice A execution constraints live in `init-slice-a.md`.

Readable in-repo copies (same bytes as the paths above) live under
`docs/normative/`. Use them when the cogit-core tree is outside the
sandbox. They do not replace the normative originals.

## Workspace

Node 22 + pnpm workspaces. Packages: `@agentdb/db-core`,
`@agentdb/platform-runtime`, `@agentdb/queue-boundary`. Process shells:
`@agentdb/api`, `@agentdb/coordinator` (SIGTERM only in this commit; no
readiness, routes, or migrations yet).

```text
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm test
```

## Locked decisions

1. AgentDb is the only durable agent-platform database.
2. The protected platform schema is `core`.
3. There is no production `cogit_rt_*` database.
4. There is no permanent `cogit_saas` schema.
5. pg-boss is transport, not semantic work state.
6. Agents receive AgentDb API credentials, never PostgreSQL credentials.
7. Tenant modules cannot alter `core` and every object uses its immutable
   `mod_<id>__` prefix.
8. Model queries are durable asynchronous work; synchronous `/query` is
   retired.

## Current slice

Slice A only: repository layout, PostgreSQL 17, immutable migrations,
roles, core bootstrap tables, pg-boss integration boundary, API and
coordinator shells, dual connection pools, probes, release manifest,
OpenAPI v1 skeleton, local Compose, and the Slice A contract/security
gates. Do not implement Slice B or later in this repository yet.
