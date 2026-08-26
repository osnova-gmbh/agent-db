---
id: A-DB-026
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
  - A-060
  - A-DB-025
unlocks:
  - A-072
  - A-106
  - A-DB-027
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-DB-026: Implement immutable `event_objects` assertions

**Phase:** A — Executable foundation
**Track:** Canonical event schema
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-060`, `A-DB-025`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-072`, `A-DB-027`, `G-INV-001`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.2, 10.5, and 20.5
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement the tenant-scoped append-only attribution-assertion ledger for generic events.

## Required implementation

1. Store `assertion_id`, `tenant_id`, target event/object identities, role, `add`/`retract`, asserting event, optional superseded assertion, metadata, and canonical assertion hash.
2. Preserve tenant across target event, object, asserting event, and superseded assertion with composite foreign keys.
3. Permit one root chain per `(tenant_id, target_event_id, object_id, role)` and at most one successor for any assertion.
4. Initial assertions target and are authored by the new event, are included in sorted `record_hash` input, and commit in the same append transaction.
5. Platform events cannot use this table. Deny runtime update/delete and inserts outside typed append/correction commands.

## Required tests

- Insert initial multi-object attribution atomically with a tenant event.
- Reject platform events, cross-tenant references, duplicate roots/successors, invalid role/operation, post-append mutation, and unattested inserts.
- Verify canonical assertion hashes, RLS, grants, indexes, immutable guards, and migration repeatability.

## Acceptance criteria

- Attribution corrections append assertions; no original link is edited or deleted.
- The complete authored assertion set is reproducible for `record_hash`.
- Focused schema tests and the owning package lint/type-check pass.

## Handoff

Record migration checksum, chain constraints, tenant-preserving foreign keys, immutable guard, hash fixture, and projection/command consumers.
