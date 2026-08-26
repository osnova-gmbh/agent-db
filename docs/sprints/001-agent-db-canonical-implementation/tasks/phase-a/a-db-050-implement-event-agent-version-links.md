---
id: A-DB-050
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
  - B-DB-023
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

# A-DB-050: Implement typed `event_agent_versions` links

**Phase:** A — Executable foundation
**Track:** Canonical event schema
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-DB-025`, `B-DB-023`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-070`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.1 and 20.5
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Create immutable typed links from platform-scoped events to published immutable agent versions.

## Required implementation

1. Add `event_agent_versions(event_id, agent_definition_id, agent_version_id, role, commitment)` with composite foreign keys preserving the stable definition/version parent.
2. Require a platform event with `tenant_id IS NULL`; reject tenant scope and tenant object substitution.
3. Prevent a version from another definition, duplicate role links, mutable replacement, or arbitrary polymorphic IDs.
4. Commit the normalized link set through the event typed-extension commitment before hashing.
5. Deny runtime update/delete and direct insertion outside the unified append transaction.

## Required tests

- Link one platform publication event to its exact immutable definition/version pair.
- Reject cross-definition substitution, mutable/unpublished version, tenant event, duplicate role, mutation, and untyped UUID.
- Prove composite foreign keys, immutability, ownership, grants, indexes, and migration repeatability.

## Acceptance criteria

- Every version link preserves both stable definition and immutable version identity.
- Platform attribution never falls back to tenant objects or arbitrary IDs.

## Handoff

Record migration checksum, composite constraints, commitment normalization, negative cases, and least-privilege test outputs.
