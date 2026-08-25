# B-DB-007: Implement canonical `case_event_stream`

**Phase:** B — Cases and shared work
**Track:** Canonical event stream schema
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-071`, `A-DB-025`, `A-DB-046`, `B-002`
**Unlocks:** `A-108`, `A-CMD-024`, `B-005`, `B-077`, `D-049`, `D-050`, `D-052`, `D-053`, `D-DB-001`, `G-INV-001`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.3–10.5 and 20.5
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement immutable authoritative ordering/hash positions for each tenant case.

## Required implementation

1. Store `tenant_id`, `case_id`, sequence, `event_id`, previous/resulting hashes, encoding/hash version, and recorded timestamp.
2. Enforce tenant-preserving case/event foreign keys, unique `(tenant_id, case_id, sequence)`, and unique `(tenant_id, case_id, event_id)`.
3. Allocate only through the shared `event_stream_heads` `case` identity; cases expose no independent sequence/hash allocator.
4. Support one event in multiple legitimate case streams while preventing duplicate placement in one case.
5. Make positions immutable and forced-RLS protected; only unified append may insert them.

## Required tests

- Append one event to one and multiple case streams and verify independent canonical hashes.
- Race overlapping case writers and require complete sorted head locking, unique positions, rollback/retry, permitted gaps, and no reuse/renumbering.
- Reject cross-tenant case/event pairs, duplicate position/event, direct DML, timestamp ordering, mutation, deletion, and a case-local allocator.

## Acceptance criteria

- Case ordering is authoritative only by committed sequence from the shared head.
- Stream hashes match the `agentdb-event-v1` fixture contract.
- Focused schema/concurrency/RLS tests and the owning package lint/type-check pass.

## Handoff

Record migration checksum, constraints, shared-head identity, race/rollback traces, hash fixtures, grants, and append/anchor consumers.
