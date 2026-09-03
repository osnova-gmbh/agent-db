# Sprint 1 self-repair audit

Inspected commits on the completed retry branch, plus the surrounding
task merges they sit on.

| Commit    | What it did                                                                                         | Test weakening?                                                                    |
| --------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `a5ed731` | Added the pg-boss spike, isolated Compose profile, LF/Prettier pins, and the real Docker spike test | No. It added assertions (`schemaVersion === 37`, owner/runtime split, DDL denial). |
| `c4ae189` | Deleted leftover `scripts/tmp-*.mjs` and empty `rm-tmp*.mjs` scratch files                          | No. Deletions are throwaway helpers, not tests.                                    |
| `78d4029` | Recorded catalog-before evidence (`schemaExistsBefore === 'f'`)                                     | No. It added an assertion.                                                         |

Surrounding merges (`23ac98d` Compose, `b6b0044` static gates, `22c43b89` task tip) keep the real Compose and spike tests. There is no `.skip`, `.todo`, focused `.only`, deleted gate test, or environment-based silent integration bypass in `tests/`.

Missing Docker is a hard `PREFLIGHT_ERROR` in `scripts/compose.mjs`, exercised by injected-bin tests and by the real PG17 / spike suites when Docker is present.

## Gate hardening (this task)

- `scripts/verify-pristine.mjs` runs the full frozen-compatible chain in order
  (clean, format:check, lint, check:roles, check:scope, typecheck, build, test,
  import-smoke, verify:clean-build) and then asserts a clean worktree. CI runs
  `pnpm check:roles` and `pnpm verify:pristine` so the gate list has one source
  of truth.
- On Windows, `pnpm`/`npm` are `.cmd` shims that cannot be spawned with
  `shell:false` (throws `EINVAL`). Rather than falling back to `shell:true`,
  `verify-pristine.mjs` resolves each tool's JS entry point (prettier, eslint,
  tsc, vitest) and invokes it with `process.execPath` and `shell:false` on every
  platform. This satisfies the portable spawn/execFile argument-array
  requirement with no shell-injection surface. `verify-clean-build.mjs` uses the
  same pattern for `tsc`. This was the failure that blocked the previous
  attempt.
- `infra/compose/compose.spike.yaml` trailing-newline formatting drift fixed at
  source (not ignored).
- `tests/workspace/ci-suite-wiring.meta.test.ts` covers step order, CI wiring, the
  public role scanner command, Docker fail-closed, and absence of
  skip/todo/only.
