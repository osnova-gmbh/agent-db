# Phase 0 — Pre-dispatch semantic reconciliation

**Purpose:** Reconcile the generated Sprint 001 backlog with canonical
specification 1.1, materialize deterministic task metadata, and prove the DAG
scheduler before dispatching any implementation ticket.

**Total tickets:** 34

**Mandatory:** 34

**Optional:** 0

This file is the authoritative Phase 0 registry and dependency order. Tickets
`001A`–`001M` plus cleanup `001Y`/`001Z`/`001AA` are merged. `001N` and `001O`
still have live-configuration work. Live scheduler enablement is deferred:
implementation tickets may proceed through ordinary Factory issues until the
Scheduler App exists.

## Why the Scheduler App exists

The Factory App owns synthetic issues, `codex/issue-*` branches, and
implementation PRs. It must not write scheduler `state.json`. The Scheduler
App is a second, narrower identity that exists only to:

1. author attested `sprint-001/state-<run>-<attempt>` PRs whose only diff is
   `state.json` (ready/dispatched/completed, reservations, `dispatchEnabled`);
2. upload the immutable scheduler attestation that `pr-validation.yml` checks
   before accepting that PR; and
3. later dispatch `sprint-task-worker.yml` against an already merged
   reservation.

Without it, cron/push cannot mutate durable schedule state, and a Factory or
human `state.json` edit fails closed. That is a control-plane safety
property, not a product feature. It is not required to implement A–G tickets
by hand or through Factory issues.

To finish `001N` live configuration later, an `osnova-gmbh` owner must:

1. Open `http://127.0.0.1:8789/` (or run
   `node scripts/sprint-dag/register-scheduler-app.mjs`), confirm the App name,
   then install it on `osnova-gmbh/agent-db` only. If the localhost callback
   misses the one-time code, finish with `--code=<code>` or wire a hand-created
   App with `--wire --app-id=<id> --pem-file=<path>`.
2. On the existing `factory-workflows` App, add repository permission
   **Actions: Read and write** and accept that request on the installation.
   Do not reuse Factory credentials as the Scheduler App.

Commit `9e20928` performed an early legacy-schema-to-`core` pass; `001A` later
completed the authoritative normalization on the semantically settled tree.

## Ticket registry

| ID     | Exact file                                                                                                                                             | Optional | Dependencies                                                           | Current status |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | ---------------------------------------------------------------------- | -------------- |
| 001A   | [`001a-bulk-rename-agent-core-to-core-in-all-sprint-001-task-files.md`](001a-bulk-rename-agent-core-to-core-in-all-sprint-001-task-files.md)           | no       | 001W                                                                   | completed      |
| 001AA  | [`001aa-finalize-001c-ledger-split.md`](001aa-finalize-001c-ledger-split.md)                                                                           | no       | 001Y                                                                   | completed      |
| 001B   | [`001b-fix-normative-source-link-and-broken-markdown-links.md`](001b-fix-normative-source-link-and-broken-markdown-links.md)                           | no       | 001P                                                                   | completed      |
| 001C   | [`001c-replace-schema-versions-references-with-normative-table-names.md`](001c-replace-schema-versions-references-with-normative-table-names.md)       | no       | 001A, 001W                                                             | completed      |
| 001D   | [`001d-fix-phase-inversion-and-materialize-gate-membership.md`](001d-fix-phase-inversion-and-materialize-gate-membership.md)                           | no       | 001C, 001T, 001W                                                       | completed      |
| 001E   | [`001e-add-machine-readable-yaml-frontmatter-to-all-task-files.md`](001e-add-machine-readable-yaml-frontmatter-to-all-task-files.md)                   | no       | 001X                                                                   | completed      |
| 001F   | [`001f-expand-unicode-range-dependencies-into-explicit-arrays.md`](001f-expand-unicode-range-dependencies-into-explicit-arrays.md)                     | no       | 001E                                                                   | completed      |
| 001G   | [`001g-add-resource-lock-declarations-to-task-frontmatter.md`](001g-add-resource-lock-declarations-to-task-frontmatter.md)                             | no       | 001E, 001X                                                             | completed      |
| 001H   | [`001h-reconcile-sprint-013-readme-with-current-repo-state.md`](001h-reconcile-sprint-013-readme-with-current-repo-state.md)                           | no       | —                                                                      | completed      |
| 001I   | [`001i-commit-sprint-001-tree-to-repository.md`](001i-commit-sprint-001-tree-to-repository.md)                                                         | no       | 001B, 001E, 001F, 001G, 001H, 001X                                     | completed      |
| 001J   | [`001j-implement-task-manifest-compiler.md`](001j-implement-task-manifest-compiler.md)                                                                 | no       | 001I, 001E, 001F, 001G                                                 | completed      |
| 001K   | [`001k-implement-dag-graph-validator.md`](001k-implement-dag-graph-validator.md)                                                                       | no       | 001J                                                                   | completed      |
| 001L   | [`001l-implement-scheduler-workflow.md`](001l-implement-scheduler-workflow.md)                                                                         | no       | 001I, 001J, 001K                                                       | completed      |
| 001M   | [`001m-implement-worker-workflow.md`](001m-implement-worker-workflow.md)                                                                               | no       | 001L                                                                   | completed      |
| 001N   | [`001n-add-branch-protection-and-codeowners.md`](001n-add-branch-protection-and-codeowners.md)                                                         | no       | 001M                                                                   | in progress    |
| 001O   | [`001o-dry-run-scheduler-and-validate-ready-frontier.md`](001o-dry-run-scheduler-and-validate-ready-frontier.md)                                       | no       | 001L, 001M, 001N, 001P, 001Q, 001R, 001S, 001T, 001U, 001V, 001W, 001X | in progress    |
| 001P   | [`001p-synchronize-consolidated-agentdb-specification-v1-1.md`](001p-synchronize-consolidated-agentdb-specification-v1-1.md)                           | no       | —                                                                      | completed      |
| 001Q   | [`001q-regenerate-publication-model-tickets.md`](001q-regenerate-publication-model-tickets.md)                                                         | no       | 001P                                                                   | completed      |
| 001R   | [`001r-remove-tenant-agents-model-and-add-compatibility-projection.md`](001r-remove-tenant-agents-model-and-add-compatibility-projection.md)           | no       | 001Q                                                                   | completed      |
| 001S   | [`001s-regenerate-event-model-tickets.md`](001s-regenerate-event-model-tickets.md)                                                                     | no       | 001Q                                                                   | completed      |
| 001T   | [`001t-map-sprint-phases-to-canonical-stages-0-7.md`](001t-map-sprint-phases-to-canonical-stages-0-7.md)                                               | no       | 001R, 001S                                                             | completed      |
| 001U   | [`001u-regenerate-requirements-decisions-prohibitions-acceptance-traces.md`](001u-regenerate-requirements-decisions-prohibitions-acceptance-traces.md) | no       | 001T                                                                   | completed      |
| 001V   | [`001v-regenerate-or-diff-implementation-tickets-against-spec-v1-1.md`](001v-regenerate-or-diff-implementation-tickets-against-spec-v1-1.md)           | no       | 001V-A, 001V-B, 001V-C, 001V-D, 001V-E, 001V-F, 001V-G                 | completed      |
| 001V-A | [`001v-a-reconcile-phase-a-tickets.md`](001v-a-reconcile-phase-a-tickets.md)                                                                           | no       | 001U                                                                   | completed      |
| 001V-B | [`001v-b-reconcile-phase-b-tickets.md`](001v-b-reconcile-phase-b-tickets.md)                                                                           | no       | 001U                                                                   | completed      |
| 001V-C | [`001v-c-reconcile-phase-c-tickets.md`](001v-c-reconcile-phase-c-tickets.md)                                                                           | no       | 001U                                                                   | completed      |
| 001V-D | [`001v-d-reconcile-phase-d-tickets.md`](001v-d-reconcile-phase-d-tickets.md)                                                                           | no       | 001U                                                                   | completed      |
| 001V-E | [`001v-e-reconcile-phase-e-tickets.md`](001v-e-reconcile-phase-e-tickets.md)                                                                           | no       | 001U                                                                   | completed      |
| 001V-F | [`001v-f-reconcile-phase-f-tickets.md`](001v-f-reconcile-phase-f-tickets.md)                                                                           | no       | 001U                                                                   | completed      |
| 001V-G | [`001v-g-reconcile-phase-g-tickets.md`](001v-g-reconcile-phase-g-tickets.md)                                                                           | no       | 001U                                                                   | completed      |
| 001W   | [`001w-add-capability-profile-gating-tickets.md`](001w-add-capability-profile-gating-tickets.md)                                                       | no       | 001V                                                                   | completed      |
| 001X   | [`001x-reconcile-ticket-counts-readmes-registries-gate-lists.md`](001x-reconcile-ticket-counts-readmes-registries-gate-lists.md)                       | no       | 001W, 001A, 001C, 001D                                                 | completed      |
| 001Y   | [`001y-fix-duplicate-fr-065-leaf-identity.md`](001y-fix-duplicate-fr-065-leaf-identity.md)                                                             | no       | —                                                                      | completed      |
| 001Z   | [`001z-replace-placeholder-validation-commands.md`](001z-replace-placeholder-validation-commands.md)                                                   | no       | 001Y                                                                   | completed      |

`001P–001X closure` means the exact semantic set `001P`, `001Q`, `001R`,
`001S`, `001T`, `001U`, `001V-A`–`001V-G`, aggregate `001V`, `001W`, and
`001X`. `001O` requires that whole set in addition to `001L`, `001M`, and
mandatory `001N`.

## Dependency waves

`001H` is independent and may run at any time before `001I`. The remaining
authoritative order is:

1. **Completed authority:** `001P`, followed by completed `001B`.
2. **Completed early work:** independent `001H`, plus `001Q` after completed
   `001P`.
3. **Identity regeneration:** `001R` and `001S` after `001Q`; they may run in
   parallel only under their disjoint write sets.
4. **Stage mapping:** `001T` after both `001R` and `001S`.
5. **Trace regeneration:** `001U` after `001T`.
6. **Per-phase reconciliation:** `001V-A`–`001V-G` after `001U`; run the seven
   children in parallel subject to their phase-local ownership exclusions.
7. **Aggregate reconciliation:** `001V` after all seven `001V-*` children.
8. **Capability profiles:** `001W` after aggregate `001V`.
9. **Whole-tree rename:** `001A` after `001W`.
10. **Normative table correction:** `001C` after `001A` and `001W`.
11. **Dependency and gate correction:** `001D` after `001C`, `001T`, and
    `001W`.
12. **Final derivation:** `001X` after `001W`, `001A`, `001C`, and `001D`.
13. **Machine-readable metadata:** `001E` after `001X`.
14. **Dependency and lock metadata:** `001F` after `001E`; `001G` after
    `001E` and `001X`. `001F` and `001G` may run in parallel after `001E`.
15. **Completed authoritative baseline:** `001I` after completed `001B`, plus
    `001E`, `001F`, `001G`, `001H`, and `001X`.
16. **Completed compiler and validator:** `001J` after `001I`, `001E`, `001F`,
    and `001G`; then `001K` after `001J`.
17. **Completed scheduler and worker:** `001L` after `001I`, `001J`, and
    `001K`; then `001M` after `001L`, followed by mandatory `001N`.
18. **Dispatch gate:** `001O` after `001L`, `001M`, `001N`, `001X`, and the
    complete `001P`–`001X` semantic closure. The first implementation frontier
    is `{A-001}`. Live dispatch stays off until a human enables it.

## Serialization safety

This order deliberately prevents whole-tree, ID, and gate races. `001Q` freezes
publication identities before `001R` and `001S`; `001T`, `001U`, and the
phase-local `001V-*` children then establish stage, trace, and ticket semantics
before `001W` assigns capability profiles. The whole-tree writers run serially
as `001W` → `001A` → `001C` → `001D`, so renames, normative-table corrections,
dependencies, and executable gate membership cannot change underneath a
derived inventory.

`001X` is the final derived reconciliation and starts only after that chain. It
freezes complete stage-map evidence, counts, READMEs, registries, gate-list
tables, and overview tables before `001E`, `001G`, `001I`, or `001O` consumes
them. Downstream metadata work may materialize the frozen assignments but must
not redefine ticket identities, stages, profiles, or gates.

## Execution policy

Live scheduler dry-run `33026252165` against `5ed8421` reported exactly
`{A-001}` with no side effects. `001O` still cannot pass while the Scheduler
App is missing. `dispatchEnabled` stays `false`. The first implementation
ticket `A-001` is dispatched as a Factory issue while that App is deferred.
