---
id: 001B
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
  - 001P
unlocks:
  - 001I
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources: []
migrationSlot: null
---

# 001B: Confirm the canonical source and Markdown link repair

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `completed`
**Dependencies:** [`001P`](001p-synchronize-consolidated-agentdb-specification-v1-1.md)
**Unlocks:** [`001I`](001i-commit-sprint-001-tree-to-repository.md)

## Objective

Confirm that Sprint 001 uses the synchronized, checksummed AgentDb
Specification 1.1 as its sole semantic authority and that the overview,
registry, and architecture links resolve from their containing files.

## Completion context

`001P` is complete. The repository now contains
[`docs/normative/agent.db -- full spec.md`](../../../../normative/agent.db%20--%20full%20spec.md),
version `1.1`, consolidated 2026-08-25, with SHA-256
`48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`.
The Sprint 001 overview has already been corrected and verified.

## Scope

### Completed work

1. The Sprint 001 overview points to
   `docs/normative/agent.db -- full spec.md`, version `1.1`, consolidated
   2026-08-25.
2. The overview's task-registry link resolves to `tasks/README.md`.
3. The overview's architecture-contract link resolves to
   `architecture-boundaries.md`.
4. `tasks/README.md` links back to
   `../001-agent-db-canonical-implementation.md`.
5. The overview explicitly states that embedded A–G excerpts generated from the
   earlier draft are non-authoritative until `001V` completes.

### Out of scope

- Regenerating, semantically diffing, or approving embedded A–G excerpts;
  `001V` remains the sole owner of that work.
- Treating an embedded excerpt as authority before `001V` completes. The
  consolidated specification wins whenever an excerpt differs.
- Any further semantic rewrite of implementation tickets.

## Acceptance criteria

- [x] `001P` is completed and the synchronized specification passes its checksum
      validation.
- [x] The overview identifies
      `docs/normative/agent.db -- full spec.md`, version `1.1`, consolidated
      2026-08-25, as the normative source.
- [x] The overview's task-registry and architecture-contract links resolve from
      the overview file.
- [x] The task registry's overview back-link resolves from `tasks/README.md`.
- [x] The overview keeps all pre-`001V` embedded excerpts explicitly
      non-authoritative.
- [x] Excerpt regeneration remains assigned to `001V`.
