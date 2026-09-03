# A-002 toolchain-version handoff

Node.js is locally selected by `.nvmrc` at major 22 while the root engine range
remains `>=22 <23`. PostgreSQL remains the official immutable PostgreSQL 17
digest in `infra/compose/compose.yaml` and `docs/release-manifest.json`.

`pnpm check:versions` validates the running Node.js major and the pinned
PostgreSQL major. Incompatible majors fail closed. Live Compose interrogation
is opt-in via `AGENTDB_CHECK_LIVE_POSTGRES=1` and is also exercised from the
existing Compose PostgreSQL 17 gate. CI selects Node.js 22 and runs the same
command before `pnpm verify`.

Changed files: `.nvmrc`, `package.json`, `scripts/check-toolchain-versions.mjs`,
`.github/workflows/ci.yml`, `tests/workspace/toolchain-versions.contract.test.ts`,
`tests/workspace/compose-foundation.postgres.test.ts`,
`tests/workspace/ci-suite-wiring.meta.test.ts`,
`README.md`, and this handoff.

The A-001 package map and service process shells (`dist/bin.js`) are unchanged.
`pnpm-lock.yaml` was not edited.
