# Anti-suppression and policy-regression scanner

## Problem

A maintainer could not tell whether a future change was turning green by
hiding failures instead of fixing them. Vitest supports `skip`, `todo`,
`only`, and conditional `skipIf`/`runIf`; a test body can swallow an error
with an empty `catch`, bail out with an unconditional `return`, or assert a
literal against itself (`expect(true).toBe(true)`). ESLint/Prettier ignores
could be widened to hide the product test tree, and a required CI/gate entry
could be removed without any machine-readable signal. None of these were
detected by the Sprint 1 verification chain.

## Solution

Added one canonical anti-suppression gate, `check:antisuppression`, that runs
as a named entry in the shared gate manifest, in `pnpm verify`, and in CI. It
is an AST-aware scanner built on the TypeScript compiler API already present
in `node_modules/typescript` (no new dependency), so it does not use broad
regexes over documentation prose.

The scanner detects, per rule:

- `skip` — `it.skip`, `describe.skip`, `xit`, `xtest`, `xdescribe`
- `only` — `it.only`, `describe.only`
- `todo` — `it.todo`, `describe.todo`
- `skipIf` — `it.skipIf`, `describe.skipIf`, `it.runIf`, `describe.runIf`
- `swallow` — a `catch` clause whose block is empty
- `early-return` — a test body whose first statement is an unconditional
  `return`
- `tautology` — `expect(<literal>).toBe(<same literal>)`

It also enforces the policy baseline:

- **policy-script** — required `package.json` scripts must exist
  (`lint`, `test`, `format:check`, `check:roles`, `check:scope`, `verify`,
  `check:antisuppression`)
- **policy-ci** — required CI steps must be present (`pnpm check:roles`,
  `pnpm verify`, `pnpm check:antisuppression`)
- **policy-gate** — required manifest gates must be present
  (`check:roles`, `check:scope`, `check:antisuppression`,
  `verify:clean-build`)
- **policy-ignore** — ESLint `ignores` must not hide the `tests/` tree

The scanner scans TypeScript/JavaScript sources under `tests/`, `scripts/`,
and `.github/workflows/`, plus the config files `vitest.config.ts`,
`eslint.config.mjs`, and `package.json`. It skips `docs/`, `node_modules/`,
`dist/`, and factory runtime directories, so normative prose is never
scanned.

## Configuration

- `package.json#scripts.check:antisuppression` →
  `node scripts/check-antisuppression.mjs`
- `scripts/gate-manifest.json` — `check:antisuppression` gate (class
  `quality`)
- `.github/workflows/ci.yml` — `pnpm check:antisuppression` step
- `docs/db/antisuppression-allowlist.json` — explicit allowlist, empty by
  default. Each entry requires `path`, `rule`, `reviewBy`, and
  `justification`. An entry only suppresses one rule for one exact path; it
  never weakens the policy baseline.

## Limitations

- The scanner is syntactic, not semantic: it does not evaluate whether a
  non-empty `catch` actually rethrows, and it does not detect tautologies
  that are not literal-to-literal (e.g. `expect(a).toBe(a)` where `a` is a
  variable). Those are intentionally out of scope for a deterministic gate.
- `skipIf`/`runIf` are flagged unconditionally even when the condition is
  environment-gated; a legitimate conditional run must be justified in the
  allowlist.
- The allowlist is a static JSON file; it does not enforce that `reviewBy`
  dates are honored at runtime.

## Implementation

- `scripts/check-antisuppression.mjs` — AST scanner + policy baseline checks.
- `tests/workspace/antisuppression.meta.test.ts` — behavioral fixtures: bad
  fixtures for every rule fail, legitimate `finally` cleanup and negative
  assertions pass, suppression words in normative prose under `docs/` are
  not flagged, a bounded allowlist entry is honored, and removal of a
  required CI/manifest gate is detected.
- `scripts/gate-manifest.json` — registered the `check:antisuppression` gate
  and added the scanner test to the `test` gate.
- `package.json` — added the `check:antisuppression` script.
- `.github/workflows/ci.yml` — added the `pnpm check:antisuppression` step.
- `tests/workspace/verification-gates.meta.test.ts`,
  `tests/workspace/ci-suite-wiring.meta.test.ts` — asserted the new gate is
  enumerated in the manifest and pristine chain.
- `docs/db/antisuppression-allowlist.json` — empty allowlist (schema
  contract).
