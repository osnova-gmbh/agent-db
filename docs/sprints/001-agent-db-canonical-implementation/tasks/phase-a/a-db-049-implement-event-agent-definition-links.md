---
id: A-DB-049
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

# A-DB-049: Implement typed `event_agent_definitions` links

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

Create immutable typed links from platform-scoped events to stable agent definitions.

## Required implementation

1. Add `event_agent_definitions(event_id, agent_definition_id, role, commitment)` with real foreign keys to `events` and stable `agent_definitions`.
2. Require a platform event with `tenant_id IS NULL`; reject tenant scope and tenant object substitution.
3. Enforce role and duplicate-link constraints and commit the normalized link set through the event typed-extension commitment.
4. Deny runtime update/delete and direct insertion outside the unified append transaction.

## Required tests

- Link one platform definition lifecycle event to the stable definition.
- Reject a tenant event, version ID in the stable-definition column, nonexistent definition, duplicate role, mutation, and arbitrary polymorphic ID.
- Prove foreign keys, immutability, ownership, grants, indexes, and migration repeatability.

## Acceptance criteria

- Definition attribution remains typed, immutable, platform-scoped, and distinct from version attribution.
- No fabricated tenant object or untyped UUID can represent an agent definition.

## Handoff

Record migration checksum, foreign keys, commitment normalization, negative cases, and least-privilege test outputs.
