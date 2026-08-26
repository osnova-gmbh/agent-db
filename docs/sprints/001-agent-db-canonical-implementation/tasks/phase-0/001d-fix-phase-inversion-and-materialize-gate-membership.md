---
id: 001D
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
  - 001C
  - 001T
  - 001W
unlocks:
  - 001X
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources: []
migrationSlot: null
---

# 001D: Verify FR-019 placement and materialize gate scheduling

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` until `001C`, `001T`, and `001W` complete
**Dependencies:** [`001C`](001c-replace-schema-versions-references-with-normative-table-names.md), `001T`, `001W`
**Unlocks:** [`001X`](001x-reconcile-ticket-counts-readmes-registries-gate-lists.md)

## Objective

Verify the U-owned FR-019 move against its complete canonical dependency
closure, then materialize deterministic gate membership and
aggregate-completion metadata for the current Stage 0–7 task graph.

## Canonical source

Use AgentDb Specification 1.1,
[`docs/normative/agent.db -- full spec.md`](../../../../normative/agent.db%20--%20full%20spec.md),
especially §31 FR-019 and §34 Stages 0–7 and their gates. Use `001T`'s stage
policy and seed mapping together with the downstream stage/profile assignments
materialized by `001U`, `001V`, `001W`, and `001C`, plus the final ticket-body
identities produced by `001C` and the checksummed normalization evidence from
`001A`. `001X` has not run and is not an input to this task; do not infer stage
membership from the old A–G directory names.

## Scope

### Verify the U-owned FR-019 move

1. Resolve `C-FR-019` and every dependency to their post-`001C`/`001W`
   identities under the stage policy seeded by `001T` and refined by
   `001U`–`001W`.
2. Verify that `001U` recorded the sole `B-FR-019` → `C-FR-019` rename,
   removed the Phase B source, patched `C-041`'s reciprocal unlock, and assigned
   the trace to Stage 3 with the canonical gate.
3. Recompute the complete dependency closure, including the regenerated
   successor of `C-041`, and fail if the Stage 3 assignment is not the earliest
   stage at which FR-019 proof is complete.
4. Do not move, rename, or rewrite the U-owned trace. Materialize only its
   final gate membership in this ticket's own ledger and hand README/registry
   reconciliation to `001X`.
5. Any surviving `B-FR-019`, stale inbound link, duplicate move operation, or
   mismatched stage reopens `001U`/`001V`; do not hide the inversion with an
   `executionPhase` override or remove fencing evidence.

### Materialize gate membership

Discover the current executable tickets and gate tickets dynamically after
`001C` and `001W`. Apply `001T`'s stage policy/seed and the downstream
assignments from `001U`, `001V`, `001W`, and `001C`. Do not wait for `001X`,
rely on a preexisting final `001X` map, assume seven legacy gate IDs, or copy an
audited missing count.

Use these exact machine-readable fields:

- `gateMemberships` is a sorted, duplicate-free array of gate ticket IDs on
  each executable ticket. Every listed membership creates a hard effective
  scheduling edge from the member to that gate. An empty array is explicit,
  never inferred from a missing field.
- `requiredLeaves` is a sorted, duplicate-free array on an aggregate or gate.
  Every listed ID is a hard completion prerequisite: the aggregate or gate
  cannot become ready or complete until each required leaf is `completed`.
- `parent` records composition lineage. `parentScheduling` determines whether
  it is informational or whether the parent aggregates the child through
  `requiredLeaves`; the parent link alone never creates an implicit edge.
- A gate's effective prerequisites are the union of its explicit
  `dependencies`, its `requiredLeaves`, and all tickets that name it in
  `gateMemberships`.

Populate the fields from the current Stage 0–7 mapping and selected capability
profiles. Mandatory baseline work must belong to the gate that releases its
stage. Optional work belongs only to the applicable selected-profile gate and
must not delay a baseline gate when the profile is absent.

Write the final values into each executable ticket body before `001E` creates
frontmatter. Immediately after the existing dependency metadata, add exactly one
line for each field using a JSON array of sorted ticket IDs:

```markdown
**requiredLeaves:** ["A-018"]
**gateMemberships:** ["A-106"]
```

Use `[]` when a field is empty. Every executable ticket body contains both
lines; agent tickets normally use `requiredLeaves: []`. These body values are
the machine-readable source that `001E` must copy without reinterpretation.

### Worked example

For a member and gate currently identified as `A-018` and `A-106`, their ticket
bodies encode the relationship as:

```markdown
# Member ticket excerpt

**requiredLeaves:** []
**gateMemberships:** ["A-106"]

# Gate ticket excerpt

**requiredLeaves:** ["A-018"]
**gateMemberships:** []
```

The real gate's list is generated from the current inventory; this one-member
example is not a complete gate definition. If `001T` assigns replacement gate
IDs, use those IDs instead.

### Recalculate closure

1. Build the effective graph from explicit dependencies, scheduled parent/leaf
   relationships, `requiredLeaves`, and `gateMemberships`.
2. Recompute each gate's ancestor closure from that graph.
3. Compare the closure with the dynamically discovered mandatory tickets for
   the gate's stage/profile and add or correct metadata until the sets match.
4. Re-run cycle, dangling-ID, duplicate-membership, stage-monotonicity, and
   profile checks after verifying FR-019 placement.
5. Persist the final `requiredLeaves` and `gateMemberships` arrays in the
   standardized ticket-body lines above. Do not create frontmatter; `001E` owns
   that transformation after `001X`.
6. Write
   `tasks/phase-0/evidence/001d-gate-membership-finalization.json`. Reference
   and checksum the U-owned FR-019 move without duplicating it; record only
   D-owned gate-membership operations using `001T`'s operation-assignment
   schema, the checksums of all consumed ledgers, the complete
   gate/member/required-leaf sets, and every README, registry, overview,
   gate-list, link, or count surface that `001X` must regenerate from the final
   ticket bodies.

### Out of scope

- Expanding Unicode dependency ranges; `001F` owns that normalization.
- Implementing scheduler runtime behavior.
- Preserving a legacy phase/gate identity when it conflicts with `001T`.
- Using a historical missing-task count as acceptance evidence.
- Editing README registries, overview tables, gate-list tables, or final task
  counts; `001X` owns those derived surfaces.

## Acceptance criteria

- [ ] The U-owned `C-FR-019` rename is checksummed and verified at its actual
      canonical stage, has no forward-stage dependency, and leaves no active
      `B-FR-019` or stale executable reference; 001D records no duplicate move.
- [ ] No `executionPhase` override or removed evidence dependency is used to
      conceal the former inversion.
- [ ] Every executable ticket body has exactly one explicit machine-readable
      `gateMemberships` array and one `requiredLeaves` array, including explicit
      empty arrays where valid.
- [ ] Every listed required leaf is a hard completion prerequisite under the
      scheduler semantics above.
- [ ] Every gate's recalculated effective ancestor closure exactly covers the
      current mandatory tickets for its stage and selected profile.
- [ ] The closure comparison, ticket totals, membership totals, and effective
      edge totals are calculated from the current tree; no historical count is
      embedded as an expected result.
- [ ] All membership, parent, required-leaf, dependency, and renamed-ticket
      references resolve and the resulting effective graph is acyclic and
      stage-monotonic.
- [ ] `001d-gate-membership-finalization.json` conforms to `001T`'s
      operation-assignment schema, covers every D operation, and records
      checksums for every consumed assignment ledger.
- [ ] The `001X` handoff completely identifies all derived documentation
      affected by the move or metadata changes, and this ticket changes none of
      those README, registry, overview, gate-list, or count surfaces.
