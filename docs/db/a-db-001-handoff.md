# A-DB-001 handoff

Migration `core/000005__schema_migrations_immutability` makes every existing
`core.schema_migrations` row reject `UPDATE` and `DELETE`. Migration discovery
accepts unique positive six-digit sparse slots and executes them in ascending
numeric order; the committed corpus is `000001`, `000002`, `000005`.

Behavioral coverage verifies the ledger's key, sequence, digest, timestamp,
owner, and PUBLIC privilege constraints; stable same-checksum replay;
tamper rejection before pending work; and independence from
`core.component_versions`.

Validation commands:

- `pnpm exec vitest run tests/workspace/migration-input.test.ts tests/workspace/security-audit.test.ts`
- `pnpm exec vitest run tests/workspace/migration-runner.test.ts`
- `pnpm test:database-integration`
- `pnpm test:end-to-end`
- `pnpm lint`
- `pnpm typecheck`

Contract tests (16 tests), lint, type-check, and build pass in the Factory
checkout. The database-integration and end-to-end suites were invoked but the
checkout sandbox could not access `/var/run/docker.sock`; trusted CI must run
the PostgreSQL 17 assertions.
