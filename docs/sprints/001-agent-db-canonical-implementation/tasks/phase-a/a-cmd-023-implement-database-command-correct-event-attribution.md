---
id: A-CMD-023
phase: A
stage: 1
executionPhase: A
kind: command-leaf
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-072
  - A-074
  - A-075
  - A-CMD-024
unlocks:
  - A-073
  - A-106
  - A-API-005
  - D-052
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-CMD-023: Implement `correct_event_attribution`

**Phase:** A — Executable foundation
**Track:** Canonical event command boundary
**Kind:** `command-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-072`, `A-074`, `A-075`, `A-CMD-024`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-073`, `A-API-005`, `D-052`, `G-INV-001`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.2–10.5, 21.2–21.3, and 23.5
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Append an authorized correction event and immutable attribution assertions without mutating the target event or historical links.

## Required implementation

1. Establish trusted tenant/principal context, lock the target event advisory identity, and reload each exact current tuple head.
2. Accept only `add`/`retract` assertions that supersede the current terminal assertion; preallocate assertion/event IDs and reject stale or branched successors.
3. Include every authored correction assertion in sorted `agentdb-event-v1` `record_hash`.
4. Derive and append to tenant audit plus every affected case/run/execution stream through `A-CMD-024`; advance effective heads in the same transaction.
5. Preserve the original event, assertions, relationships, and positions. Represent any relationship/correction semantics with new append-only records.
6. Return identical replay with existing event/positions; reject changed commitment, cross-tenant target, unauthorized correction, stale head, and serialization conflict with stable results.

## Required tests

- Add and retract attribution and verify only the effective view changes.
- Race two corrections to one tuple and require one winner, a stale-head conflict, no branch, and no partial stream/head changes.
- Reject platform events, cross-tenant objects, mutation/deletion, missing affected streams, and assertion omission from `record_hash`.
- Prove identical/conflicting replay, rollback, and target-lock ordering.

## Acceptance criteria

- Corrections append canonical history and never rewrite the original fact or position.
- Every affected stream and effective head changes atomically with the correction event.
- Focused command/concurrency tests and the owning package lint/type-check pass.

## Handoff

Record signature/version, advisory-lock key, tuple-head traces, authored assertion/hash fixtures, stream positions, race/replay results, and QA handoffs.
