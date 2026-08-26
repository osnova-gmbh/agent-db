---
id: A-DB-028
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
unlocks:
  - A-074
  - A-106
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-DB-028: Implement immutable `event_relationships`

**Phase:** A — Executable foundation
**Track:** Canonical event schema
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-DB-025`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-074`, `G-INV-001`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.2, 10.5, and 20.5
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement append-only non-causal/derived relationship assertions between events.

## Required implementation

1. Store tenant-preserving source/target events, relationship type, provenance, confidence, observed/inferred status, authoring event, and canonical assertion hash.
2. Reserve direct producer causation for `events.causation_event_id`; an `inferred_cause` can supplement but never replace it.
3. Require every relationship to be created by an attributed event and preserve scope/tenant across all event references.
4. Reject update/delete and direct runtime insertion; correction or supersession is represented by another immutable assertion/event.
5. Add forced RLS, least-privilege grants, indexes, and canonical-hash tests.

## Required tests

- Add observed and inferred relationships with provenance and hashes.
- Reject cross-scope/tenant references, inferred overwrite of producer causation, invalid confidence/type, unattributed author, mutation, and deletion.
- Prove RLS, foreign keys, grants, indexes, immutable guards, and migration repeatability.

## Acceptance criteria

- Relationship assertions remain immutable evidence and cannot rewrite producer causation.
- Every relationship hash and authoring event is reproducible.
- Focused schema tests and the owning package lint/type-check pass.

## Handoff

Record migration checksum, foreign keys/checks, causation separation, hash fixtures, immutable guard, and integrity/query consumers.
