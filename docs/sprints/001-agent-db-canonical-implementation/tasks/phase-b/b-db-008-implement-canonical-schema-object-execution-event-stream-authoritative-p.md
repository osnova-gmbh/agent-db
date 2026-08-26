---
id: B-DB-008
phase: B
stage: 2
executionPhase: B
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
  - A-DB-025
  - A-DB-046
  - B-031
unlocks:
  - A-108
  - A-CMD-024
  - B-036
  - B-077
  - B-083
  - D-049
  - D-050
  - D-052
  - D-053
  - D-DB-001
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-DB-008: Implement canonical `execution_event_stream`

**Phase:** B — Stage 2 executable publication/query vertical
**Track:** Canonical event stream schema
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-071`, `A-DB-025`, `A-DB-046`, `B-031`
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** `A-108`, `A-CMD-024`, `B-036`, `B-077`, `D-049`, `D-050`, `D-052`, `D-053`, `D-DB-001`, `G-INV-001`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.3–10.6, 12.1, and 20.5
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement immutable authoritative ordering/hash positions inside one execution.

## Required implementation

1. Store `tenant_id`, `execution_id`, sequence, `event_id`, previous/resulting hashes, encoding/hash version, and recorded timestamp.
2. Enforce tenant-preserving execution/event foreign keys, unique `(tenant_id, execution_id, sequence)`, and unique `(tenant_id, execution_id, event_id)`.
3. Allocate only through the shared `event_stream_heads` `execution` identity; `executions` exposes no independent next-sequence/current-hash allocator.
4. Keep execution-local ordering distinct from the caller-facing run cursor; runtime observations normally enter both run and execution streams in one append.
5. Make positions immutable and forced-RLS protected; only unified append may insert them.

## Required tests

- Append runtime observations to execution and run streams and verify independent canonical hashes.
- Race execution writers and require complete sorted head locking, unique positions, rollback/retry, permitted gaps, and no reuse/renumbering.
- Reject cross-tenant execution/event pairs, duplicate position/event, direct DML, timestamp/queue order, mutation, deletion, and an execution-local allocator.

## Acceptance criteria

- Execution ordering is authoritative only by committed shared-head sequence.
- The execution stream composes atomically with run and tenant audit participation.
- Focused schema/concurrency/RLS tests and the owning package lint/type-check pass.

## Handoff

Record migration checksum, constraints, shared-head identity, run/execution fixtures, race/rollback traces, hash outputs, grants, and anchor consumers.
