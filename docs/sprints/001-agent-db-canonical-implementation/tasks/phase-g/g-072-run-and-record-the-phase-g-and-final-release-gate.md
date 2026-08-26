---
id: G-072
phase: G
stage: 7
executionPhase: G
kind: gate
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: gate
dispatchable: false
dependencies:
  - F-034
unlocks:
  - A-NFR-010
  - G-070
parent: null
parentScheduling: none
requiredLeaves:
  - G-001
  - G-002
  - G-003
  - G-004
  - G-005
  - G-006
  - G-007
  - G-008
  - G-009
  - G-010
  - G-011
  - G-012
  - G-014
  - G-015
  - G-016
  - G-017
  - G-018
  - G-019
  - G-020
  - G-021
  - G-022
  - G-023
  - G-024
  - G-025
  - G-026
  - G-027
  - G-028
  - G-029
  - G-030
  - G-031
  - G-032
  - G-033
  - G-034
  - G-035
  - G-036
  - G-037
  - G-038
  - G-039
  - G-040
  - G-041
  - G-042
  - G-043
  - G-044
  - G-045
  - G-046
  - G-047
  - G-048
  - G-049
  - G-050
  - G-051
  - G-052
  - G-053
  - G-054
  - G-055
  - G-056
  - G-057
  - G-058
  - G-059
  - G-060
  - G-061
  - G-062
  - G-063
  - G-064
  - G-065
  - G-066
  - G-067
  - G-068
  - G-069
  - G-070
  - G-071
  - G-API-001
  - G-CMD-001
  - G-CMD-002
  - G-CMD-003
  - G-CMD-004
  - G-DB-001
  - G-DB-002
  - G-DEC-020
  - G-DEC-021
  - G-DEC-028
  - G-DEC-029
  - G-DEC-030
  - G-DEC-031
  - G-FR-042
  - G-FR-043
  - G-FR-044
  - G-FR-045
  - G-FR-046
  - G-FR-047
  - G-FR-048
  - G-FR-062
  - G-FR-063
  - G-FR-064
  - G-FR-065
  - G-INV-001
  - G-NFR-008
  - G-NFR-009
  - G-NFR-011
  - G-NFR-012
  - G-NFR-013
  - G-NFR-014
  - G-NFR-015
  - G-NFR-016
  - G-NFR-017
  - G-QA-001
  - G-QA-002
  - G-QA-003
  - G-QA-004
  - G-QA-005
  - G-QA-006
  - G-QA-007
  - G-QA-008
  - G-QA-009
  - G-QA-010
  - G-QA-011
  - G-QA-012
  - G-QA-013
  - G-QA-014
  - G-QA-015
  - G-QA-016
  - G-QA-017
  - G-QA-018
  - G-QA-019
  - G-QA-020
  - G-QA-021
  - G-QA-022
  - G-QA-023
  - G-QA-024
  - G-QA-025
  - G-QA-026
  - G-QA-027
  - G-QA-028
  - G-QA-029
  - G-QA-030
  - G-QA-031
  - G-QA-032
  - G-QA-033
  - G-QA-034
  - G-QA-035
  - G-QA-036
  - G-QA-037
  - G-QA-038
  - G-QA-039
  - G-QA-040
  - G-QA-041
  - G-QA-042
  - G-QA-043
  - G-QA-044
  - G-QA-045
  - G-QA-046
  - G-QA-047
  - G-QA-048
  - G-QA-049
  - G-QA-050
  - G-QA-051
gateMemberships: []
resources: []
migrationSlot: null
---

# G-072: Release Stage 7 — hosted migration and public product

**Phase:** G — storage grouping only
**Stage policy:** `agentdb-stage-policy/1.0.0`
Canonical stage: 7
**Gate ID:** G-072
**Track/profile:** hosted
**Kind:** `gate`
**Optional:** `no`
**Status:** `ready` only after 001D materializes final membership and all effective prerequisites complete
**Dependencies:** [`F-034`](../phase-f/f-034-run-and-record-the-phase-f-gate.md)
**requiredLeaves:** ["G-001","G-002","G-003","G-004","G-005","G-006","G-007","G-008","G-009","G-010","G-011","G-012","G-014","G-015","G-016","G-017","G-018","G-019","G-020","G-021","G-022","G-023","G-024","G-025","G-026","G-027","G-028","G-029","G-030","G-031","G-032","G-033","G-034","G-035","G-036","G-037","G-038","G-039","G-040","G-041","G-042","G-043","G-044","G-045","G-046","G-047","G-048","G-049","G-050","G-051","G-052","G-053","G-054","G-055","G-056","G-057","G-058","G-059","G-060","G-061","G-062","G-063","G-064","G-065","G-066","G-067","G-068","G-069","G-070","G-071","G-API-001","G-CMD-001","G-CMD-002","G-CMD-003","G-CMD-004","G-DB-001","G-DB-002","G-DEC-020","G-DEC-021","G-DEC-028","G-DEC-029","G-DEC-030","G-DEC-031","G-FR-042","G-FR-043","G-FR-044","G-FR-045","G-FR-046","G-FR-047","G-FR-048","G-FR-062","G-FR-063","G-FR-064","G-FR-065","G-INV-001","G-NFR-008","G-NFR-009","G-NFR-011","G-NFR-012","G-NFR-013","G-NFR-014","G-NFR-015","G-NFR-016","G-NFR-017","G-QA-001","G-QA-002","G-QA-003","G-QA-004","G-QA-005","G-QA-006","G-QA-007","G-QA-008","G-QA-009","G-QA-010","G-QA-011","G-QA-012","G-QA-013","G-QA-014","G-QA-015","G-QA-016","G-QA-017","G-QA-018","G-QA-019","G-QA-020","G-QA-021","G-QA-022","G-QA-023","G-QA-024","G-QA-025","G-QA-026","G-QA-027","G-QA-028","G-QA-029","G-QA-030","G-QA-031","G-QA-032","G-QA-033","G-QA-034","G-QA-035","G-QA-036","G-QA-037","G-QA-038","G-QA-039","G-QA-040","G-QA-041","G-QA-042","G-QA-043","G-QA-044","G-QA-045","G-QA-046","G-QA-047","G-QA-048","G-QA-049","G-QA-050","G-QA-051"]
**gateMemberships:** []
**Unlocks:** No later canonical stage
**Canonical source:** `§34 Stage 7`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Release exactly canonical Stage 7. The phase directory is a storage grouping and does not assign delivery order, membership, profile, or authority.

## Ordering and membership authority

- This immutable gate identity represents Stage 7 only.
- Required earlier gate identities: Stage 6 (`F-034`) for every selected capability profile.
- A gate may consume only its own-stage work and completed earlier-stage evidence.
- This ticket freezes identity, ordering, exit behavior, profile preconditions, commands, and evidence shape only.
- 001D alone materializes final `gateMemberships` and `requiredLeaves` from the post-001C tree and operation ledgers.
- 001X subsequently replays the seed and all ledgers, validates 001D membership, and rebuilds the final stage map and READMEs.
- Any ticket families named below describe seed semantics for review; they are not a final member list.

## Canonical exit behavior

Revision/tombstone races, one-writer cutover, canary reconciliation, independent security review, restore drill, a published per-tenant-schema operational envelope, dedicated/sharded fallback, and production SLOs all pass.

## Profile preconditions and baseline-negative behavior

- Use the signed hosted release profile plus the baseline manifest and every selected Stage 6 profile manifest.
- Always consume executable E-051, F-035, and G-FR-065 baseline-negative reports proving optional-table physical absence by database introspection, runtime-DDL denial, and exact command/HTTP `capability_not_installed` fixtures.
- Verify the baseline manifest signature, version, selected capabilities, and artifact checksums. For each selected optional profile, require the recorded E-053 acceptance and the conditional F-034 positive report proving that only declared families installed and migrations, catalog, schema snapshots, OpenAPI, SDK artifacts, and tests agree.
- No unselected optional physical family becomes a release prerequisite or compatibility promise.
- Public gateway/UI, product authentication, marketplace rendering, and billing transactions remain outside AgentDb and create no duplicate operational ledgers.

## Required commands

Run from the repository root and fail closed on any nonzero exit:

1. `node scripts/check-normative-spec.mjs`
2. `pnpm run gate:stage-7`
3. `pnpm run gate:stage-6:baseline-negative`
4. For each selected profile only: `pnpm run gate:stage-6 -- --profile <signed-profile-manifest>`
5. `pnpm run lint`
6. `pnpm run typecheck`

The stage runner is a required implementation artifact. A missing runner, skipped suite, stale profile manifest, or unchecksummed report fails the gate.

## Required evidence

- the exact command, exit code, UTC execution time, and complete machine-readable report for every required command;
- the canonical specification version/checksum and the signed capability-profile/manifest checksum used by the run;
- the final membership-evidence checksum emitted by 001D, without copying its member list into this ticket; and
- a non-authoritative seed-to-final reconciliation reference that 001X can replay without treating an A–G directory or README as membership authority.

## Acceptance

- [ ] Hosted identity/entitlement/configuration synchronization, one-writer cutover, canary migration, external public-product boundary, recovery, security, operational envelope, and SLO evidence is complete.
- [ ] 001X's final stage map/README reconciliation and 001D's final gate membership are checksummed and consistent before release evidence is accepted.
- [ ] The evidence identifies this one gate ID/stage pair and contains no pre-001D final membership claim.
- [ ] No later-stage or unaccepted-profile contract is required to pass this gate.
