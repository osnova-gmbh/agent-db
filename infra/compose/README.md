# Local PostgreSQL 17 Compose profile

The repository-owned `agentdb-postgres:17` image inherits from the digest-pinned official
PostgreSQL 17 image. Its restrictive context contains no cluster state, credentials, seeds,
or automatic initialization SQL. Runtime database state remains in the named Compose volume.

## Image validation

```text
node scripts/validate-postgres-image-context.mjs
docker build -t agentdb-postgres:17 infra/postgres
pnpm exec vitest run tests/workspace/compose-postgres.test.ts
```

## Host driver

Later tasks wire this into the root manifest as:

```text
"compose": "node scripts/compose.mjs"
```

Do not add that script from this task (the parallel static-gates task owns `package.json`). Until then, invoke the driver directly:

```text
node scripts/compose.mjs config
node scripts/compose.mjs up
node scripts/compose.mjs query "SHOW server_version;"
node scripts/compose.mjs reset
```

`config` validates the file. `up` waits for healthy. `query` runs SQL through `psql`. `reset` runs `compose down -v` and removes the named volume.

Missing Docker is a hard preflight failure, not a skip.

`up` builds the repository-owned image and initializes a new cluster only when the named volume
is empty. Apply SQL after startup with `query`; no SQL is run automatically by the image. Use
`reset` for cleanup and to remove the runtime volume.

## Settings documented in compose.yaml

- Encoding/locale: UTF8 / `C.UTF-8`
- `statement_timeout=30s`
- `idle_in_transaction_session_timeout=60s`
- `max_connections=100`
- `logging_collector=on`, `log_min_duration_statement=1000`
