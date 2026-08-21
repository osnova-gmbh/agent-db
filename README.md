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

Prerequisites: Node 22 (`>=22 <23`), pnpm 10.28.0, Docker Engine, and the
official PostgreSQL 17 image pin used by `infra/compose/`. Host Node 24
installs because `.npmrc` sets `engine-strict=false`; that is a local
tolerance, not a supported runtime.

```text
pnpm install --frozen-lockfile
pnpm verify
```

`pnpm verify` is the only first-run command. It cleans generated outputs,
then runs format, lint, role/scope checks, typecheck, build, the real
Docker PostgreSQL 17 and pg-boss spike tests, import smoke, and
clean-build, and it fails if `git status` is dirty afterward.

Representative success line:

```text
pristine verification ok
```

`@agentdb/api` and `@agentdb/coordinator` are non-serving process shells.
After `pnpm build`, `pnpm --filter @agentdb/api start` (or coordinator)
prints one JSON startup line, stays running until SIGINT/SIGTERM, then
prints one JSON shutdown line and exits 0. They do not accept HTTP,
open database pools, or advertise readiness.

If `dist/` and `*.tsbuildinfo` disagree, `pnpm verify` starts with
`pnpm clean`. Individual scripts (`compose`, `pgboss:spike`,
`verify:clean-build`) remain available; they are not the first-run path.

## Workspace

Packages: `@agentdb/db-core`, `@agentdb/platform-runtime`,
`@agentdb/queue-boundary`. Process shells: `@agentdb/api`,
`@agentdb/coordinator` (SIGINT/SIGTERM; no HTTP, pools, or migrations).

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

This repository is still assembling Slice A. The current checkout is a
workspace plus local PostgreSQL 17 Compose, role/scope gates, and
non-serving API/coordinator shells. It is not Slice A complete and does
not yet ship migrations, pools, probes, HTTP routes, or a release
manifest. Do not implement Slice B or later here yet.
