---
id: A-DB-047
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
  - B-077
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

# A-DB-047: Implement `platform_audit_stream`

**Phase:** A — Executable foundation
**Track:** Canonical event schema
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-071`, `A-DB-046`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-075`, `A-108`, `A-CMD-024`, `B-077`, `D-049`, `D-050`, `D-052`, `D-053`, `D-DB-001`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.1, 10.3–10.5, and 20.5
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Create the authoritative platform-scoped audit stream for publication, pool, worker, security, governance, and correction events.

## Required implementation

1. Add immutable positions with `scope_kind = 'platform'`, `tenant_id IS NULL`, platform stream identity, sequence, `event_id`, previous hash, resulting hash, encoding/hash version, and recorded timestamp.
2. Require unique `(stream_kind, stream_id, sequence)` and `(stream_kind, stream_id, event_id)` identities and a foreign key to a platform-scoped event.
3. Allocate every position only through `event_stream_heads`; this table exposes no head columns and no allocator.
4. Deny tenant object attribution and arbitrary polymorphic resource IDs. Platform resources are represented only through the five typed event-link tables.
5. Reject runtime mutation/deletion and direct append outside the unified canonical append command.

## Required tests

- Append publication and pool/worker platform events with `tenant_id = NULL` and verify ordered hashes.
- Reject a fabricated tenant, tenant object link, tenant head, duplicate sequence/event, direct DML, and a second allocator.
- Race concurrent first platform appends and prove one shared head with stable ordering.

## Acceptance criteria

- Platform events never fabricate tenant scope and always enter `platform_audit_stream`.
- Positions are immutable projections of the shared head allocator.
- Focused schema/concurrency tests and the owning package lint/type-check pass.

## Handoff

Record migration checksum, constraints, shared-head dependency, concurrency evidence, least-privilege role, and trusted-anchor consumers.
