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

The sole semantic authority is the pinned in-repository copy:

- [`docs/normative/agent.db -- full spec.md`](docs/normative/agent.db%20--%20full%20spec.md),
  version 1.1, consolidated 2026-08-25.

Its origin is
`C:\cogit\cogit-core\docs\proposals\012-agent-db\agent.db -- full spec.md`
at documentation commit `22f2d479`. `docs/normative-manifest.json` records the
origin and SHA-256 checksum, and `pnpm check:normative` verifies the local copy.

Slice A execution constraints live in `init-slice-a.md`.

The older `docs/normative/012-agent-db.md` and
`docs/normative/012-agent-db/01-07*.md` files remain only as historical
implementation and provenance inputs. They do not override the consolidated
specification.

Authority and Slice A traceability live in `docs/normative-index.md`. The exact
Stage 0 ten-role subset is pinned by `init-slice-a.md` and
`docs/db/role-matrix.json`. Factory plans that used `agentdb_deploy` or a merged
`agentdb_queue` are superseded.

## First run

Prerequisites: Node 22 (`>=22 <23`), pnpm 10.28.0, Docker Engine, and the
official PostgreSQL 17 image pin used by `infra/compose/`. Host Node 24
installs because `.npmrc` sets `engine-strict=false`; that is a local
tolerance, not a supported runtime.

`.nvmrc` selects Node.js 22. `pnpm check:versions` fails unless the running
Node.js major is 22 and the pinned PostgreSQL major is 17.

```text
pnpm install --frozen-lockfile
pnpm verify
```

`pnpm verify` is the only first-run command. It cleans generated outputs,
then runs format, lint, role/scope checks, typecheck, build, the real
Docker PostgreSQL 17 and pg-boss spike tests, import smoke, and
clean-build, and it fails if `git status` is dirty afterward.

The executable models in `packages/contracts/src/models.ts` own the committed
JSON Schemas, smallest fixtures, and OpenAPI document. Regenerate them with
`pnpm --filter @agentdb/contracts generate`; verify them without writing files
with `pnpm --filter @agentdb/contracts check:generated`.

Representative success line:

```illustrative
pristine verification ok
```

`@agentdb/api` and `@agentdb/coordinator` are database-connected services with
operational HTTP probes.
After `pnpm build`, `pnpm --filter @agentdb/api start` (or coordinator)
prints one JSON startup line, stays running until a stop request, then
prints one JSON shutdown line and exits 0. Each opens separate, role-scoped
`core` and `pgboss` pools, then starts its probe listener before reporting
startup. The listeners serve `GET /health`, `GET /ready`, and `GET /version`;
readiness checks both pools with `SELECT 1` and returns 503 while either is
unavailable.

Connections default to `127.0.0.1:55432/agentdb`; override them with
`AGENTDB_PG_HOST`, `POSTGRES_HOST_PORT`, and `POSTGRES_DB`. Startup requires
the two service-specific `AGENTDB_PASSWORD_<role_name>` variables. The API also
requires `AGENTDB_API_PROBE_PORT`; the coordinator requires
`AGENTDB_COORDINATOR_PROBE_PORT`.

```json
{"event":"startup","service":"api","state":"running","serving":false}
{"event":"shutdown","service":"api","state":"stopped","serving":false}
```

Stop behavior: a real console Ctrl+C delivers SIGINT. On Windows, a hidden
child spawned with `shell:false` does not receive SIGINT, so tests and
automation send the IPC control message `shutdown` (same `stop()` path).
Do not assume POSIX SIGTERM semantics.

Local PostgreSQL 17 (placeholders only, no roles or migrations):

```text
node scripts/compose.mjs up
node scripts/compose.mjs query "select version(), current_database(), current_user"
node scripts/compose.mjs reset
```

If the host `pnpm` binary is Node 24 while `engines` asks for Node 22,
every script prints `Unsupported engine: wanted: {"node":">=22 <23"}`.
That warning is expected under `.npmrc` `engine-strict=false`.

If `dist/` and `*.tsbuildinfo` disagree, `pnpm verify` starts with
`pnpm clean`. Individual scripts (`compose`, `pgboss:spike`,
`verify:clean-build`) remain available; they are not the first-run path.

## Workspace

The thirteen logical AgentDb boundaries each expose `format-check`, `lint`, and
`type-check` package scripts. Run one boundary independently with, for example,
`pnpm --filter @agentdb/application format-check` (or `lint` / `type-check`).

Workspace-wide quality and architecture checks are independently runnable:

```illustrative
pnpm format-check
pnpm lint
pnpm type-check
pnpm check:exports
pnpm check:dependencies
pnpm check:source-boundaries
pnpm check:architecture-fixtures
```

The export check builds first so every declared entry can be resolved to its
public `dist` file. Dependency checks consume
`tests/architecture/package-graph.json`; source checks protect core-table DML
locations and prevent pg-boss types from leaking into public contracts.

Foundation packages outside the thirteen-boundary graph are
`@agentdb/db-core`, `@agentdb/platform-runtime`, and `@agentdb/queue-boundary`.
Process shells remain `@agentdb/api` and `@agentdb/coordinator` (SIGINT/SIGTERM;
scoped pools and operational probes, no migrations).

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

This repository is assembling Slice A. The current checkout is a workspace
plus local PostgreSQL 17 Compose, role/scope gates, and API/coordinator
services with scoped pools and health, readiness, and version probes.
It is not Slice A complete and does not yet ship migrations or application
HTTP routes. Do not implement Slice B or later here yet.
