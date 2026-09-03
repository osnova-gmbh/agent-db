# Install standalone AgentDb

## Prerequisites

- Docker with Compose v2
- Node.js 22 and pnpm 10.28 for local builds (optional when using prebuilt images)

## Stable operator install

1. Copy `infra/compose/.env.standalone.example` to `infra/compose/.env.standalone` via `node scripts/hndb.mjs init --stable`.
2. Review generated credentials; never commit `.env.standalone`.
3. Build and start the stack: `node scripts/hndb.mjs start --stable`.
4. Verify compatibility surfaces: `node scripts/hndb.mjs verify --stable`.

The stable profile uses Compose project `hndb` and database container name `hndb-container`. Only one stable stack should run on a host because the container name is fixed.

## Disposable test install

Integration and release gates use project names `hndb-test-<suite>-<id>` without a hardcoded container name. See `docs/runbooks/operations-lifecycle.md` for start/stop commands.

## Limitations

- Only the standalone topology from build specification section 8 is supported.
- Automated PITR and multi-region recovery are deferred.
- OTLP export is reserved; use `AGENTDB_TELEMETRY_EXPORTER=prometheus` for external metrics today.
