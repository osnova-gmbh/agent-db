---
id: A-069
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
  - A-DB-024
  - A-DB-045
unlocks:
  - A-070
  - A-092
  - A-106
  - A-CMD-022
  - A-DB-025
  - C-011
  - C-DB-004
  - C-DB-005
  - E-003
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-069: Integrate stable event types and immutable versions

**Phase:** A — Executable foundation
**Track:** Immutable event foundation
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked` until every required leaf is complete
**Dependencies:** `A-DB-024`, `A-DB-045`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-070`, `A-092`, `A-CMD-022`, `A-DB-025`, `C-011`, `C-DB-004`, `C-DB-005`, `E-003`
**Canonical source:** AgentDb Canonical Specification 1.1, §§8.2, 10.1, 20.5, 33.10, and 34 Stage 1
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Integrate one stable `event_types` identity with immutable published `event_type_versions`; remove the former mutable-type/schema-version model.

## Required integration

1. Verify exact platform/tenant/module owner-FK exclusivity and scoped stable uniqueness.
2. Verify immutable versions carry semantic version, payload schema, compatibility, allowed categories, classification/retention defaults, checksum, publication provenance/event, and lifecycle.
3. Require platform versions from signed AgentDb releases, module versions from signed module releases, and tenant versions from the governed schema workflow.
4. Ensure every downstream event command accepts/pins a published `event_type_version_id` whose stable parent equals `event_type_id`.
5. Add aggregate tests that fail for mutable publication, owner mismatch, cross-type version substitution, invalid category/payload, or ungoverned publisher.

## Required leaves

- `A-DB-024` — stable type identity.
- `A-DB-045` — immutable published versions.

## Acceptance criteria

- No active ticket instructs implementers to place schema version or payload schema on the stable type or event row.
- Operational events pin an immutable published type version.
- Aggregate schema/publication tests and the owning package lint/type-check pass.

## Handoff

Record leaf evidence, publication-authority matrix, stable/version IDs returned by fixtures, negative cases, and all downstream consumers.
