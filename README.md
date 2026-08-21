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

Slice A traceability lives in `docs/normative-index.md`. The exact ten-role
contract is `docs/db/role-matrix.json`. Factory plans that used
`agentdb_deploy` or a merged `agentdb_queue` are superseded.

## First run

This checkout is a Node 22 (`>=22 <23`) pnpm workspace. Host Node 24 will
install because `.npmrc` sets `engine-strict=false`; that is a local
tolerance, not a supported runtime.

Local PostgreSQL 17 Compose lives in `infra/compose/` and is driven by
`node scripts/compose.mjs` (`config`, `up`, `query`, `reset`). The later
pg-boss task can wire `pnpm compose` to that driver. This profile does
not create roles, migrations, or runtime service containers.
`pnpm start` on `@agentdb/api` or `@agentdb/coordinator` only works after
`pnpm build`. Those packages have no `bin` shims, so a clean install does
not warn about missing `dist/` entrypoints. Build failures stay visible:
`pnpm test` runs `tsc -b` first.

If `dist/` and `*.tsbuildinfo` disagree, run `pnpm clean` then `pnpm build`.
`pnpm verify:clean-build` proves a clean emit and a second incremental
`tsc -b`. `pnpm import-smoke` loads compiled public exports through the
workspace-tests package.

```text
pnpm install --frozen-lockfile
pnpm clean
pnpm build
pnpm typecheck
pnpm format:check
pnpm lint
pnpm check:scope
pnpm test
pnpm import-smoke
```

`pnpm check:scope` reuses `scripts/check-role-contract.mjs` and also blocks
`/query`, `cogit_rt_*`, `cogit_saas`, secret files/literals, semantic queue
exports, and package-to-service or package-internal imports. CI is
`.github/workflows/ci.yml`.

## Workspace

Packages: `@agentdb/db-core`, `@agentdb/platform-runtime`,
`@agentdb/queue-boundary`. Process shells: `@agentdb/api`,
`@agentdb/coordinator` (SIGTERM only; no readiness, routes, or migrations).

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
