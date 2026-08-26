---
id: B-DB-032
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
  - B-DB-026
unlocks:
  - A-108
  - A-CMD-024
  - B-036
  - B-077
  - B-083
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

# B-DB-032: Implement canonical `run_event_stream`

**Phase:** B — Stage 2 executable publication/query vertical
**Track:** Canonical event stream schema
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-071`, `A-DB-025`, `A-DB-046`, `B-DB-026`
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** `A-108`, `A-CMD-024`, `B-036`, `B-077`, `B-089`, `B-092`, `B-105`, `B-107`, `B-110`, `B-API-008`, `B-CMD-039`, `B-CMD-042`, `B-DB-028`, `B-DB-031`, `D-049`, `D-050`, `D-052`, `D-053`, `D-DB-001`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.3–10.5, 20.5, 24.2, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Create the caller-facing authoritative cursor across one run's lifecycle, work, and multiple executions.

## Required implementation

1. Add immutable `run_event_stream` positions with `tenant_id`, `run_id`, sequence, `event_id`, previous/resulting stream hashes, encoding/hash version, and recorded timestamp.
2. Enforce tenant-preserving foreign keys to the object-backed run and tenant-scoped event, unique `(tenant_id, run_id, sequence)`, and unique `(tenant_id, run_id, event_id)`.
3. Allocate positions only through the shared `event_stream_heads` identity for `stream_kind = 'run'`; `runs` exposes no independent next-sequence/hash allocator.
4. Require stable keyset cursors based on committed run sequence. Never synthesize run order from timestamps, queue order, or merged execution-local sequences.
5. Apply forced RLS, least-privilege query/append grants, immutable-row guards, and grant-filtered projection seams without implementing run ACL or HTTP semantics here.

## Required tests

- Append lifecycle/work events and events from multiple executions; verify one stable run cursor across restart.
- Reject duplicate sequence/event, cross-tenant run/event references, direct DML, timestamp/queue ordering, execution-sequence merge, and a second allocator.
- Race concurrent writers through the unified append and verify unique positions, valid hashes, permitted gaps, and no renumbering.

## Acceptance criteria

- `run_event_stream` is an immutable constrained projection over `event_stream_heads`.
- Every authorized run-events query can resume from one authoritative cursor across executions and restart.
- Focused schema/concurrency/RLS tests and the owning package lint/type-check pass.

## Handoff

Record the migration checksum, constraints, shared-head identity, cursor contract, grant-filtered query consumer, restart evidence, and all post-Q dependency consumers.
