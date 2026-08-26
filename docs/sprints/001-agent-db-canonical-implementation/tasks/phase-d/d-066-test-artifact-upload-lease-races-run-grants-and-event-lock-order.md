---
id: D-066
phase: D
stage: 5
executionPhase: D
kind: test
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - D-052
  - D-065
unlocks:
  - D-064
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-066: Test artifact upload lease races, run grants, and event lock ordering

**Phase:** D — Safe effects, context, and evidence
**Track:** Artifact and concurrency verification
**Kind:** `test`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `D-052`, `D-065`, the 001S unified append implementation, `event_stream_heads`, and `run_event_stream`
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** `D-064`
**Canonical source:** AgentDb Canonical Specification 1.1, §§13.7, 17, 21, 23.7, 33.6–33.7, and 34 Stage 5

## Objective

Prove deterministic fencing, authorization, cleanup, and lock ordering at the artifact-upload and
unified-event boundaries.

## Required tests

1. A stale lease token/generation cannot extend, finalize, abort, consume, or delete staged bytes
   after reallocation or takeover.
2. Orphan cleanup racing extension, finalization, abortion, and consumption loses safely; no
   finalized canonical object is deleted and no abandoned staging object escapes eventual cleanup.
3. Every allocate, extend, finalize, abort, consume, and cleanup path validates the current tenant
   run grant and exact artifact purpose/capability. Revocation between claim and commit fails closed.
4. Concurrent upload finalization and audit emission obey the canonical event lock order: acquire
   target/domain locks before sorted `event_stream_heads` locks, append through the 001S unified
   implementation, and place execution events through `run_event_stream` without lock inversion.
5. Inject barriers at claim, object verification, event-lock acquisition, canonical-row insertion,
   commit, and cleanup deletion; repeat each interleaving deterministically.

## Acceptance criteria

- Tests fail when generation comparison, run-grant reauthorization, object-version verification, or
  event lock ordering is removed.
- Durable assertions cover lease state, immutable artifact truth, audit events, and absence of
  forbidden deletion or duplicate finalization.
- Deadlock/timeout diagnostics identify the acquired lock sequence and all tested interleavings pass.

## Handoff

Record seeds, barrier schedules, fencing generations, run-grant revocation cases, lock traces, and
the focused test/lint/type-check commands and results.
