# A-DB-001 handoff

Migration `core/000005__schema_migrations_immutability` makes every existing
`core.schema_migrations` row reject `UPDATE` and `DELETE`. The runner continues
to own inserts, same-checksum replay, checksum verification, and stable
`applied_at`; it does not consult or write `core.component_versions`.

Migration discovery now accepts unique positive six-digit sparse slots and
executes them in ascending numeric order. The committed corpus is `000001`,
`000002`, and `000005`; `000003` and `000004` remain reserved.

Validation commands:

- `pnpm exec vitest run tests/workspace/migration-input.test.ts tests/workspace/security-audit.test.ts`
- `pnpm exec vitest run tests/workspace/migration-runner.test.ts`
- `pnpm lint`
- `pnpm typecheck`

Coverage includes sparse ordering, invalid and duplicate slots, immutable
ledger rows, stable replay time, tamper-before-pending rejection, ledger
constraints/ownership/privileges, and independence from component versions.
