---
id: D-064
phase: D
stage: 5
executionPhase: D
kind: gate
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: gate
dispatchable: false
dependencies:
  - C-048
unlocks:
  - E-051
  - E-052
  - F-034
  - F-035
  - G-070
parent: null
parentScheduling: none
requiredLeaves:
  - D-001
  - D-002
  - D-003
  - D-004
  - D-005
  - D-006
  - D-007
  - D-008
  - D-009
  - D-010
  - D-011
  - D-012
  - D-013
  - D-014
  - D-015
  - D-016
  - D-017
  - D-018
  - D-019
  - D-020
  - D-021
  - D-022
  - D-023
  - D-024
  - D-025
  - D-026
  - D-027
  - D-028
  - D-029
  - D-030
  - D-031
  - D-032
  - D-033
  - D-034
  - D-035
  - D-036
  - D-037
  - D-038
  - D-039
  - D-040
  - D-041
  - D-042
  - D-043
  - D-044
  - D-045
  - D-046
  - D-047
  - D-048
  - D-049
  - D-050
  - D-051
  - D-052
  - D-053
  - D-054
  - D-055
  - D-056
  - D-057
  - D-058
  - D-059
  - D-060
  - D-061
  - D-062
  - D-063
  - D-065
  - D-066
  - D-067
  - D-API-001
  - D-API-002
  - D-API-003
  - D-CMD-001
  - D-CMD-002
  - D-CMD-003
  - D-CMD-004
  - D-CMD-005
  - D-CMD-006
  - D-CMD-007
  - D-CMD-008
  - D-CMD-009
  - D-CMD-010
  - D-CMD-011
  - D-CMD-012
  - D-CMD-013
  - D-DB-001
  - D-DB-002
  - D-DB-003
  - D-DB-004
  - D-DB-005
  - D-DB-006
  - D-DB-007
  - D-DB-008
  - D-DB-009
  - D-DB-010
  - D-DB-011
  - D-DB-012
  - D-DB-013
  - D-DB-014
  - D-DB-015
  - D-DB-016
  - D-FR-031
  - D-FR-032
  - D-FR-033
  - D-NFR-006
  - D-PRO-024
  - D-PRO-025
  - D-PRO-026
  - D-QA-001
  - D-QA-002
  - D-QA-003
  - D-QA-004
  - D-QA-005
  - D-QA-006
  - D-QA-007
  - D-QA-008
  - D-QA-009
  - D-QA-010
  - D-QA-011
  - D-QA-012
  - D-QA-013
  - D-QA-014
  - D-QA-015
  - D-QA-016
  - D-QA-017
  - D-QA-018
  - D-QA-019
  - D-QA-020
  - D-QA-021
  - D-QA-022
  - D-QA-023
  - D-QA-024
  - D-QA-025
  - D-QA-026
  - D-QA-027
  - D-QA-028
  - D-QA-029
  - D-QA-030
  - E-API-001
gateMemberships: []
resources: []
migrationSlot: null
---

# D-064: Release Stage 5 — actions, advanced context, and evidence

**Phase:** D — storage grouping only
Canonical stage: 5
**Gate ID:** D-064
**Track/profile:** baseline
**Kind:** `gate`
**Optional:** `no`
**Status:** `ready` only after 001D materializes final membership and all effective prerequisites complete
**Dependencies:** [`C-048`](../phase-c/c-048-run-and-record-the-phase-c-gate.md)
**requiredLeaves:** ["D-001","D-002","D-003","D-004","D-005","D-006","D-007","D-008","D-009","D-010","D-011","D-012","D-013","D-014","D-015","D-016","D-017","D-018","D-019","D-020","D-021","D-022","D-023","D-024","D-025","D-026","D-027","D-028","D-029","D-030","D-031","D-032","D-033","D-034","D-035","D-036","D-037","D-038","D-039","D-040","D-041","D-042","D-043","D-044","D-045","D-046","D-047","D-048","D-049","D-050","D-051","D-052","D-053","D-054","D-055","D-056","D-057","D-058","D-059","D-060","D-061","D-062","D-063","D-065","D-066","D-067","D-API-001","D-API-002","D-API-003","D-CMD-001","D-CMD-002","D-CMD-003","D-CMD-004","D-CMD-005","D-CMD-006","D-CMD-007","D-CMD-008","D-CMD-009","D-CMD-010","D-CMD-011","D-CMD-012","D-CMD-013","D-DB-001","D-DB-002","D-DB-003","D-DB-004","D-DB-005","D-DB-006","D-DB-007","D-DB-008","D-DB-009","D-DB-010","D-DB-011","D-DB-012","D-DB-013","D-DB-014","D-DB-015","D-DB-016","D-FR-031","D-FR-032","D-FR-033","D-NFR-006","D-PRO-024","D-PRO-025","D-PRO-026","D-QA-001","D-QA-002","D-QA-003","D-QA-004","D-QA-005","D-QA-006","D-QA-007","D-QA-008","D-QA-009","D-QA-010","D-QA-011","D-QA-012","D-QA-013","D-QA-014","D-QA-015","D-QA-016","D-QA-017","D-QA-018","D-QA-019","D-QA-020","D-QA-021","D-QA-022","D-QA-023","D-QA-024","D-QA-025","D-QA-026","D-QA-027","D-QA-028","D-QA-029","D-QA-030","E-API-001"]
**gateMemberships:** []
**Unlocks:** [`E-051`](../phase-e/e-051-run-and-record-the-phase-e-gate.md), [`F-034`](../phase-f/f-034-run-and-record-the-phase-f-gate.md)
**Canonical source:** `§34 Stage 5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Release exactly canonical Stage 5. The phase directory is a storage grouping and does not assign delivery order, membership, profile, or authority.

## Ordering and membership authority

- This immutable gate identity represents Stage 5 only.
- Required earlier gate identities: Stage 4 (`C-048`).
- A gate may consume only its own-stage work and completed earlier-stage evidence.
- This ticket freezes identity, ordering, exit behavior, profile preconditions, commands, and evidence shape only.
- 001D alone materializes final `gateMemberships` and `requiredLeaves` from the post-001C tree and operation ledgers.
- 001X subsequently replays the seed and all ledgers, validates 001D membership, and rebuilds the final stage map and READMEs.
- Any ticket families named below describe seed semantics for review; they are not a final member list.

## Canonical exit behavior

Ambiguous-provider, compensation, context reproduction, complete-case evaluation, and independently verified external integrity-anchor tests all pass.

## Profile preconditions and baseline-negative behavior

- Use the signed baseline capability profile and its checksummed manifest.
- Unaccepted optional physical contracts remain absent from baseline migrations and snapshots.
- Commands and APIs for every unaccepted optional family return `capability_not_installed`.

## Required commands

Run from the repository root and fail closed on any nonzero exit:

1. `node scripts/check-normative-spec.mjs`
2. `pnpm run gate:stage-5`
3. `pnpm run lint`
4. `pnpm run typecheck`

The stage runner is a required implementation artifact. A missing runner, skipped suite, stale profile manifest, or unchecksummed report fails the gate.

## Required evidence

- the exact command, exit code, UTC execution time, and complete machine-readable report for every required command;
- the canonical specification version/checksum and the signed capability-profile/manifest checksum used by the run;
- the final membership-evidence checksum emitted by 001D, without copying its member list into this ticket; and
- a non-authoritative seed-to-final reconciliation reference that 001X can replay without treating an A–G directory or README as membership authority.

## Acceptance

- [ ] Immutable action intents/provider operations, unknown/reconciliation/compensation, full context-policy resolution, evaluations/golden cases, and production integrity anchors are evidenced.
- [ ] The final membership derived by 001D includes the current Stage 5 acceptance closure, including the seed semantics represented by D-058 through D-062, without freezing those IDs here.
- [ ] The evidence identifies this one gate ID/stage pair and contains no pre-001D final membership claim.
- [ ] No later-stage or unaccepted-profile contract is required to pass this gate.
