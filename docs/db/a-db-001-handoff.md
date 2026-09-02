# A-DB-001 handoff

Migration `core/000005__immutable_schema_migrations` makes the existing
`core.schema_migrations` ledger append-only with a database trigger and affirms
its positive sequence, ownership, and PUBLIC privilege constraints. Migration
discovery now accepts unique positive six-digit sparse slots and executes them
in ascending numeric order; the committed corpus is `000001`, `000002`, and
`000005` with no filler slots.

Behavioral coverage is in `tests/workspace/migration-input.test.ts`,
`tests/workspace/migration-runner.test.ts`, and
`tests/workspace/security-audit.test.ts`. It covers sparse discovery, invalid
slot rejection, ordered fresh application, stable same-checksum replay,
tamper rejection before pending work, UPDATE/DELETE rejection, ledger catalog
constraints, ownership and PUBLIC privileges, and independence from
`component_versions` rows.

Validation commands:

```text
pnpm exec vitest run tests/workspace/migration-input.test.ts tests/workspace/security-audit.test.ts
pnpm exec vitest run tests/workspace/migration-runner.test.ts
pnpm lint
pnpm typecheck
```

The two contract files pass (16 tests), and lint and type-check pass. The
PostgreSQL integration command is present but could not run in the Factory
implementation sandbox because access to the Docker daemon was denied; it is
intended for the trusted PostgreSQL 17 validation environment.
