---
id: A-074
phase: A
stage: 1
executionPhase: A
kind: integration
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - A-070
  - A-DB-028
unlocks:
  - A-106
  - A-API-005
  - A-CMD-023
  - A-CMD-024
  - D-052
  - D-QA-001
  - D-QA-002
  - D-QA-004
  - D-QA-007
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-074: Integrate append-only event relationships

**Phase:** A — Executable foundation
**Track:** Immutable event foundation
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked` until every required leaf is complete
**Dependencies:** `A-070`, `A-DB-028`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-API-005`, `A-CMD-023`, `A-CMD-024`, `D-052`, `D-FR-014`, `D-QA-001`, `D-QA-002`, `D-QA-004`, `D-QA-007`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.2, 10.5, and 33.4
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Integrate immutable observed/inferred event relationships while preserving producer-recorded causation.

## Required integration

1. Compose relationship assertions with the generic event envelope, attribution, canonical hash, and authorization boundaries.
2. Keep direct causation only on the producer-recorded event edge.
3. Require provenance, confidence, observed/inferred marker, authoring event, and canonical relationship hash.
4. Prove corrections/supersession append new assertions and never rewrite or delete old ones.
5. Reject inferred-cause replacement, cross-tenant disclosure, arbitrary polymorphic targets, and unattributed relationship writes.

## Required leaf

- `A-DB-028` — immutable relationship assertion schema.

## Acceptance criteria

- Relationships are queryable immutable evidence, not mutable graph edges.
- Producer causation remains authoritative and distinguishable from inference.
- Aggregate relationship/integrity tests and the owning package lint/type-check pass.

## Handoff

Record leaf evidence, observed/inferred fixtures, causation-preservation tests, authorization results, and exact QA behavior handed to `001U`.
