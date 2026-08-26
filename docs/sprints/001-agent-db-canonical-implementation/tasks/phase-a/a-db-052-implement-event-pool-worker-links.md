---
id: A-DB-052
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
  - B-DB-024
unlocks:
  - A-070
  - A-106
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-DB-052: Implement typed `event_pool_workers` links

**Phase:** A — Executable foundation
**Track:** Canonical event schema
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-DB-025`, `B-DB-024`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-070`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.1 and 20.5
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Create immutable typed links from platform-scoped events to canonical pool-worker identities.

## Required implementation

1. Add `event_pool_workers(event_id, agent_deployment_pool_id, pool_worker_identity_id, role, commitment)` with composite foreign keys preserving the worker's pool.
2. Require a platform event with `tenant_id IS NULL`; reject tenant scope and caller-selected tenant/installation context.
3. Reject a worker from another pool, duplicate role link, mutable replacement, fabricated tenant object, and arbitrary polymorphic ID.
4. Include the normalized link set in the typed-extension commitment and deny writes outside the unified append transaction.

## Required tests

- Link one platform worker authentication/lifecycle event to its exact pool/worker pair.
- Reject cross-pool substitution, tenant event, duplicate role, mutation, nonexistent worker, and untyped UUID.
- Prove composite foreign keys, immutability, ownership, grants, indexes, and migration repeatability.

## Acceptance criteria

- Worker attribution preserves its canonical pool relationship and remains platform-scoped.
- No caller-provided tenant context or generic object link is accepted.

## Handoff

Record migration checksum, composite constraints, commitment normalization, negative cases, and least-privilege test outputs.
