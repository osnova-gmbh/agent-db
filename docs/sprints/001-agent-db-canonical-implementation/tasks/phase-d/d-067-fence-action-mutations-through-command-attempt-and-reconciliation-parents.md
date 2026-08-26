---
id: D-067
phase: D
stage: 5
executionPhase: D
kind: implementation
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - D-023–D-041
  - D-CMD-003
  - D-CMD-006–D-CMD-012
unlocks:
  - D-064
  - D-CMD-004
  - D-CMD-005
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-067: Fence action mutations through command, attempt, and reconciliation parents

**Phase:** D — Safe effects, context, and evidence
**Track:** Safe external actions
**Kind:** `implementation`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `D-023`–`D-041`, `D-CMD-003`, `D-CMD-006`–`D-CMD-012`
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** `D-CMD-004`, `D-CMD-005`, `D-055`, `D-064`
**Canonical source:** AgentDb Canonical Specification 1.1, §§17, 23.7, 33.6–33.7, and 34 Stage 5

## Objective

Materialize the Phase C `C-041` action-mutation split in Stage 5. Route every action lifecycle
mutation through its public database command and preserve the current attempt, provider-operation,
approval, and reconciliation parents.

## Required behavior

- Approval and rejection use the `D-029` implementation and enforce capability, state, expiry, and
  separation of duty at mutation time.
- Dispatch/result/unknown mutations require the current fenced action attempt and stable provider
  operation; reconciliation mutations require the current separately fenced reconciliation attempt.
- Cancellation and compensation preserve their command parents and may not collapse unknown or
  possibly-dispatched effects into a false terminal result.
- All transitions append canonical evidence through the unified event path in canonical lock order.
- HTTP resources remain adapters over these command implementations and are never mutation parents.

## Acceptance criteria

- Direct table mutation and stale attempt/reconciliation tokens fail under every runtime role.
- `D-CMD-004` and `D-CMD-005` depend on the action approval/rejection implementation represented by
  `D-029` and this integration ticket, rather than only on an HTTP parent.
- Command, attempt, callback, and reconciliation race tests prove one legal transition and immutable
  evidence for every rejected contender.

## Predecessor handoff

This ticket is the required Phase D target for the action-mutation responsibility split recorded by
001V-C from `C-041`; `C-041` retains Stage 3 coordination semantics and this mandatory Stage 5 leaf
owns action-specific mutation integration.
