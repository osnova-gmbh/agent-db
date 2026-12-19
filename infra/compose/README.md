# Local PostgreSQL 17 Compose profile

Repository-owned PostgreSQL 17 image, derived from the digest-pinned official
image. The build context adds no cluster state, initialization SQL, roles,
migrations, seeds, or credentials. Those inputs belong at runtime, outside the
image. There are no API or coordinator services in this profile.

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
pnpm exec vitest run --project postgres tests/workspace/compose-foundation.postgres.test.ts
```

`up` runs `docker compose up -d --wait --build`, so it rebuilds `infra/postgres/Dockerfile` on every invocation (a stale local `agentdb-postgres:17` tag cannot bypass the digest-pinned build context) and waits for healthy. The rebuild uses the layer cache: there is no `--no-cache` and no registry pull of the repository image. `query` runs
externally supplied SQL through `psql`. `reset` runs `compose down -v` and
removes the named volume. The focused test builds and inspects the image, then
proves SQL applied to one fresh volume is absent from a second fresh volume.

Missing Docker is a hard preflight failure, not a skip.

## Settings documented in compose.yaml

- Encoding/locale: UTF8 / `C.UTF-8`
- `statement_timeout=30s`
- `idle_in_transaction_session_timeout=60s`
- `max_connections=100`
- `logging_collector=on`, `log_min_duration_statement=1000`
