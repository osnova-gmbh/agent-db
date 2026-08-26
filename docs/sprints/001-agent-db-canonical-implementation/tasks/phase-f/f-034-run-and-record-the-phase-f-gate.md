---
id: F-034
phase: F
stage: 6
executionPhase: F
kind: gate
optional: true
profile: selected-capability
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: gate
dispatchable: false
dependencies:
  - D-064
  - E-051
unlocks:
  - G-070
  - G-072
parent: null
parentScheduling: none
requiredLeaves:
  - B-DEC-016
  - B-PRO-011
  - B-PRO-018
  - E-001
  - E-002
  - E-003
  - E-004
  - E-005
  - E-006
  - E-007
  - E-008
  - E-009
  - E-010
  - E-011
  - E-012
  - E-013
  - E-014
  - E-015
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
  - E-051
  - E-052
  - E-053
  - E-API-002
  - E-API-003
  - E-API-004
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
  - E-DB-002
  - E-DB-003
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
  - F-030
  - F-031
  - F-032
  - F-033
  - F-035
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
  - F-DEC-026
  - F-DEC-027
  - F-FR-034
  - F-FR-035
  - F-FR-036
  - F-FR-037
  - F-FR-038
  - F-FR-039
  - F-FR-040
  - F-FR-041
  - F-NFR-007
  - F-PRO-027
  - F-PRO-028
  - F-PRO-029
  - F-QA-001
  - F-QA-002
  - F-QA-003
  - F-QA-004
  - F-QA-005
  - F-QA-006
  - F-QA-007
  - F-QA-008
  - F-QA-009
gateMemberships: []
resources: []
migrationSlot: null
---

# F-034: Release Stage 6 — optional domain modules and governed evolution

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `selected-capability`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** F — storage grouping only
**Kind:** `gate`
**Status:** `ready` only after 001D materializes final membership and all effective prerequisites complete
**Dependencies:** [`D-064`](../phase-d/d-064-run-and-record-the-phase-d-gate.md), [`E-051`](../phase-e/e-051-run-and-record-the-phase-e-gate.md)
**requiredLeaves:** ["B-DEC-016","B-PRO-011","B-PRO-018","E-001","E-002","E-003","E-004","E-005","E-006","E-007","E-008","E-009","E-010","E-011","E-012","E-013","E-014","E-015","E-016","E-017","E-018","E-019","E-020","E-021","E-022","E-023","E-024","E-025","E-026","E-027","E-028","E-029","E-030","E-031","E-032","E-033","E-034","E-035","E-036","E-037","E-038","E-039","E-040","E-041","E-042","E-043","E-044","E-045","E-046","E-047","E-048","E-049","E-050","E-051","E-052","E-053","E-API-002","E-API-003","E-API-004","E-API-005","E-API-006","E-CMD-001","E-CMD-002","E-CMD-003","E-CMD-004","E-CMD-005","E-CMD-006","E-CMD-007","E-CMD-008","E-CMD-009","E-CMD-010","E-CMD-011","E-CMD-012","E-CMD-013","E-CMD-014","E-DB-001","E-DB-002","E-DB-003","E-DB-004","E-DB-005","E-DB-006","E-DB-007","E-DB-008","E-QA-001","F-001","F-002","F-003","F-004","F-005","F-006","F-007","F-008","F-009","F-010","F-011","F-012","F-013","F-014","F-015","F-016","F-017","F-018","F-019","F-020","F-021","F-022","F-023","F-024","F-025","F-026","F-027","F-028","F-029","F-030","F-031","F-032","F-033","F-035","F-CMD-001","F-CMD-002","F-CMD-003","F-CMD-004","F-DB-001","F-DB-002","F-DB-003","F-DB-004","F-DB-005","F-DB-006","F-DEC-026","F-DEC-027","F-FR-034","F-FR-035","F-FR-036","F-FR-037","F-FR-038","F-FR-039","F-FR-040","F-FR-041","F-NFR-007","F-PRO-027","F-PRO-028","F-PRO-029","F-QA-001","F-QA-002","F-QA-003","F-QA-004","F-QA-005","F-QA-006","F-QA-007","F-QA-008","F-QA-009"]
**gateMemberships:** []
**Unlocks:** [`G-072`](../phase-g/g-072-run-and-record-the-phase-g-and-final-release-gate.md)
**Canonical source:** `§34 Stage 6`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Release exactly canonical Stage 6. The phase directory is a storage grouping and does not assign delivery order, membership, profile, or authority.

## Ordering and membership authority

- This immutable gate identity represents Stage 6 only.
- Required earlier gate identities: Stage 5 (`D-064`) plus the same-stage baseline-negative check (`E-051`).
- A gate may consume only its own-stage work and completed earlier-stage evidence.
- This ticket freezes identity, ordering, exit behavior, profile preconditions, commands, and evidence shape only.
- 001D alone materializes final `gateMemberships` and `requiredLeaves` from the post-001C tree and operation ledgers.
- 001X subsequently replays the seed and all ledgers, validates 001D membership, and rebuilds the final stage map and READMEs.
- Any ticket families named below describe seed semantics for review; they are not a final member list.

## Canonical exit behavior

Before profile acceptance, optional capabilities are absent and return `capability_not_installed`; after a signed profile is accepted, catalog consistency, tenant isolation, immutable approval, and migration-safety tests all pass without delaying the Stage 2 publication/run vertical.

## Profile preconditions and baseline-negative behavior

- E-051 baseline-negative evidence is mandatory and current before any positive Stage 6 path runs.
- A positive run requires a signature-verified, checksummed profile manifest that names the exact selected family.
- Only declared optional physical contracts may be installed; unselected families remain absent and return `capability_not_installed`.
- Baseline catalog/manifest and denial evidence remain mandatory but are not converted into optional positive members.

## Required commands

Run from the repository root and fail closed on any nonzero exit:

1. `node scripts/check-normative-spec.mjs`
2. `pnpm run gate:stage-6 -- --profile <signed-profile-manifest>`
3. `pnpm run lint`
4. `pnpm run typecheck`

The stage runner is a required implementation artifact. A missing runner, skipped suite, stale profile manifest, or unchecksummed report fails the gate.

## Required evidence

- the exact command, exit code, UTC execution time, and complete machine-readable report for every required command;
- the canonical specification version/checksum and the signed capability-profile/manifest checksum used by the run;
- the final membership-evidence checksum emitted by 001D, without copying its member list into this ticket; and
- a non-authoritative seed-to-final reconciliation reference that 001X can replay without treating an A–G directory or README as membership authority.

## Acceptance

- [ ] The expanded semantic catalog or selected module/ingestion/analytics/learning/governance family is activated only after profile acceptance.
- [ ] Schema, migration, catalog, OpenAPI, SDK, and tests agree with the accepted profile; failed or partial DDL never reports active/installed.
- [ ] The evidence identifies this one gate ID/stage pair and contains no pre-001D final membership claim.
- [ ] No later-stage or unaccepted-profile contract is required to pass this gate.

## Capability-profile contract

This is positive optional work for the signed `selected-capability` profile. E-053 must verify and durably record the manifest signature, profile version, selected capabilities, and artifact checksums before any migration, command, route, OpenAPI surface, or SDK contract in this ticket activates. Baseline migrations and schema snapshots create no DDL for the `selected-capability` physical family; before acceptance, affected commands and HTTP routes return exactly `capability_not_installed`. Accepted-profile verification installs only declared families and requires migrations, the semantic catalog, schema snapshots, OpenAPI, SDK artifacts, and tests to agree. This ticket is excluded from mandatory baseline gate closure.
