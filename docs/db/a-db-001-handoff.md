# A-DB-001 handoff

`core/000005` establishes `core.schema_migrations` as the immutable authority
for applied migration identities, numeric order, SHA-256 checksums, and stable
application times. Reserved slots may be sparse; discovery accepts unique
positive six-digit slots and sorts them numerically.

The migration preserves `agentdb_owner` ownership, removes PUBLIC table and
trigger-function privileges, and rejects every row update or deletion. The
runner verifies existing checksums before applying later migrations and never
reads or writes `core.component_versions` for migration decisions.

Behavioral evidence lives in `tests/workspace/migration-input.test.ts`,
`tests/workspace/migration-runner.test.ts`, and
`tests/workspace/security-audit.test.ts`.

Changed implementation artifacts are
`migrations/core/000005__schema_migrations_immutability.sql`,
`migrations/core/README.md`, `packages/db-core/src/migration/discover.ts`, and
`packages/db-core/src/migration/errors.ts`; the three tests above and this
handoff contain the corresponding proof and documentation.

Validation performed during implementation:

- Focused migration-input and security tests: 16 passed.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, and repository formatting check:
  passed.
- PostgreSQL migration-runner test: attempted, but local Docker daemon access
  was unavailable; the trusted PostgreSQL 17 validation environment must run
  this test.
