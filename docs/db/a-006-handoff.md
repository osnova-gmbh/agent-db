# A-006 stateless PostgreSQL 17 image handoff

The repository-owned image is defined by `infra/postgres/Dockerfile`, whose
only instruction inherits the official PostgreSQL 17 digest established by
A-002. Its deny-by-default `.dockerignore` and the version check prohibit any
cluster data, migrations, seeds, credentials, or entrypoint initialization
payload from entering the context. Compose builds this image and preserves the
existing named volume at `/var/lib/postgresql/data`.

Changed files: `infra/postgres/Dockerfile`, `infra/postgres/.dockerignore`,
`infra/compose/compose.yaml`, `infra/compose/README.md`,
`scripts/check-toolchain-versions.mjs`,
`tests/workspace/compose-postgres.test.ts`,
`tests/workspace/toolchain-versions.test.ts`, `README.md`, and this handoff.

No migration or contract identifier was added. The lifecycle test builds and
inspects the image, verifies PostgreSQL 17, starts a stock database on a unique
volume, applies and queries `public.a006_external_migration` externally, and
proves that a second unique volume lacks that object. Static negative fixtures
exercise bundled `PG_VERSION` cluster data and automatic initialization SQL.
Every created container, volume, and test image is removed in `finally`.

Validation evidence in this checkout:

- `pnpm format:check` — passed.
- `pnpm lint` — passed.
- `pnpm typecheck` — passed.
- Focused canonical-pin test — passed (1 test).
- Focused static context, negative-fixture, and preflight tests — passed (5
  tests).
- Full `tests/workspace/compose-postgres.test.ts` — Docker lifecycle tests
  reached the mandatory preflight and failed because this checkout cannot
  access `/var/run/docker.sock`; no tests were skipped by their definitions.
- Full toolchain test — direct assertions passed; its two nested Node CLI
  output assertions could not capture child output because the checkout
  sandbox denies nested process spawning (`EPERM`).
- `pnpm test:database-integration` and `pnpm verify` were not rerun because
  they require the same inaccessible Docker daemon.

There is no generated artifact for this change. Extension policy and
installation remain explicitly assigned to A-007 and later tickets. The only
remaining environmental risk is Docker availability; absence is deliberately
a hard test failure rather than a skip.
