# Local PostgreSQL 17 Compose profile

Compose builds the repository-owned `agentdb-postgres:17` image from the digest-pinned
official PostgreSQL 17 base. The image contains no cluster state, initialization SQL,
roles, migrations, or credentials; those must be supplied after the named runtime volume
is initialized.

## Host driver

The root package exposes the driver as:

```text
"compose": "node scripts/compose.mjs"
```

Invoke it with `pnpm compose` or call the driver directly:

```text
node scripts/compose.mjs config
node scripts/compose.mjs build
node scripts/compose.mjs up
node scripts/compose.mjs query "SHOW server_version;"
node scripts/compose.mjs reset
```

`config` validates the file. `build` creates the local repository image. `up` waits for
healthy. `query` applies externally supplied SQL through `psql`. `reset` runs
`compose down -v` and removes the named volume.

Run the focused image, empty-state, external-SQL, and volume-isolation validation with:

```text
pnpm exec vitest run tests/workspace/compose-postgres.test.ts
```

Missing Docker is a hard preflight failure, not a skip.

## Settings documented in compose.yaml

- Encoding/locale: UTF8 / `C.UTF-8`
- `statement_timeout=30s`
- `idle_in_transaction_session_timeout=60s`
- `max_connections=100`
- `logging_collector=on`, `log_min_duration_statement=1000`
