# Sprint 001 dispatch log 000

## Result

**FAIL — DISPATCH BLOCKED** (dry run only). The local scheduler frontier and resource-filtered
batch are both exactly `{A-001}`. Live GitHub evidence could not be collected because this checkout
has no GitHub authentication or Scheduler/Factory App credentials. No credentials were invented,
no workflow was dispatched, and live dispatch remains disabled.

| Field                       | Captured value                                                                             |
| --------------------------- | ------------------------------------------------------------------------------------------ |
| Completed (UTC)             | `2026-08-26T22:18:54Z`                                                                     |
| Operator                    | `Codex repository factory`                                                                 |
| Tested commit               | `6cd78a1b2393b896540db06c105edb8a40f3b819`                                                 |
| Scheduler run               | unavailable (local-controller fallback; no run ID, attempt, or URL)                        |
| Authority                   | version `1.1`, checksum `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5` |
| Manifest source digest      | `c801b38cd21ef4cd8b0d77477e6ea59190785e5b994a38415ce3ef5cbc72f87a`                         |
| Manifest file SHA-256       | `8b5ada232ffb24305f86e4992520ef78573c762c50b0104eb1a399b6dd6ec073`                         |
| State blob SHA-256          | `a3c16315b10de0ea29978be0a38dd9a9952aac435c728418e82f1393af9ae5e2`                         |
| Scheduler workflow SHA-256  | `e648749c61f3ce51de3030cd49e8cb82c930e636a1f690fd5ce7b33fbc5decae`                         |
| Validation workflow SHA-256 | `0d6461baf83b02568deba62e80b292c06fd71f1f79203dc143a4a31103d451aa`                         |
| Counts                      | 1,089 tasks; 5,719 edges; 8 stages; 19 profiles; 8 gates                                   |
| State policy                | `dispatchEnabled=false`; `liveEnablement=null`                                             |

The machine-readable companion is
`docs/sprints/001-agent-db-canonical-implementation/tasks/phase-0/evidence/001o-dry-run.json`.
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
| `node scripts/sprint-dag/check-dispatch-protections.mjs`     |    1 | `GitHub token is missing`; external precondition unavailable      |
| `gh auth status`                                             |    1 | not logged into a GitHub host                                     |
| `node scripts/sprint-dag/scheduler-controller.mjs`           |    0 | approved local fallback produced the captured schedule            |

## Semantic closure

The normative check and checked-in 001P–001X evidence were read against the pinned commit. The Q,
R, S, T, U, V, W, and X evidence respectively covers publication, removal of tenant publication
authority, the complete event model, Stages 0–7, trace ownership, all 1,032 source-ticket
classifications (zero unassigned operations or conflicts), capability-profile gating, and all 1,055
implementation-ticket stage assignments. Evidence digests are:

- 001Q `d89555aae45317adce958bd06ee29c040f9a9e4b898413c5d8a4b9d4ab30ec5a`
- 001R `29aa63b68a482f037253ef9473182ecccccda0a61945d926e5a117b4abb8f2e2`
- 001S `30f2e3491893abba3e3fdf45b6fe65eeae69047454bda8b3a48e7c3aae177e17`
- 001T `8bebc6e24926186da3076f72e5924fbe250738cd3145e4798d3efb8d8a1c2a8c`
- 001U `ec0846bf7dbd3fb2033ecb6fc535a4de18a64edb53a685b19ee04d4b9d441a24`
- 001V `6d0e1b112399bd0d784a017b5413424580d077866e079dafdd7dd209ec404fa4`
- 001W `1dc32e24452cf35f560a103e8316f01179489232fed7007ec00ded546a50eed6`
- 001X `1ef5bdec6f67a325009d651008b7726c48d74767fc52160921003c897cdc24d7`

Legacy matches are classified as historical discussion, explicit removal requirements, or the
permitted `/v1/agents` compatibility projection. No unresolved active legacy contract was found;
`SEMANTIC_CLOSURE_INCOMPLETE`, `LEGACY_SCHEMA_AUTHORITY`, `LEGACY_TENANT_AGENT_MODEL`,
`EVENT_MODEL_INCOMPLETE`, `STAGE_MAP_INCOMPLETE`, `PROFILE_GATING_INCOMPLETE`, and
`TRACE_COVERAGE_INCOMPLETE` are all false.

## Schedule and completion authority

- Dependency-ready frontier: `["A-001"]`.
- Resource-filtered selected batch: `["A-001"]`.
- Transitions computed in memory: `A-001 pending -> ready`; the controller did not persist it.
- All 1,088 exclusions have deterministic dependency, required-leaf, stage/profile-gate, or held-
  resource reasons. No Phase 0 or later-stage task is in the frontier or batch.
- Scheduler fixtures prove active reservations consume concurrency and block a shared `resource:db`;
  reservation construction treats a migration slot as an exclusive `migration:<slot>` resource.
- Completion fixtures prove `factory:done` alone leaves work in progress. Only the matching merged
  same-repository/default-branch PR, Factory App author, dispatch issue/token/run/attempt/head chain,
  immutable factory attestation, and successful source-pinned trusted `validate` result completes
  work. A failed validation result is rejected, and the trusted chain does not require the label.

## Protection and side effects

The protection/CODEOWNERS/App preflight was attempted and failed closed before collection with
`GitHub token is missing`. Therefore live protection, App identity, workflow SHA provenance, the
remote default-branch identity, and remote before/after issue/run/PR/attestation sets are explicitly
unobserved. These limitations produce four blockers:

1. `GITHUB_AUTH_UNAVAILABLE`
2. `LIVE_PROTECTION_PREFLIGHT_UNAVAILABLE`
3. `LIVE_SCHEDULER_DRY_RUN_UNAVAILABLE`
4. `REMOTE_SIDE_EFFECT_SNAPSHOTS_UNAVAILABLE`

For the observable local fallback, before/after commit, manifest, and state hashes were identical;
the worktree remained clean until these two evidence files were added. The state contains no
reservation or held-resource collection, and `dispatchEnabled` stayed false with `liveEnablement`
null. No state write, state PR/attestation, issue, label, adapter/factory run, factory PR, dispatch
token, reservation, resource hold, or live-dispatch change was performed by this capture.

This evidence does not authorize dispatch. A separately authorized run with GitHub/App credentials
must clear the four blockers and capture the live protection and remote side-effect evidence.
