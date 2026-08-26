---
id: A-075
phase: A
stage: 1
executionPhase: A
kind: integration
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - A-071
  - A-DB-029
  - A-DB-046
  - A-DB-047
unlocks:
  - A-076
  - A-106
  - A-API-005
  - A-CMD-022
  - A-CMD-023
  - A-CMD-024
  - A-DB-030
  - D-048
  - D-049
  - D-050
  - D-052
  - D-053
  - D-DB-001
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-075: Integrate shared heads and platform/tenant audit streams

**Phase:** A — Executable foundation
**Track:** Immutable event foundation
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked` until every required leaf is complete
**Dependencies:** `A-071`, `A-DB-029`, `A-DB-046`, `A-DB-047`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-076`, `A-API-005`, `A-CMD-022`, `A-CMD-023`, `A-CMD-024`, `D-048`, `D-049`, `D-050`, `D-052`, `D-053`, `D-DB-001`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.3–10.5, 20.5, 21.2, and 34 Stage 1
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Integrate one `event_stream_heads` allocator with platform and tenant audit projections; remove the former per-stream-head model.

## Required integration

1. Verify exact null-safe tenant and platform head identities and concurrent first-platform-head creation.
2. Verify `platform_audit_stream` accepts only platform events with `tenant_id = NULL`; `tenant_audit_stream` accepts only matching tenant events.
3. Require both streams to use immutable positions, exact encoding/hash versions, unique sequence/event constraints, and the shared head.
4. Prove typed event-producing commands derive complete scope-appropriate audit participation and lock the full sorted stream set, even for a single-stream command.
5. Reject timestamp ordering, private allocators on tenant/platform resources, mutable positions, duplicate event placement, and partial event/position commits.

## Required leaves

- `A-DB-046` — shared stream-head allocator.
- `A-DB-047` — platform audit positions.
- `A-DB-029` — tenant audit positions.
- `A-071` — canonical encoding and hash formulas.

## Acceptance criteria

- Audit streams are constrained projections over one allocator.
- Platform and tenant scope/nullability cannot be confused under concurrency.
- Aggregate stream/hash tests and the owning package lint/type-check pass.

## Handoff

Record leaf evidence, lock traces, platform/tenant race fixtures, hash verification, reduced-assurance boundary, and downstream append/anchor consumers.
