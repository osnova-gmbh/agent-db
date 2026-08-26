---
id: A-DB-025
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
  - A-027
  - A-069
  - A-DB-045
unlocks:
  - A-070
  - A-106
  - A-DB-026
  - A-DB-028
  - A-DB-046
  - A-DB-048
  - A-DB-049
  - A-DB-050
  - A-DB-051
  - A-DB-052
  - B-DB-008
  - B-DB-032
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-DB-025: Implement the scoped immutable `events` envelope

**Phase:** A — Executable foundation
**Track:** Canonical event schema
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-027`, `A-069`, `A-DB-045`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-070`, `A-DB-026`, `A-DB-028`, `A-DB-046`, `A-DB-048`, `A-DB-049`, `A-DB-050`, `A-DB-051`, `A-DB-052`, `B-DB-007`, `B-DB-008`, `B-DB-032`, `G-INV-001`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.1–10.5, 20.5, and 34 Stage 1
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement one immutable generic event envelope with explicit platform/tenant scope and separate stream membership.

## Required implementation

1. Store `id`, required `scope_kind`, nullable `tenant_id` present iff tenant scope, stable `event_type_id`, immutable published `event_type_version_id`, namespaced name, pinned encoding version, category, source/idempotency identities, occurred/recorded times, authenticated/effective and service attribution, correlation/causation, payload or immutable payload commitment, typed-extension commitment, payload/record hashes, and classification/retention profile versions.
2. Enforce `(event_type_id, event_type_version_id)` parent preservation and allowed category/payload contract.
3. Add separate null-safe source/idempotency uniqueness for platform and tenant scope.
4. Keep `occurred_at` informational. Store no case/run/execution sequence and no mutable stream head on `events`.
5. Reject update/delete through non-runtime-owned immutable guards; corrections append new events/assertions.
6. Platform events have `tenant_id = NULL`, cannot use `event_objects`, and use typed platform-link tables. Tenant events require tenant scope and tenant-preserving references.

## Required tests

- Insert canonical platform and tenant envelopes only through protected commands.
- Reject wrong tenant nullability, unpublished/mismatched type version, unsafe payload/category, duplicate scoped source identity, tenant object on platform event, mutable rewrite, and sequence/head columns.
- Prove RLS, indexes, typed foreign keys, grants, immutability, repeated migration, and checksum drift detection.

## Acceptance criteria

- One envelope represents each accepted occurrence; stream positions are separate immutable projections.
- `record_hash` inputs can be reconstructed exactly without stream positions or mutable metadata.
- Focused schema tests and the owning package lint/type-check pass.

## Handoff

Record migration checksum, exact columns/checks/unique keys, immutable guard, scope fixtures, type-version constraints, and link/stream consumers.
