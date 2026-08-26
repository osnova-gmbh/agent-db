# Sprint 001 dispatch log 000

## Result

**FAIL — DISPATCH BLOCKED** (dry run only). The live GitHub scheduler dry-run succeeded and
reported exactly `{A-001}` as both the dependency-ready frontier and the resource-filtered
batch. No scheduler state, adapter run, factory run, synthetic issue, state PR, factory PR, or
state attestation changed. Live dispatch remains disabled because the dedicated Scheduler GitHub
App is not installed and the protection preflight therefore cannot query `/installation`.

| Field                       | Captured value                                                                             |
| --------------------------- | ------------------------------------------------------------------------------------------ |
| Completed (UTC)             | `2026-08-26T23:06:14Z`                                                                         |
| Operator                    | `dhosno (Cursor agent session)`                                                                            |
| Tested commit               | `e93a232a9c68ea1856bd106eed344cd0007f48ce`                                                                              |
| Scheduler run               | `33022032787` attempt 1 — https://github.com/osnova-gmbh/agent-db/actions/runs/33022032787                                          |
| Authority                   | version `1.1`, checksum `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`                       |
| Manifest source digest      | `c801b38cd21ef4cd8b0d77477e6ea59190785e5b994a38415ce3ef5cbc72f87a`                       |
| Manifest file SHA-256       | `8b5ada232ffb24305f86e4992520ef78573c762c50b0104eb1a399b6dd6ec073` |
| State blob SHA              | `b9d5c8255818f20ebbb621643abc51336872f613`                                                                     |
| State file SHA-256          | `a3c16315b10de0ea29978be0a38dd9a9952aac435c728418e82f1393af9ae5e2`      |
| Scheduler workflow SHA-256  | `37d90cb6deecb1b40d2289303e7abcae1591305d0ac41fc70e6994d948403c79`                         |
| Validation workflow SHA-256 | `0d6461baf83b02568deba62e80b292c06fd71f1f79203dc143a4a31103d451aa`                                |
| Counts                      | 1,089 tasks; 5,719 edges; 8 stages; 19 profiles; 8 gates |
| State policy                | `dispatchEnabled=false`; `liveEnablement=null`                                         |
| Frontier                    | `{A-001}`                                                                                |
| Selected batch              | `{A-001}`                                                                                |
| Blocked candidates          | 863                                                        |
| Blocked reason kinds        | dependency, profile                                                          |

The machine-readable companion is `docs/sprints/001-agent-db-canonical-implementation/evidence/001o-dry-run.json`.
Its `dispatchLog.sha256` is the SHA-256 of the exact UTF-8 bytes of this file.

## Commands and exit codes

| Command                                                      | Exit | Result                                                            |
| ------------------------------------------------------------ | ---: | ----------------------------------------------------------------- |
| `node scripts/check-normative-spec.mjs`                      |    0 | normative specification v1.1 and checksum valid                   |
| `node scripts/sprint-dag/parse-tasks.mjs`                    |    0 | manifest compiled without a working-tree change                   |
| `node scripts/sprint-dag/parse-tasks.mjs --check`            |    0 | checked-in manifest current                                       |
| `node scripts/sprint-dag/validate-graph.mjs`                 |    0 | 1,089 tasks, 5,719 edges, 8 gates, 19 profiles; no isolated tasks |
| `node --test scripts/sprint-dag/scheduler.test.mjs`          |    0 | scheduler regression suite passed                                 |
| `node --test scripts/sprint-dag/scheduler-state-pr.test.mjs` |    0 | state-PR regression suite passed                                  |
| `node --test scripts/sprint-dag/factory-adapter.test.mjs`    |    0 | adapter regression suite passed                                   |
| `node --test scripts/factory/factory-contract.test.mjs`      |    0 | factory contract suite passed                                     |
| `node scripts/sprint-dag/check-dispatch-protections.mjs`     |    1 | GitHub API request failed (404) for /installation                                               |
| `gh workflow run sprint-001-scheduler.yml -f dry_run=true`   |    0 | dispatched run 33022032787                                          |
| `gh run watch 33022032787 --exit-status`                       |    0 | dry-run conclusion success                                        |

## Semantic closure

Active Phase A–G ticket metadata remains on canonical specification 1.1. No unresolved active
legacy-schema, tenant-agent, event-model, stage-map, profile-gating, or trace-coverage contract
was found during this capture. Local parser/validator/scheduler suites exited 0 against
`e93a232a9c68ea1856bd106eed344cd0007f48ce`.

## Completion-authority fixtures

`scripts/sprint-dag/scheduler.test.mjs` still proves `factory:done` is hint-only: a matching
issue without the exact merged Factory App PR, attestation, and trusted `validate` check stays
non-complete.

## Side-effect snapshots

Default-branch SHA, state blob SHA, adapter runs, factory runs, synthetic issues, Scheduler
state PRs, factory PRs, and state-attestation artifact IDs are identical before and after the
dry-run except for scheduler run `33022032787` itself.

| Set              | Unchanged |
| ---------------- | --------- |
| Default SHA      | yes       |
| State blob SHA   | yes       |
| Adapter runs     | yes       |
| Factory runs     | yes       |
| Synthetic issues | yes       |
| State PRs        | yes       |
| Factory PRs      | yes       |
| State attestations | yes     |

## Remaining blockers

1. Dedicated Scheduler GitHub App variables/secret/installation are absent, so live preflight
   cannot authenticate as that App.
2. Factory App installation currently lacks `actions: write`; that permission must be added on
   the existing `factory-workflows` App, not by reusing the Scheduler App.
3. Until those 001N live-configuration items pass, this log must not authorize
   `dispatchEnabled: true`.

## Verdict

FAIL — DISPATCH BLOCKED
