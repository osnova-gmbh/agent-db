---
id: 001J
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
  - 001E
  - 001F
  - 001G
  - 001I
unlocks:
  - 001K
  - 001L
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources:
  - manifest:sprint
migrationSlot: null
---

# 001J: Implement the canonical task-manifest compiler

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` until the authoritative baseline and metadata prerequisites are complete
**Dependencies:** [`001I`](001i-commit-sprint-001-tree-to-repository.md), [`001E`](001e-add-machine-readable-yaml-frontmatter-to-all-task-files.md), [`001F`](001f-expand-unicode-range-dependencies-into-explicit-arrays.md), [`001G`](001g-add-resource-lock-declarations-to-task-frontmatter.md)
**Unlocks:** [`001K`](001k-implement-dag-graph-validator.md), [`001L`](001l-implement-scheduler-workflow.md)

## Objective

Build a deterministic Node.js 22 compiler that discovers the final Sprint 001 ticket set, parses
its YAML metadata, and emits the sole scheduler input:
`docs/sprints/001-agent-db-canonical-implementation/sprint-manifest.json`.

Discovery and every reported count must come from the current tree. No task total, edge total,
gate list, Stage membership, or profile membership may be encoded as a historical constant.

## Deliverables

- `scripts/sprint-dag/parse-tasks.mjs`
- focused compiler tests under `scripts/sprint-dag/`
- generated
  `docs/sprints/001-agent-db-canonical-implementation/sprint-manifest.json`

The CLI must support the repository root as its default input and allow test fixtures to provide an
alternate task root, normative manifest, profile/stage metadata, and output path without modifying
the production tree. It must also support `--check`: compile fully in memory, compare the result
with the committed output, and exit non-zero without writing when that output is absent or stale.

## Source inputs

1. Recursively discover ticket Markdown under
   `docs/sprints/001-agent-db-canonical-implementation/tasks/`.
2. Exclude README/index files by requiring a valid ticket ID and ticket frontmatter; do not exclude
   files by a fixed expected count or a static filename list.
3. Read canonical authority identity from `docs/normative-manifest.json`. The emitted fields are:
   - `canonicalAuthorityVersion`; and
   - `canonicalAuthorityChecksum`, using the manifest’s SHA-256 value.
4. Read only the canonical Stage 0–7 policy/catalog from the `policy` object in
   `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-0/evidence/001t-stage-policy-seed.json`.
   `001T`'s `seedEntries`, provisional gate data, and seed assignments are not final mapping input.
5. Read the final Phase A–G ticket, Stage, profile, and gate mapping from
   `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-0/evidence/001x-final-stage-map.json`.
   It is the sole final mapping input; require every discovered A–G ticket exactly once and reject
   missing, duplicate, stale, or extra entries.
6. Read baseline and optional capability-profile definitions produced by `001W`. Do not infer
   physical profiles from phase names or from `optional: true`.

The normalized source digest must consume the `001T` policy subset and the final `001X` map as
separate inputs. It must not hash or interpret `001T`'s seed as though that seed were the final
post-reconciliation mapping.

## Required ticket metadata

Reject malformed or missing values before writing output. Normalize, but do not silently invent,
the following fields:

- `id`, `phase`, `stage`, `executionPhase`, `kind`, `optional`, `profile`, `controlPlane`,
  `executionMode`, and `dispatchable`;
- `dependencies`, `parent`, `parentScheduling`, `requiredLeaves`, and `gateMemberships`;
- `resources` and exact `migrationSlot` ownership defined by `001G`;
- per-ticket `authority.version` and `authority.checksum`.

Compile the explicit `controlPlane` and `dispatchable` booleans from ticket frontmatter; never
derive, default, or overwrite either value. Cross-check them before emission:

- Phase 0 must have `stage: null`, `profile: control-plane`, `controlPlane: true`, and
  `dispatchable: false`.
- Phase A–G must have `controlPlane: false`; its integer Stage 0–7 and profile must exactly match
  the final `001X` entry.
- `dispatchable: true` is valid only for a Phase A–G `executionMode: agent` leaf with
  `requiredLeaves: []`. Every `aggregate` and `gate` must have `dispatchable: false`.
- Profile selection does not rewrite metadata. A compiled dispatchable agent leaf becomes a runtime
  candidate only when its declared profile is selected.

Phase 0 records remain represented for dependency and audit purposes but have no canonical AgentDb
Stage and are never implementation dispatch candidates. These classification checks do not remove
their dependency edges or otherwise change the reconciled DAG.

Arrays must be arrays of normalized, unique strings. IDs must agree with the heading/filename
contract. The compiler must reject duplicate IDs and multiple source files claiming the same ID.
Cross-reference semantics, including dangling IDs, remain the validator’s responsibility in
`001K`; the compiler must preserve enough information for that validator to diagnose them.

## Manifest contract

Emit stable, lexically ordered JSON with this top-level shape:

```json
{
  "manifestVersion": 1,
  "canonicalAuthorityVersion": "<from docs/normative-manifest.json>",
  "canonicalAuthorityChecksum": "<sha256 from docs/normative-manifest.json>",
  "sourceDigest": "<sha256 of normalized compiler inputs>",
  "stages": [],
  "profiles": {},
  "tasks": {},
  "edges": [],
  "gates": {}
}
```

The populated manifest must satisfy these rules:

1. `stages` combines the ordered canonical Stage 0–7 catalog from `001T` policy with final
   materialized gate identities from the `001X` map. Phase labels may remain task metadata but are
   not a substitute for Stages, and Phase 0 records do not enter this catalog.
2. `profiles` contains the reserved, non-selectable `control-plane` profile plus the baseline
   profile and every declared optional profile, including the profile identity/version needed to
   validate task selection and absence behavior.
3. `tasks` is keyed by ID. Each value contains the normalized metadata above, the repository-
   relative source file, and compiler-derived reverse dependencies.
4. `edges` materializes every authoritative relationship with an explicit edge type:
   `dependency`, `requiredLeaf`, `gateMembership`, or `aggregateParent`. The dependency-edge count
   must equal the sum of normalized `dependencies` lengths.
5. `gates` materializes each gate’s ID, Stage/profile scope, declared members, required leaves,
   and explicit non-dispatchability. It must not infer membership from a phase-wide wildcard.
6. Any summary counts are computed from the emitted collections in the same run.
7. Repeated runs over byte-identical inputs produce byte-identical output. If a generation time is
   desired for logs, keep it out of the committed deterministic payload.

Every edge has exact shape `{ "from": "<prerequisite>", "to": "<dependent>", "type": "<type>" }`
and one direction:

- `dependency`: declared dependency → declaring task;
- `requiredLeaf`: required leaf → aggregate or gate;
- `gateMembership`: member → gate; and
- `aggregateParent`: scheduled child → aggregate parent.

`gateMembership` is never a gate → member prerequisite. A task's membership in its own release
gate therefore cannot block that task from becoming ready.

## `unlocks` authority

Ignore authored `unlocks` values when building edges. Build the typed effective graph only from
authoritative `dependencies`, `requiredLeaves`, `gateMemberships`, and
`parentScheduling: aggregate` metadata. After all tasks are loaded, derive each task’s `unlocks`
list by reversing those effective edges, de-duplicate it, and sort it. A stale or deliberately
false authored `unlocks` entry must not create an edge or change readiness.

## Failure and write behavior

- Print file- and field-specific diagnostics for unreadable frontmatter, schema/type errors,
  duplicate IDs, invalid authority-field formats, and invalid Stage/profile source documents.
- Build the complete manifest in memory, write a sibling temporary file, then atomically rename it.
- On failure, exit non-zero and leave the last valid committed manifest byte-for-byte unchanged.
- In `--check` mode, never create, replace, or touch the output file.
- Never rewrite ticket Markdown as a side effect of compilation.

## Out of scope

- Cycle, dangling-reference, Stage inversion, transitive profile-consistency, gate-completeness,
  resource, or migration-slot policy checks; `001K` owns those semantic validations. Direct
  frontmatter/final-map and mode/dispatchability cross-checks remain compiler requirements.
- Readiness calculation, scheduler state, issue creation, or factory dispatch.
- Treating `unlocks` from ticket source as an input edge.

## Acceptance criteria

- [ ] `node scripts/sprint-dag/parse-tasks.mjs` exits zero and writes valid deterministic JSON.
- [ ] Discovered task count equals the number of compiled ticket sources without using a fixed
      expected count.
- [ ] The manifest contains `canonicalAuthorityVersion`, `canonicalAuthorityChecksum`, `stages`,
      `profiles`, `tasks`, `edges`, and `gates`.
- [ ] Every compiled task retains Stage/profile, explicit control-plane/dispatchability,
      dependency/completion, parent-scheduling, gate, resource, migration, authority, and
      source-file metadata.
- [ ] Compiler fixtures prove the `001T` policy is consumed without treating its seed as final and
      that the final A–G assignment comes only from `001x-final-stage-map.json`.
- [ ] Phase 0 compiles only with the exact null-Stage/control-plane/non-dispatchable tuple; A–G
      metadata must match `001X`, and aggregates/gates cannot compile as dispatchable.
- [ ] Edge-direction fixtures prove dependencies point prerequisite → dependent and all
      membership/required-leaf/aggregate-parent edges point child/member → aggregate or gate; a
      member never waits on its own release gate.
- [ ] `unlocks` is derived only; a fixture with false authored unlocks cannot create an edge.
- [ ] Dependency-edge count is derived from the normalized dependency arrays.
- [ ] Duplicate IDs and malformed/missing required fields fail with actionable diagnostics and do
      not replace the prior manifest.
- [ ] A second run over unchanged inputs produces no diff.
- [ ] `--check` accepts the committed output, rejects a stale fixture, and never writes.

## Acceptance commands

```powershell
$ErrorActionPreference = 'Stop'

node --test scripts/sprint-dag/parse-tasks.test.mjs
if ($LASTEXITCODE -ne 0) { throw 'Manifest compiler tests failed.' }

node scripts/sprint-dag/parse-tasks.mjs
if ($LASTEXITCODE -ne 0) { throw 'Manifest compilation failed.' }

$Before = (Get-FileHash docs/sprints/001-agent-db-canonical-implementation/sprint-manifest.json -Algorithm SHA256).Hash
node scripts/sprint-dag/parse-tasks.mjs
if ($LASTEXITCODE -ne 0) { throw 'Second manifest compilation failed.' }

$After = (Get-FileHash docs/sprints/001-agent-db-canonical-implementation/sprint-manifest.json -Algorithm SHA256).Hash
if ($Before -ne $After) { throw 'Manifest compilation is not deterministic' }

node scripts/sprint-dag/parse-tasks.mjs --check
if ($LASTEXITCODE -ne 0) { throw 'Manifest check mode failed.' }
```
