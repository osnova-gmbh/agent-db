# Install standalone AgentDb

## Prerequisites

- Docker with Compose v2
- Node.js 22 and pnpm 10.28 for local builds (optional when using prebuilt images)

## Stable operator install

1. Run `node scripts/hndb.mjs init --stable --database agentdb_playground` to write the chosen name to `infra/compose/.env.standalone`. Omit `--database` to use the default, `agentdb`.
2. Review generated credentials; never commit `.env.standalone`.
3. Build and start the stack: `node scripts/hndb.mjs start --stable`.
4. Verify compatibility surfaces: `node scripts/hndb.mjs verify --stable`.

The stable profile uses Compose project `hndb` and database container name `hndb-container`. Only one stable stack should run on a host because the container name is fixed.

## Bind the first operator

After migrations, bind the initial platform operator once with the steps in `docs/runbooks/operator-bootstrap.md`.

## Check a name before creation

With the stack's PostgreSQL service running, run
`node scripts/hndb.mjs database-check --stable --database agentdb_playground`.
It returns the requested name, whether it exists exactly, and names that share
a case-insensitive prefix in either direction. Omit `--database` to check the
configured `POSTGRES_DB`. The check connects to the `postgres` maintenance
database and makes no changes to the catalogue.

`start` repeats the check before creating the selected database or provisioning
AgentDB roles and schemas. An exact match resumes an existing AgentDB
installation. An exact match without an AgentDB installation marker or migration
ledger is rejected. If only similar names exist, choose a different name or
repeat `start` with `--allow-similar` after reviewing the matches.

Use a separate PostgreSQL instance and storage volume for each new standalone
AgentDB installation. AgentDB role names and credentials are shared across
databases on the same PostgreSQL server. The installer refuses to provision a
new database on a server that already has AgentDB roles.

## Disposable test install

Integration and release gates use project names `hndb-test-<suite>-<id>` without a hardcoded container name. See `docs/runbooks/operations-lifecycle.md` for start/stop commands.

## Limitations

- Only the standalone topology from build specification section 8 is supported.
- Automated PITR and multi-region recovery are deferred.
- OTLP export is reserved; use `AGENTDB_TELEMETRY_EXPORTER=prometheus` for external metrics today.
