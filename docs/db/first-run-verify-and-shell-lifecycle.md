# First-run verify command and visible shell lifecycle

## Problem

A first-time contributor had no single documented verification entrypoint.
The Sprint 1 blocking chain existed as `pnpm verify:pristine`, but the README
listed nine separate commands and the API/coordinator shells exited silently
immediately, so a new user could not tell the foundation was working without
mistaking it for the final product.

## Solution

- Added a root `pnpm verify` script alias in `package.json` that runs
  `scripts/verify-pristine.mjs` — the single deterministic Sprint 1 blocking
  chain (clean, format:check, lint, check:roles, check:scope, typecheck,
  build, test, import-smoke, verify:clean-build). The `test` step runs the
  real Docker PostgreSQL 17 and pg-boss spike suites, so the explicit real
  Docker integration contract is exercised in order. CI now runs `pnpm verify`.
- README quickstart documents `pnpm install --frozen-lockfile` then
  `pnpm verify` as the only first-run path, states prerequisites (Node 22,
  pnpm 10.28.0, Docker Engine, PostgreSQL 17 image pin), shows the
  representative `pristine verification ok` success line, and accurately
  describes API/coordinator as non-serving process shells.
- `packages/platform-runtime/src/lifecycle.ts` gained `runProcessShell`, which
  emits one structured JSON startup event (`{"event":"startup",...}`), stays
  running until SIGINT/SIGTERM, then emits one JSON shutdown event and exits 0.
  `emitLifecycleEvent` / `formatLifecycleEvent` are exported for reuse.
- `services/api/src/main.ts` and `services/coordinator/src/main.ts` now boot
  their shells through `runProcessShell({ hold: true })` on direct run, so
  `pnpm --filter @agentdb/api start` prints a startup line and stays alive
  instead of exiting immediately.

## Configuration

- `package.json#scripts.verify` → `node scripts/verify-pristine.mjs`
- `.github/workflows/ci.yml` runs `pnpm verify` (replacing `pnpm verify:pristine`)

## Limitations

- The shells are non-serving: they do not accept HTTP, open database pools,
  run migrations, or advertise readiness. That is intentional for Slice A.
- `pnpm verify` requires Docker Engine and the pinned PostgreSQL 17 image; it
  fails closed (nonzero) when Docker is missing.

## Implementation

- `package.json` — added `verify` script alias.
- `README.md` — rewrote the First run section around `pnpm verify`.
- `packages/platform-runtime/src/lifecycle.ts` — added `LifecycleEvent`,
  `formatLifecycleEvent`, `emitLifecycleEvent`, `runProcessShell`.
- `packages/platform-runtime/src/index.ts` — re-exported the new lifecycle
  surface.
- `services/api/src/main.ts`, `services/coordinator/src/main.ts` — boot shells
  via `runProcessShell({ hold: true })`.
- `tests/workspace/shell-lifecycle.unit.test.ts` — behavioral tests that spawn each
  compiled `dist/main.js` as a real subprocess, wait for the startup JSON,
  send SIGINT, and assert the shutdown JSON, exit 0, and no leaked process.
- `tests/workspace/ci-suite-wiring.meta.test.ts` — updated CI wiring assertion to
  `pnpm verify` and added the shell-lifecycle test to the no-skip scan.
- `.github/workflows/ci.yml` — `pnpm verify` in CI.
