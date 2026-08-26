---
id: A-DB-029
phase: A
stage: 1
executionPhase: A
kind: schema-leaf
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-071
  - A-DB-046
unlocks:
  - A-075
  - A-106
  - A-108
  - A-CMD-024
  - B-036
  - B-077
  - B-089
  - B-092
  - B-105
  - B-107
  - B-110
  - B-API-008
  - B-CMD-039
  - B-CMD-042
  - B-DB-028
  - B-DB-031
  - D-049
  - D-050
  - D-051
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

# A-DB-029: Implement canonical `tenant_audit_stream`

**Phase:** A — Executable foundation
**Track:** Canonical event schema
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-071`, `A-DB-046`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-075`, `A-108`, `A-CMD-024`, `B-036`, `B-077`, `B-089`, `B-092`, `B-105`, `B-107`, `B-110`, `B-API-008`, `B-CMD-039`, `B-CMD-042`, `B-DB-028`, `B-DB-031`, `D-049`, `D-050`, `D-051`, `D-052`, `D-053`, `D-DB-001`, `G-INV-001`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.3–10.5 and 20.5
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement immutable tenant audit positions for security, governance, admission, and correction events.

## Required implementation

1. Store `tenant_id`, tenant audit stream identity, sequence, event ID, previous/resulting hashes, encoding/hash version, and recorded timestamp.
2. Enforce unique `(tenant_id, stream_kind, stream_id, sequence)` and `(tenant_id, stream_kind, stream_id, event_id)` plus tenant-preserving event foreign keys.
3. Allocate only through the tenant partial identity in `event_stream_heads`; expose no local next-sequence/current-hash allocator.
4. Make positions immutable, forced-RLS protected, and writable only by the unified append transaction.
5. Preserve permitted gaps, never reuse/renumber positions, and require production trusted-anchor coverage.

## Required tests

- Append tenant security/governance, admission, and correction events with valid hashes.
- Reject platform/wrong-tenant events, duplicate sequence/event, direct DML, local allocator columns, timestamp ordering, mutation, and deletion.
- Race concurrent writers and prove unique positions, valid shared head, stable retries, RLS, grants, and migration repeatability.

## Acceptance criteria

- Tenant audit uses the shared allocator and exact `agentdb-event-v1` stream hash.
- Every tenant event requiring independent integrity participates atomically.
- Focused schema/concurrency tests and the owning package lint/type-check pass.

## Handoff

Record migration checksum, shared-head identity, constraints/RLS/grants, concurrency trace, hash fixtures, and anchor/append consumers.
