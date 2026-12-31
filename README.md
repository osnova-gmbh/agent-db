# agent.db

PostgreSQL-backed coordination service for durable agent work.

## Product name vs repository name

- Product: `agent.db`
- Directory and repository: `agent-db`

## Implementation authority

[`docs/agentdb-build-spec.md`](docs/agentdb-build-spec.md) is the active
implementation specification. It controls release scope, delivery order, and
the locked product decisions.

The pinned
[`Specification 1.1`](docs/normative/agent.db%20--%20full%20spec.md) remains
background and adjudicates product meaning only when the active build
specification is silent. It does not add release scope. Its origin and checksum
remain in `docs/normative-manifest.json`; `pnpm check:spec-provenance` verifies
that historical copy.

Sprint plans, Factory instructions, Slice A documents, and split Proposal 012
files are archived provenance. They do not define current implementation work.
See [`docs/normative-index.md`](docs/normative-index.md) for database roles, modules and policies.
See [Operations](docs/operations.md) for deployment and recovery and
[Integration](docs/integration.md) for clients and workers.

Product CI runs unit, contract, architecture, database, object-store, backup and
end-to-end suites. Its `validate` check requires every suite and the dependency
audit to succeed. The audit checks the locked dependencies at severity `low`
and above in an isolated, pinned Node container, with installation hooks disabled
and registry errors treated as failures. Obsolete Factory controllers, prompts,
configuration and the duplicate PR-validation workflow have been retired from
the active tree. Their history remains available in Git.

The lint-tool dependency override pins `minimatch` to `11.0.31` for
`@typescript-eslint/typescript-estree` to address the published glob-pattern
amplification advisories
([GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249),
[GHSA-p9q2-3w37-w9wr](https://github.com/advisories/GHSA-p9q2-3w37-w9wr)).

Release security notes, deferred core migration items, and the static hook-gate
guardrail boundary are recorded in
[`docs/normative-index.md#release-security`](docs/normative-index.md#release-security) and
[`packages/hook-compiler/README.md`](packages/hook-compiler/README.md).

## First run

Prerequisites: Node 24.6 or later within 24 (`>=24.6 <25`), pnpm 10.28.0, Docker Engine, and the
repository-owned PostgreSQL 17 image built by `infra/compose/` from its pinned
official base. Host Node 24
installs because `.npmrc` sets `engine-strict=false`; that is a local
tolerance, not a supported runtime.

`.nvmrc` selects Node.js 24 (24.6 or later: ML-DSA delivery receipts need it). `pnpm check:versions` fails unless the running
Node.js major is 24 (24.6 or later) and the pinned PostgreSQL major is 17.

```text
pnpm install --frozen-lockfile
pnpm verify
```

`pnpm verify` runs the complete gate manifest: generated-output cleanup,
format, lint, provenance, role/scope checks, typecheck, build, real Docker
PostgreSQL 17 and pg-boss tests, import smoke, and clean-build. It snapshots
the initial tracked and untracked Git state and fails only if validation changes
that state. Existing local changes are allowed.

`pnpm verify:pristine` runs the same gates but first requires a clean worktree.
Use it for clean release and CI validation.

Verification reports are written to `.verification/gate-report.json`.

Representative success line:

```illustrative
verification ok
```

`@agentdb/api` and `@agentdb/coordinator` are database-connected services with
operational HTTP probes.
After `pnpm build`, `pnpm --filter @agentdb/api start` (or coordinator)
prints one JSON startup line, stays running until a stop request, then
prints one JSON shutdown line and exits 0. Each opens separate, role-scoped
`core` and `pgboss` pools, then starts its probe listener before reporting
startup. The listeners serve `GET /health`, `GET /ready`, and `GET /version`;
`/version` returns exactly the six release compatibility surfaces. Readiness
checks both pools and validates every required component row against the release
manifest; it returns 503 when a pool or compatibility surface is unavailable.

Connections default to `127.0.0.1:55432/agentdb`; override them with
`AGENTDB_PG_HOST`, `POSTGRES_HOST_PORT`, and `POSTGRES_DB`. Startup requires
the two service-specific `AGENTDB_PASSWORD_<role_name>` variables. The API also
requires `AGENTDB_API_PROBE_PORT`; the coordinator requires
`AGENTDB_COORDINATOR_PROBE_PORT`.

Tenant deletion receipts (`docs/operations.md#tenant-purge`) are signed by the
coordinator with ML-DSA-65. Set `AGENTDB_TENANT_PURGE_RECEIPT_KID` (the key id
written into each receipt) and `AGENTDB_TENANT_PURGE_RECEIPT_KEY_FILE` (path to
the PKCS#8 PEM private key) together; setting only one stops the coordinator at
startup. Without both, tenant purges run up to the `finishing` phase and wait
there until a key is configured.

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

Focused image and fresh-volume validation:

```illustrative
pnpm exec vitest run --project postgres tests/workspace/compose-foundation.postgres.test.ts
```

`up` builds the repository image. The focused test inspects that image and
checks clean-volume initialization, PostgreSQL 17, external SQL application,
and fresh-volume isolation.

If the host `pnpm` binary runs on another Node major than `engines` asks for,
every script prints `Unsupported engine: wanted: {"node":">=24.6 <25"}`.
That warning is expected under `.npmrc` `engine-strict=false`.

If `dist/` and `*.tsbuildinfo` disagree, `pnpm verify` starts with
`pnpm clean`. Individual scripts (`compose`, `pgboss:spike`,
`verify:clean-build`) remain available; they are not the first-run path.

For a disposable local deployment that accepts real agent work, use the
[local end-to-end workflow](docs/operations.md#local-evaluation).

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

1. PostgreSQL 17 and Node.js 24 are the supported foundation.
2. The protected application schema is `core`.
3. pg-boss is transport, never canonical work or case state.
4. Runtime processes perform no DDL and receive no protected-table DML.
5. API and coordinator use separate role-scoped core and queue pools.
6. AgentDb has exactly six release compatibility surfaces: product, schema,
   API, queue, OpenAPI, and SDK.
7. Public contracts use camelCase JSON and are generated from one source.
8. Factory automation and sprint scheduling are not product development.
