---
id: A-DB-045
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
  - A-DB-024
unlocks:
  - A-069
  - A-106
  - A-DB-025
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-DB-045: Implement immutable `event_type_versions`

**Phase:** A — Executable foundation
**Track:** Canonical event schema
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-DB-024`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-069`, `A-DB-025`
**Canonical source:** AgentDb Canonical Specification 1.1, §§8.2, 10.1, 20.5, and 34 Stage 1
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Create the immutable published-version table for stable `event_types`; operational events must pin this identity rather than a mutable type head.

## Required implementation

1. Add a forward-only checksummed migration for `event_type_versions` with stable parent `event_type_id`, unique semantic version, payload schema, compatibility metadata, allowed categories, classification and retention defaults, checksum, publisher/release provenance, lifecycle, and immutable publication event.
2. Enforce the §8.2 owner pattern inherited from `event_types`: exactly one matching `platform_authority_id`, `tenant_id`, or `module_version_id`; normalized `owner_id`; and platform/tenant/module publication authority.
3. Require `(event_type_id, id)` and `(event_type_id, semantic_version)` uniqueness so an event cannot substitute a version from another stable type.
4. Reject runtime `UPDATE` and general `DELETE`; publication and retirement occur only through governed commands, never by rewriting a published row.
5. Add forced RLS, least-privilege grants, supporting indexes, and catalog introspection tests.

## Required tests

- Publish one platform, tenant, and module version through the authorized paths.
- Reject owner-FK mismatch, duplicate semantic version, mutable publication, unauthorized publisher, and a version attached to the wrong stable type.
- Prove repeated migration, checksum drift detection, RLS, ownership, grants, and immutability.

## Acceptance criteria

- Every event type version is immutable, published, owner-valid, and tied to exactly one stable `event_types` row.
- No mutable schema/version fields remain on `event_types` or `events`.
- Focused schema tests and the owning package lint/type-check pass.

## Handoff

Record the migration identifier and checksum, constraints and indexes, publication-authority cases, least-privilege role, and focused command outputs.
