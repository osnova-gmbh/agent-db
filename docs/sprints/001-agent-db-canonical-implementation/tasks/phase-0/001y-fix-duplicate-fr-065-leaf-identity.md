---
id: 001Y
phase: '0'
stage: null
executionPhase: '0'
kind: bugfix
optional: false
profile: control-plane
controlPlane: true
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: false
dependencies: []
unlocks:
  - 001AA
  - 001Z
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources: []
migrationSlot: null
---

# 001Y: Fix duplicate FR-065 leaf identity

**Phase:** 0 — Pre-dispatch cleanup  
**Kind:** `bugfix`  
**Optional:** `no`  
**Status:** `ready`  
**Dependencies:** none (operates on the settled post-001W tree)  
**Unlocks:** [`001Z`](001z-replace-placeholder-validation-commands.md), [`001AA`](001aa-finalize-001c-ledger-split.md)

## Problem

The `001U` sequence validator requires exactly one file per FR number
(`*-fr-065-*`). Two exist on `main`:

- `tasks/phase-g/g-fr-065-advertise-one-baseline-capability-profile-and-return-capability-not-inst.md`
  — created by `001U` as the canonical Stage 7 executable trace for FR-065.
- `tasks/phase-e/e-fr-065-trace-and-prove-fr-065-capability-profile-negotiation.md`
  — introduced by `001V-E` (issue #39, commit `493c019`) as a "new" operation
  with Stage 6 / baseline / gate `F-034`.

`G-063` (the FR aggregate) correctly links only `G-FR-065`. `E-FR-065` is an
orphan with filename number `065` that collides with `001U`'s exact-one-leaf
rule. `001V-E`'s own contract says "Do not duplicate the trace ticket owned by
`001U`."

## Root cause

`001V-E` added `E-FR-065` as a "profile prerequisite handoff" placeholder to
Stage 6. The ticket body defers final semantics to `001W`. `001W` then edited
`G-FR-065` but did not remove or re-ID `E-FR-065`.

## Required fix

1. Determine whether `E-FR-065` carries unique implementation value beyond
   `G-FR-065`. If yes, re-ID it (e.g. `E-054` or next free ID) so the filename
   number is not `065`. If no, delete it.
2. If re-IDed: update `001V-E` evidence ledger (`001v-e-phase-e-reconciliation.md`)
   and the aggregate `001V` ledger to reflect the new identity or removal. Recompute
   affected `operationLedgerSha256` and `stageAssignmentLedgerSha256`.
3. If deleted: remove from the `001V-E` `stageAssignments` and `operations` arrays,
   adjust `finalTicketCount`, `stageAssignmentCount`, and `dispositionCounts.new`,
   recompute checksums.
4. Verify the `001W` evidence JSON (`001w-capability-profile-operations.json`) does
   not reference `E-FR-065` by path (it references `G-FR-065` only — confirmed).

## Acceptance criteria

- [ ] `rg -c 'fr-065' docs/sprints/001-agent-db-canonical-implementation/tasks/`
      returns exactly **one** file.
- [ ] The `001U` sequence validator from
      `001u-regenerate-requirements-decisions-prohibitions-acceptance-traces.md`
      reports exact FR/NFR/DEC/PRO sequences of 65/17/31/30.
- [ ] The `001V` validator passes at the resulting commit (requires updated
      checksums in the `001V-E` and aggregate evidence).
- [ ] `G-063` still links `G-FR-065` (unchanged).
- [ ] No other ticket's `Dependencies` or `Unlocks` pointed to `E-FR-065`
      (confirm with `rg E-FR-065`).

## Scope

- Only touch `E-FR-065` and the two evidence JSONs/markdowns that reference it.
- Do not edit `G-FR-065`, `G-063`, `001W`, `001U`, or any README/registry.
