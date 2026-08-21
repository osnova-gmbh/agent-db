# pg-boss transport boundary (Slice A spike)

This is an isolated compatibility spike. It is not production role
provisioning and it does not define AgentDb queue semantics.

## Pinned package

- npm package: `pg-boss@12.27.0` on `@agentdb/queue-boundary`
- Source of truth: installed `packages/queue-boundary/node_modules/pg-boss`
- Schema version in that package's `package.json#pgboss.schema`: **37**
- Default schema name: `pgboss`

## Exact API used (from installed `dist/index.d.ts` / `dist/types.d.ts`)

Constructor (`ConstructorOptions` / `MaintenanceOptions`):

- `host`, `port`, `database`, `user`, `password`, `schema`
- `migrate` (boolean) — `start()` creates/migrates schema objects when true
- `createSchema` (boolean)
- `supervise` / `schedule` — both false in this spike

Instance methods used:

- `start()`, `stop()`, `schemaVersion()`, `isInstalled()`

Static helpers available but not required by the spike:

- `getConstructionPlans(schema)`
- `getMigrationPlans(schema, version)`

Public `@agentdb/queue-boundary` exports must stay transport/version/lifecycle
only. `send`, `fetch`, `complete`, `work`, `dispatch`, `attempt`, and `query`
are forbidden on the package export surface. Install-only wiring lives in
`scripts/pgboss-spike.mjs`, not in runtime exports.

## Fixture identities (not the ten production roles)

| Spike login                 | Purpose                                       |
| --------------------------- | --------------------------------------------- |
| `spike_only_pgboss_owner`   | Disposable install/migrator owner of `pgboss` |
| `spike_only_pgboss_runtime` | Disposable runtime login with DML, no CREATE  |

These names are intentionally not `agentdb_*`. Later normative provisioning
uses `agentdb_queue_owner` / `agentdb_queue_migrator` / runtime queue roles.

## Evidence the spike records

1. Catalog-before: `pg_namespace` has no `pgboss` schema before the owner
   installs it — the spike (not a pre-existing object) created it.
2. Owner `start({ migrate: true })` on the digest-pinned PostgreSQL 17 profile.
3. Catalog-after: `pg_namespace` / `pg_class` owners are
   `spike_only_pgboss_owner`.
4. `schemaVersion()` is 37 for owner and runtime.
5. Runtime `CREATE TABLE` is denied (SQLSTATE 42501 / permission denied).
6. Runtime `start({ migrate: true, createSchema: true })` against a new
   schema fails — no runtime DDL. A no-op migrate on an already-current
   schema is not evidence of CREATE privilege.

## Risks

- `start({ migrate: true })` is an automatic schema mutator. Production
  runtime pools must use `migrate: false`.
- pg-boss 12 requires Node `>=22.12.0`.
- This spike does not grant the ten AgentDb roles and does not expose work APIs.

## Driver hook

```text
pnpm pgboss:spike
```

reuses `scripts/compose.mjs` (`config` / `up` / `query` / `reset`).
