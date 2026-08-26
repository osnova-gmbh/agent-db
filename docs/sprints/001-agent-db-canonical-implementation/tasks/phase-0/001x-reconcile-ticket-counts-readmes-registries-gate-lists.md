---
id: 001X
phase: '0'
stage: null
executionPhase: '0'
kind: implementation
optional: false
profile: control-plane
controlPlane: true
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: false
dependencies:
  - 001A
  - 001C
  - 001D
  - 001W
unlocks:
  - 001E
  - 001G
  - 001I
  - 001O
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources: []
migrationSlot: null
---

# 001X: Reconcile ticket counts, READMEs, registries, and gate lists

**Phase:** 0 — Pre-dispatch semantic reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` until `001W`, `001A`, `001C`, and `001D` complete  
**Dependencies:** [`001W`](001w-add-capability-profile-gating-tickets.md), [`001A`](001a-bulk-rename-agent-core-to-core-in-all-sprint-001-task-files.md), [`001C`](001c-replace-schema-versions-references-with-normative-table-names.md), [`001D`](001d-fix-phase-inversion-and-materialize-gate-membership.md)  
**Unlocks:** [`001E`](001e-add-machine-readable-yaml-frontmatter-to-all-task-files.md), [`001G`](001g-add-resource-lock-declarations-to-task-frontmatter.md), [`001I`](001i-commit-sprint-001-tree-to-repository.md), [`001O`](001o-dry-run-scheduler-and-validate-ready-frontier.md)

## Objective

Perform the final derived reconciliation after all identity, semantic-body,
dependency, and executable-gate mutations from `001Q`–`001W`, `001A`, `001C`,
and `001D` have settled. Build complete final stage-map evidence, then rebuild
every Sprint 001 count, README registry, gate-list table, and overview table
from the ticket files that actually exist. Remove stale generated totals and
links without changing any ticket's semantic scope, identity, dependency,
profile, gate, or acceptance contract.

## Exclusive write set

`001X` owns only these derived evidence and documentation surfaces:

- `tasks/phase-0/evidence/001x-final-stage-map.json`;
- `001-agent-db-canonical-implementation.md`, limited to registry, count, phase,
  stage, and gate-list tables;
- `tasks/README.md`;
- `tasks/phase-0/README.md`;
- `tasks/phase-a/README.md` through `tasks/phase-g/README.md`; and
- registry or gate-list tables embedded in those README/overview files.

The final stage-map JSON is derived evidence, not a new semantic authority. Do
not edit a non-README task file, executable gate body, frontmatter block,
normative document, migration, source file, fixture, or workflow. If source
ticket metadata is inconsistent, stop and report the owning `001Q`–`001W`,
`001A`, `001C`, or `001D` ticket rather than repairing semantics in `001X`.

## Dynamic reconciliation procedure

1. Wait for `001W`, `001A`, `001C`, and `001D` and all of their transitive
   dependencies to complete. Do not inventory while any ticket is adding,
   deleting, renaming, splitting, bulk-rewriting, or changing gate membership.
2. Consume the mapping policy and provisional Stage 0–7 evidence from `001T`;
   the identity and trace handoffs from `001Q`, `001R`, `001S`, `001U`, and
   `001V`; the operation-assignment ledgers from `001W` and `001C`; `001A`'s
   checksummed normalization inventory/operations; and `001D`'s final
   operation, dependency, and executable-gate evidence. Replay those sources in
   dependency order under `001T`'s policy and fail if they disagree, mutate an
   immutable predecessor handoff, or omit a final ticket.
3. Discover every `*.md` task file below `tasks/phase-0/` and
   `tasks/phase-a/` through `tasks/phase-g/`, excluding each directory's
   `README.md`. Do not seed the inventory with `908`, `923`, or any other
   expected count.
4. Derive each row from the file itself:
   - exact relative filename and first-heading ID/title;
   - phase, kind, optional flag, parent, dependencies, and status;
   - profile/stage/gate metadata when present; and
   - YAML frontmatter when available, with the current Markdown metadata as the
     fallback before `001E`.
5. Fail on duplicate IDs, an ID/filename mismatch, missing required metadata,
   an unresolved parent/dependency/gate member, or one file appearing in more
   than one registry row. Do not silently drop malformed files.
6. Write `tasks/phase-0/evidence/001x-final-stage-map.json` from the final
   Phase A–G inventory. Include every final ticket in the non-README A–G
   implementation backlog exactly once with its path, stage, profile/track,
   optionality, and gate ID. Include exactly eight gate records: stages `0`
   through `7` exactly once and eight distinct, resolved gate IDs exactly once.
   Fail on a missing, duplicate, or extra ticket, stage, or gate.
7. Generate the Phase 0 and Phase A–G registry rows in deterministic ID order,
   preserving the exact on-disk filename in every link.
8. Recalculate from the discovered inventory:
   - Phase 0, per-phase, A–G implementation, and all-phase totals;
   - mandatory and optional totals;
   - kind totals;
   - parent/leaf totals where displayed;
   - stage/profile totals where displayed; and
   - gate-list membership summaries where displayed.
9. Update root and per-phase README prose only where a generated count, link,
   status explanation, or execution rule became false after regeneration.
10. Reconcile overview roadmap tables to the same IDs, stages, profiles, gates,
    and exact filenames. Preserve normative prose; this ticket repairs derived
    tables, not architecture.
11. Resolve every relative Markdown link from the directory containing the
    linking file and verify that no registry row points to a deleted or renamed
    task.
12. Rerun the inventory after formatting and prove that the final stage map,
    all rendered totals, and all rows still match the source files. A second
    clean reconciliation must produce no diff.

Use a deterministic in-memory or temporary inventory script if needed, but do
not commit a new generator from this ticket. The manifest compiler implemented
later by `001J` becomes the durable machine-readable path.

## Phase 0 registry rules

The Phase 0 README is the authoritative registry for every dynamically
discovered Phase 0 ticket. Do not use `31` or another fixed total as an
acceptance input. Mark a ticket `completed` only from its trusted completion
evidence, `ready` only when it is incomplete and every dependency is complete,
and `blocked` otherwise; never copy stale labels. Preserve the dependency graph
defined there, including:

- `001Q` after completed `001P`, then `001R` and `001S` after `001Q`;
- `001T` after `001R` and `001S`, followed by `001U`;
- aggregate `001V` after all seven `001V-A`–`001V-G` children;
- `001W` after aggregate `001V`, `001A` after `001W`, `001C` after `001A` and
  `001W`, and `001D` after `001C`, `001T`, and `001W`;
- `001X` only after `001W`, `001A`, `001C`, and `001D`;
- metadata/compiler/scheduler work only after its declared semantic
  prerequisites; and
- `001O` after `001L`, `001M`, `001N`, and the complete `001P`–`001X`
  semantic closure.

Do not reclassify `001N` as optional. Do not mark implementation dispatch ready
before `001O` proves that the exact first frontier is `{A-001}`.

## Gate-list reconciliation

Gate-list tables are derived views of `001T` policy; `001Q`, `001R`, `001S`,
`001U`, and `001V` identity/trace handoffs; `001W` profile assignments; and the
final gate metadata produced by `001D`. For every displayed gate:

- list each source member exactly once;
- agree with `001x-final-stage-map.json`;
- distinguish mandatory baseline members from selected-profile members;
- exclude optional positive paths from an unselected baseline gate;
- include mandatory baseline absence/error evidence from `001W`; and
- preserve the source gate ID and exact task link.

`001X` must not invent or remove executable gate membership. The final map must
contain exactly eight distinct gate IDs paired one-to-one with Stages 0–7. A
mismatch between a source gate body, ticket metadata, and `001D` evidence is a
blocking semantic error for the owning ticket, not an invitation to make the
derived map or table choose one.

## Out of scope

- Adding, deleting, renaming, splitting, or semantically editing a task file.
- Changing dependency, optional/profile, stage, gate-membership, or resource
  metadata.
- Repairing an inconsistency in `001T` policy or a `001Q`/`001R`/`001S`/`001U`/
  `001V`/`001W`/`001A`/`001C`/`001D` handoff.
- Regenerating canonical excerpts, requirements, decisions, prohibitions,
  schemas, commands, APIs, tests, or fixtures.
- Creating the manifest compiler, graph validator, scheduler, or permanent
  registry generator.
- Preserving a historical count merely because another document still cites
  it.

## Acceptance criteria

- [ ] The inventory is produced by filesystem discovery after `001W`, `001A`,
      `001C`, and `001D`; no count or expected ID range is used as discovery
      input.
- [ ] Every discovered non-README Phase 0 and A–G task file appears exactly once
      in the correct registry, and every registry link resolves to that exact
      filename.
- [ ] `001x-final-stage-map.json` contains every final ticket in the non-README
      A–G implementation backlog exactly once, with no missing or extra path,
      and records exactly eight distinct gate IDs paired one-to-one with the
      eight distinct stages `0` through `7`.
- [ ] Phase, all-phase, mandatory/optional, kind, stage/profile, and displayed
      gate totals recompute exactly from the same inventory.
- [ ] Phase 0 README mandatory/optional totals and every status match the
      dynamically discovered Phase 0 tickets; `001N` is mandatory.
- [ ] Overview and README gate-list tables agree with source membership and
      distinguish baseline-negative evidence from selected-profile positive
      evidence.
- [ ] Duplicate IDs, malformed metadata, missing links, stale rows, and orphaned
      gate members cause a non-zero validation result.
- [ ] A second clean reconciliation produces no diff.
- [ ] `git diff --name-only` for this ticket contains only the exclusive
      final-map/README/overview derived surfaces listed above.
- [ ] Formatting and repository Markdown/link validation pass.

## Handoff

Record consumed evidence and checksums, the discovery command, final-map
coverage and eight-gate validation, final per-phase and all-phase totals,
optional and kind totals, duplicate/orphan/link validation results, changed
derived files, and the no-diff second run. Downstream `001E`, `001G`, `001I`,
and `001O` must consume this frozen derived evidence; they must not restore
pre-regeneration counts or alter semantic stage/profile/gate assignments.
