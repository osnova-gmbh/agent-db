---
id: E-053
phase: E
stage: 6
executionPhase: E
kind: implementation
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - E-052
unlocks:
  - B-PRO-018
  - E-010
  - E-011
  - E-012
  - E-016
  - E-017
  - E-018
  - E-019
  - E-020
  - E-021
  - E-022
  - E-023
  - E-024
  - E-025
  - E-026
  - E-027
  - E-028
  - E-029
  - E-030
  - E-031
  - E-032
  - E-033
  - E-034
  - E-035
  - E-036
  - E-037
  - E-038
  - E-039
  - E-040
  - E-041
  - E-042
  - E-043
  - E-044
  - E-045
  - E-046
  - E-047
  - E-048
  - E-049
  - E-050
  - E-API-002
  - E-API-005
  - E-API-006
  - E-CMD-001
  - E-CMD-002
  - E-CMD-003
  - E-CMD-004
  - E-CMD-005
  - E-CMD-006
  - E-CMD-007
  - E-CMD-008
  - E-CMD-009
  - E-CMD-010
  - E-CMD-011
  - E-CMD-012
  - E-CMD-013
  - E-CMD-014
  - E-DB-001
  - E-DB-004
  - E-DB-005
  - E-DB-006
  - E-DB-007
  - E-DB-008
  - E-QA-001
  - F-001
  - F-002
  - F-003
  - F-004
  - F-005
  - F-006
  - F-007
  - F-008
  - F-009
  - F-010
  - F-011
  - F-012
  - F-013
  - F-014
  - F-015
  - F-016
  - F-017
  - F-018
  - F-019
  - F-020
  - F-021
  - F-022
  - F-023
  - F-024
  - F-025
  - F-026
  - F-027
  - F-028
  - F-029
  - F-031
  - F-032
  - F-033
  - F-034
  - F-CMD-001
  - F-CMD-002
  - F-CMD-003
  - F-CMD-004
  - F-DB-001
  - F-DB-002
  - F-DB-003
  - F-DB-004
  - F-DB-005
  - F-DB-006
  - F-FR-035
  - F-FR-036
  - F-FR-038
  - F-FR-039
  - F-FR-041
  - F-QA-002
  - F-QA-003
  - F-QA-004
  - F-QA-005
  - F-QA-006
  - F-QA-007
  - F-QA-008
  - F-QA-009
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# E-053: Implement signed capability-profile acceptance

**Phase:** E — storage grouping only  
**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `baseline`  
**Optional:** `no`  
**Owning Stage gate:** `F-034`  
**Kind:** `implementation`  
**Status:** `ready` when E-052 is complete  
**Dependencies:** [`E-052`](e-052-define-the-signed-capability-profile-manifest.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Canonical source:** AgentDb Canonical Specification 1.1 §§18.8, 20.10–20.11, 30, 33.7, 34 Stage 6

## Objective

Authenticate, verify, and durably record a signed capability-profile acceptance before the migrator activates any selected optional physical contract.

## Required workflow

1. Load the immutable E-052 manifest and verify its signature, signer authority, canonical version, named selected capabilities, manifest checksum, and every artifact checksum.
2. Reject unknown, expired, downgraded, altered, partially verified, or tenant-mismatched profiles without DDL or catalog change.
3. Durably record the accepted tenant/profile/version/checksum and audit evidence before dispatching the migrator under separate migration authority.
4. Install only families declared by that accepted profile; preserve physical absence and exact `capability_not_installed` behavior for every unselected family.
5. Mark installed/active only after migrations, catalog, schema snapshot, OpenAPI, SDK artifacts, and tests agree; rollback or partial DDL never reports acceptance or installation.

## Acceptance criteria

- [ ] Acceptance is authenticated, idempotent, monotonic, tenant-bound, signature-verified, version-verified, selection-verified, and checksum-verified.
- [ ] No optional migration starts before the durable acceptance record commits.
- [ ] Tamper, replay, version drift, checksum drift, and partial-migration fixtures fail closed.
- [ ] A selected-profile test installs only its declared family and proves all generated artifacts agree.
