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
