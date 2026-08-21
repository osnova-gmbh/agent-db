# Local PostgreSQL 17 Compose profile

Digest-pinned official `postgres:17` only. No application roles, migrations, API, or coordinator services.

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

## Settings documented in compose.yaml

- Encoding/locale: UTF8 / `C.UTF-8`
- `statement_timeout=30s`
- `idle_in_transaction_session_timeout=60s`
- `max_connections=100`
- `logging_collector=on`, `log_min_duration_statement=1000`
