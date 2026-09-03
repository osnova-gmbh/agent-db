# A-DB-001 handoff

Migration `core/000005__schema_migrations_immutability` makes the applied-migration
ledger append-only. Core discovery accepts unique populated slots from `000001`
through `999999`, permits reserved gaps, and executes them in ascending order.

Changed behavior is covered by migration-input, migration-runner, security-audit,
queue-install, and Slice A PostgreSQL tests. Validation commands:

- `pnpm exec vitest run --project contract tests/workspace/migration-input.contract.test.ts tests/workspace/security-boundaries.contract.test.ts`
- `pnpm exec vitest run --project postgres tests/workspace/migration-runner.postgres.test.ts`
- `pnpm test:contract`, `pnpm test:postgres`, `pnpm test:stack`
- `pnpm lint`, `pnpm typecheck`

Local results: the focused migration-input/security suite passed 16/16 tests;
lint and type-check passed. PostgreSQL-backed suites require a Docker daemon and
are intended for the trusted CI runner.

The database coverage proves ascending sparse application, stable same-checksum
replay time, checksum tamper rejection before pending work, rejected UPDATE and
DELETE operations, ledger constraints/ownership/PUBLIC revocation, and unchanged
`component_versions` state.
