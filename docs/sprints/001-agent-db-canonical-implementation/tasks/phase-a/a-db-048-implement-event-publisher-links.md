---
id: A-DB-048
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

# A-DB-048: Implement typed `event_publishers` links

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

Create immutable typed links from platform-scoped events to canonical publishers.

## Required implementation

1. Add `event_publishers(event_id, publisher_id, role, commitment)` with real foreign keys to `events` and `publishers`.
2. Require the linked event to be platform-scoped with `tenant_id IS NULL`; reject tenant events and tenant objects.
3. Define stable role/check constraints and uniqueness that prevent duplicate attribution of one publisher in one role.
4. Include the typed-extension commitment in the event's `agentdb-event-v1` commitment before `record_hash` is computed.
5. Deny runtime update/delete and creation outside the unified append transaction.

## Required tests

- Link one platform publication event to its publisher.
- Reject a tenant event, nonexistent/wrong publisher, duplicate role link, post-append mutation, and arbitrary UUID/polymorphic replacement.
- Prove foreign keys, immutability, ownership, grants, indexes, and migration repeatability.

## Acceptance criteria

- Publisher attribution uses only `event_publishers` with a real publisher foreign key.
- No tenant object or generic resource identifier substitutes for the typed link.

## Handoff

Record migration checksum, foreign keys, commitment shape, negative cases, and least-privilege test outputs.
