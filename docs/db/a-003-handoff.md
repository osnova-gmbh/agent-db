# A-003 package-manager and lockfile handoff

AgentDb uses pnpm 10.28.0, declared by the root `packageManager` field. The
committed `pnpm-lock.yaml` already covers `packages/*`, `services/*`, and
`tests/*`, including `services/api` and `services/coordinator`.

`pnpm check:lockfile` proves a clean offline frozen install against the
already populated store and rejects a disposable `services/api` manifest
change with `--offline --frozen-lockfile`. Tracked manifests are never
modified. CI runs the check after `pnpm install --frozen-lockfile` and
before `pnpm verify`.

Changed files: `package.json`, `.github/workflows/ci.yml`,
`scripts/check-lockfile.mjs`, `tests/workspace/lockfile.contract.test.ts`,
`tests/workspace/ci-suite-wiring.meta.test.ts`, `scripts/gate-manifest.json`,
and this handoff. The lockfile contents and `packageManager` pin were already
correct and were not rewritten.

The A-001 package map, A-002 version pins, and service process shells remain
unchanged.
