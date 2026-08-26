---
id: A-DB-051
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

# A-DB-051: Implement typed `event_deployment_pools` links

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

Create immutable typed links from platform-scoped events to deployment pools.

## Required implementation

1. Add `event_deployment_pools(event_id, agent_deployment_pool_id, role, commitment)` with real foreign keys to `events` and `agent_deployment_pools`.
2. Require a platform event with `tenant_id IS NULL`; reject tenant scope, tenant objects, and pool aliases.
3. Enforce role and duplicate-link constraints and include the normalized link in the typed-extension commitment.
4. Deny runtime update/delete and direct insertion outside the unified append transaction.

## Required tests

- Link one platform pool lifecycle event to its canonical pool.
- Reject tenant scope, nonexistent/mismatched pool, duplicate role, mutation, fabricated tenant object, and arbitrary polymorphic ID.
- Prove foreign keys, immutability, ownership, grants, indexes, and migration repeatability.

## Acceptance criteria

- Pool attribution is a typed immutable platform link with a real foreign key.
- No tenant or untyped resource representation is accepted.

## Handoff

Record migration checksum, constraints, commitment normalization, negative cases, and least-privilege test outputs.
