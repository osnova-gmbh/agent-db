---
id: A-DB-024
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
  - A-058
unlocks:
  - A-069
  - A-106
  - A-DB-045
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-DB-024: Implement stable `event_types`

**Phase:** A — Executable foundation
**Track:** Canonical event schema
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-058`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-069`, `A-DB-045`, `G-INV-001`
**Canonical source:** AgentDb Canonical Specification 1.1, §§8.2, 10.1, 20.5, and 34 Stage 1
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement `event_types` as the stable namespaced semantic identity; immutable schemas and publication metadata belong only to `event_type_versions`.

## Required implementation

1. Store stable identity `(owner_kind, owner_id, namespace, name)` and lifecycle/current-version projection only.
2. Enforce owner kind exactly `platform`, `tenant`, or `module`; exactly one matching `platform_authority_id`, `tenant_id`, or `module_version_id`; and normalized `owner_id` equality.
3. Use real typed foreign keys and scoped uniqueness. Reject owner-FK mismatch, mixed owners, and arbitrary polymorphic owner IDs.
4. Do not store a mutable schema version, payload schema, compatibility, checksum, or publication event on the stable row.
5. Add forward-only migration, forced RLS where tenant-owned, explicit platform/module read policy, least-privilege grants, indexes, and catalog tests.

## Required tests

- Create platform, tenant, and module stable identities and reject every owner-exclusivity violation.
- Reject duplicate scoped identity and any attempt to treat a mutable type head as an event's schema pin.
- Prove RLS, typed foreign keys, ownership/grants, repeated migration, and checksum drift detection.

## Acceptance criteria

- `event_types` is stable identity only and has one authoritative immutable-version family.
- Every owner path satisfies exact §8.2 typed-FK exclusivity.
- Focused schema tests and the owning package lint/type-check pass.

## Handoff

Record migration checksum, owner checks/foreign keys, uniqueness keys, RLS/grants, and the `A-DB-045` immutable-version dependency.
