---
id: 001I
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
  - 001B
  - 001E
  - 001F
  - 001G
  - 001H
  - 001X
unlocks:
  - 001J
  - 001L
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources: []
migrationSlot: null
---

# 001I: Finalize the authoritative Sprint 001 baseline

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` until every dependency below is complete
**Dependencies:** `001B`, `001E`, `001F`, `001G`, `001H`, `001X`
**Unlocks:** [`001J`](001j-implement-task-manifest-compiler.md), [`001L`](001l-implement-scheduler-workflow.md)
**Canonical authority:** `docs/normative/agent.db -- full spec.md`, version `1.1`, identified by `docs/normative-manifest.json`

## Objective

Land one final, authoritative Sprint 001 backlog baseline after all mechanical, semantic, trace,
stage/profile, metadata, dependency, resource-lock, and index reconciliation is complete. The tree
is already tracked; this is not an early “make the files visible” commit and it must not describe
the backlog as dispatch-ready.

The output of this ticket is the reviewed baseline commit that `001J` compiles. Automated
dispatch remains blocked until `001J` through `001O` pass.

## Preconditions

Before selecting the baseline commit:

1. `001A`–`001H` are complete, including YAML metadata from `001E`, explicit dependency arrays
   from `001F`, and resource/migration ownership from `001G`.
2. `001P`–`001X` are complete. Their evidence must show specification synchronization,
   publication/compatibility/event regeneration, canonical Stage 0–7 mapping, complete trace
   regeneration, implementation-ticket reconciliation, profile gating, and final dynamic
   registry/count reconciliation.
3. The canonical authority version and SHA-256 in `docs/normative-manifest.json` match the pinned
   canonical specification bytes.
4. There are no unresolved prerequisite branches whose changes are absent from the proposed
   baseline.

## Required work

1. Integrate the completed prerequisite changes without replacing or partially reverting any
   semantic-reconciliation output.
2. Discover ticket files recursively at execution time. Exclude directory README files by
   classification, not by an assumed total, and record the measured ticket/file counts in the PR
   evidence.
3. Prove every discovered Sprint 001 file that belongs to the baseline is tracked at the selected
   commit and that the sprint tree has no untracked residue.
4. Confirm each executable ticket has the final metadata contract, explicit dependencies,
   canonical authority identity, Stage/profile classification, gate membership, required-leaf
   semantics, resource locks, and migration ownership where applicable.
5. Use the reviewed `main` commit that contains the complete prerequisite diff as the baseline
   commit, regardless of the repository’s configured merge method. Do not create an empty or
   intermediate “early baseline” commit merely to advance this ticket.
6. In the PR description, record:
   - the baseline commit SHA;
   - canonical authority version and checksum;
   - dynamically measured task, edge-source, gate, stage, and profile counts;
   - prerequisite evidence links for `001A`–`001H` and `001P`–`001X`; and
   - the explicit status `authoritative; not dispatch-qualified`.

## Validation boundary

`001I` precedes the manifest compiler and graph validator. Its acceptance checks must use the
source-level checks and evidence delivered by its prerequisites. It must not call
`scripts/sprint-dag/parse-tasks.mjs` or `scripts/sprint-dag/validate-graph.mjs`, require their
outputs, or otherwise create a dependency cycle with `001J` or `001K`.

At minimum, run:

```powershell
$ErrorActionPreference = 'Stop'
$SprintPath = 'docs/sprints/001-agent-db-canonical-implementation'

node scripts/check-normative-spec.mjs
if ($LASTEXITCODE -ne 0) { throw 'Canonical specification check failed.' }

pnpm exec prettier --check "docs/sprints/001-agent-db-canonical-implementation/**/*.md"
if ($LASTEXITCODE -ne 0) { throw 'Sprint Markdown formatting check failed.' }

$Dirty = @(git status --porcelain=v1 --untracked-files=all -- $SprintPath)
if ($LASTEXITCODE -ne 0) { throw 'Sprint working-tree inspection failed.' }
if ($Dirty.Count -ne 0) { throw "Sprint baseline is not clean:`n$($Dirty -join "`n")" }

$Tracked = @(git ls-files -- $SprintPath)
if ($LASTEXITCODE -ne 0) { throw 'Tracked Sprint inventory failed.' }
if ($Tracked.Count -eq 0) { throw 'Tracked Sprint inventory is empty.' }
```

Use the prerequisite metadata checks to compare dynamic discovery with the tracked-file list and
to verify frontmatter coverage; do not compare either result to a literal task count.

## Out of scope

- Creating an early commit for a supposedly untracked tree.
- Implementing or invoking the manifest compiler, graph validator, scheduler, or factory adapter.
- Initializing `state.json`, marking any implementation task `ready`, or dispatching work.
- Claiming that semantic authority alone makes the backlog safe to dispatch.
- Reopening reconciled ticket semantics or manually patching counts owned by `001X`.

## Acceptance criteria

- [ ] The selected baseline contains all completed changes from `001A`–`001H` and `001P`–`001X`.
- [ ] Dynamic discovery and the tracked-file inventory agree, with no untracked Sprint 001 file.
- [ ] Canonical authority version/checksum and all per-ticket authority metadata agree.
- [ ] Metadata, explicit dependencies, stage/profile tags, gate memberships, required leaves,
      resources, and migration ownership are present according to the prerequisite contracts.
- [ ] Counts in the PR evidence are measured from the final tree and no fixed task total is used as
      an acceptance condition.
- [ ] The baseline commit is reviewed and reachable from `main`, and current repository CI passes.
- [ ] The handoff says `authoritative; not dispatch-qualified` and names `001J`–`001O` as the
      remaining dispatch barrier.
- [ ] No compiler or graph-validator output was used to satisfy this ticket.
