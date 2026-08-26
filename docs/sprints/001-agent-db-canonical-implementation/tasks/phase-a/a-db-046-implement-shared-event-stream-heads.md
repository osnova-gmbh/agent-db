---
id: A-DB-046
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
  - A-DB-025
unlocks:
  - A-075
  - A-106
  - A-108
  - A-CMD-024
  - A-DB-029
  - A-DB-047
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
  - B-DB-008
  - B-DB-028
  - B-DB-031
  - B-DB-032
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

# A-DB-046: Implement shared `event_stream_heads`

**Phase:** A — Executable foundation
**Track:** Canonical event schema
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-DB-025`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-075`, `A-108`, `A-CMD-024`, `A-DB-029`, `A-DB-047`, `B-036`, `B-077`, `B-089`, `B-092`, `B-105`, `B-107`, `B-110`, `B-API-008`, `B-CMD-039`, `B-CMD-042`, `B-DB-007`, `B-DB-008`, `B-DB-028`, `B-DB-031`, `B-DB-032`, `D-048`, `D-049`, `D-050`, `D-052`, `D-053`, `D-DB-001`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.3–10.5, 20.5, and 21.2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement the only mutable allocator for platform, tenant, case, run, and execution event streams.

## Required implementation

1. Create `event_stream_heads` with `scope_kind`, nullable `tenant_id`, `stream_kind`, `stream_id`, next sequence, current hash, encoding/hash version, and compare-and-set version.
2. Enforce exact scope nullability: tenant heads require `tenant_id`; platform heads require `tenant_id IS NULL`.
3. Add separate partial unique keys for tenant `(tenant_id, stream_kind, stream_id)` and platform `(stream_kind, stream_id)` identities.
4. Provide the protected ensure-and-lock primitive: `INSERT ... ON CONFLICT` against the applicable partial key, followed by `SELECT ... FOR UPDATE`.
5. Deny direct runtime DML. Case, run, and execution rows may expose constrained projections only; they never own `next_event_sequence`, current stream hash, or a second allocator.

## Required tests

- Race concurrent first appends to one platform stream and prove exactly one head and one lock identity.
- Reject duplicate tenant/platform heads, wrong tenant nullability, mixed scope, unsupported stream kind, direct runtime DML, and independent per-stream allocators.
- Prove compare-and-set conflict behavior, least-privilege ownership/grants, indexes, and repeated migration.

## Acceptance criteria

- Every canonical stream position is allocated through one `event_stream_heads` row.
- Null-safe platform uniqueness remains correct under concurrency.
- Focused schema/concurrency tests and the owning package lint/type-check pass.

## Handoff

Record migration checksum, partial-index predicates, lock primitive signature, concurrency traces, role/grant assertions, and all consumers of the shared allocator.
