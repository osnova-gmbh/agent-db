---
id: A-093
phase: A
stage: 1
executionPhase: A
kind: verification
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-091
unlocks:
  - A-106
  - B-092
  - B-CMD-042
  - B-DB-031
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-093: Verify Stage 1 generic-event and attribution integrity

**Phase:** A — storage grouping only
Canonical stage: 1
**Track/profile:** baseline
**Owning Stage gate:** `A-106`
**Kind:** `verification`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** [`A-091`](a-091-add-the-complete-phase-a-two-tenant-isolation-suite.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-106`](a-106-run-and-record-the-phase-a-gate.md)
**Canonical source:** `§§10, 33.4, 34 Stage 1`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Provide Stage 1 gate-support evidence for immutable generic events, typed attribution and correction, platform/tenant audit ordering, and canonical append behavior. This verification ticket is not a separate release-gate identity.

## Ordering and membership authority

Stage 0 (`A-091`) must be complete. 001D materializes final membership for `A-106`; 001X reconciles the final map and READMEs. The checks named here are seed semantics, not `gateMemberships` or `requiredLeaves`.

## Required commands and evidence

1. Run `node scripts/check-normative-spec.mjs`.
2. Run `pnpm run gate:stage-1 -- --section events`.
3. Record immutable-update/delete denial, attribution-correction append behavior, typed platform/tenant links, canonical encoding/hash fixtures, sorted stream-head locking, idempotent retry/conflict, rollback, and concurrent ordering reports with checksums.
4. Record the 001D membership-evidence checksum without copying a final member list.

## Baseline-negative behavior

The signed baseline profile is required. Unaccepted optional event projections remain absent and affected APIs return `capability_not_installed`.
