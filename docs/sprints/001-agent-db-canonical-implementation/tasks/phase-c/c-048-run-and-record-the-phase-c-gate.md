---
id: C-048
phase: C
stage: 4
executionPhase: C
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
  - B-111
unlocks:
  - D-064
  - G-070
parent: null
parentScheduling: none
requiredLeaves:
  - B-001
  - B-002
  - B-003
  - B-004
  - B-005
  - B-006
  - B-007
  - B-008
  - B-009
  - B-010
  - B-011
  - B-012
  - B-013
  - B-014
  - B-015
  - B-016
  - B-017
  - B-018
  - B-019
  - B-020
  - B-021
  - B-022
  - B-023
  - B-024
  - B-025
  - B-026
  - B-066
  - B-068
  - B-069
  - B-070
  - B-071
  - B-072
  - B-API-001
  - B-API-002
  - B-CMD-001
  - B-CMD-002
  - B-CMD-003
  - B-CMD-004
  - B-CMD-005
  - B-CMD-006
  - B-CMD-007
  - B-CMD-008
  - B-CMD-009
  - B-CMD-010
  - B-CMD-011
  - B-CMD-012
  - B-CMD-013
  - B-CMD-024
  - B-CMD-025
  - B-CMD-026
  - B-CMD-027
  - B-CMD-028
  - B-DB-001
  - B-DB-002
  - B-DB-003
  - B-DB-004
  - B-DB-005
  - B-DB-006
  - B-DB-007
  - B-DB-012
  - B-DB-013
  - B-DB-014
  - B-QA-001
  - B-QA-002
  - B-QA-003
  - B-QA-004
  - B-QA-005
  - B-QA-006
  - B-QA-007
  - B-QA-008
  - B-QA-009
  - B-QA-010
  - B-QA-013
  - B-QA-014
  - B-QA-020
  - B-QA-023
  - C-001
  - C-002
  - C-003
  - C-004
  - C-005
  - C-006
  - C-007
  - C-008
  - C-009
  - C-010
  - C-011
  - C-012
  - C-013
  - C-014
  - C-015
  - C-016
  - C-017
  - C-018
  - C-019
  - C-020
  - C-021
  - C-022
  - C-023
  - C-024
  - C-025
  - C-026
  - C-027
  - C-028
  - C-029
  - C-030
  - C-031
  - C-032
  - C-033
  - C-034
  - C-035
  - C-036
  - C-042
  - C-043
  - C-044
  - C-045
  - C-046
  - C-049
  - C-050
  - C-051
  - C-052
  - C-API-001
  - C-API-002
  - C-API-003
  - C-API-004
  - C-API-005
  - C-API-006
  - C-API-007
  - C-API-008
  - C-API-009
  - C-CMD-001
  - C-CMD-003
  - C-CMD-004
  - C-CMD-005
  - C-CMD-006
  - C-CMD-007
  - C-CMD-008
  - C-CMD-009
  - C-CMD-010
  - C-CMD-011
  - C-CMD-012
  - C-CMD-013
  - C-CMD-014
  - C-CMD-015
  - C-CMD-016
  - C-CMD-017
  - C-CMD-018
  - C-CMD-019
  - C-CMD-020
  - C-CMD-021
  - C-CMD-022
  - C-CMD-023
  - C-CMD-024
  - C-CMD-025
  - C-DB-001
  - C-DB-002
  - C-DB-003
  - C-DB-004
  - C-DB-005
  - C-DB-006
  - C-DB-007
  - C-DB-008
  - C-DB-009
  - C-DB-010
  - C-DB-011
  - C-DB-012
  - C-DB-013
  - C-DB-014
  - C-DB-015
  - C-DB-016
  - C-DB-017
  - C-DB-018
  - C-DB-019
  - C-DB-020
  - C-DB-021
  - C-DB-022
  - C-DB-023
  - C-DB-024
  - C-FR-022
  - C-FR-023
  - C-FR-024
  - C-FR-025
  - C-FR-026
  - C-FR-027
  - C-FR-028
  - C-FR-029
  - C-FR-030
  - C-NFR-005
  - C-PRO-030
  - C-QA-001
  - C-QA-002
  - C-QA-003
gateMemberships: []
resources: []
migrationSlot: null
---

# C-048: Release Stage 4 — cases and long-running coordination

**Phase:** C — storage grouping only
Canonical stage: 4
**Gate ID:** C-048
**Track/profile:** baseline
**Kind:** `gate`
**Optional:** `no`
**Status:** `ready` only after 001D materializes final membership and all effective prerequisites complete
**Dependencies:** [`B-111`](../phase-b/b-111-run-and-record-the-stage-3-coordination-hardening-gate.md)
**requiredLeaves:** ["B-001","B-002","B-003","B-004","B-005","B-006","B-007","B-008","B-009","B-010","B-011","B-012","B-013","B-014","B-015","B-016","B-017","B-018","B-019","B-020","B-021","B-022","B-023","B-024","B-025","B-026","B-066","B-068","B-069","B-070","B-071","B-072","B-API-001","B-API-002","B-CMD-001","B-CMD-002","B-CMD-003","B-CMD-004","B-CMD-005","B-CMD-006","B-CMD-007","B-CMD-008","B-CMD-009","B-CMD-010","B-CMD-011","B-CMD-012","B-CMD-013","B-CMD-024","B-CMD-025","B-CMD-026","B-CMD-027","B-CMD-028","B-DB-001","B-DB-002","B-DB-003","B-DB-004","B-DB-005","B-DB-006","B-DB-007","B-DB-012","B-DB-013","B-DB-014","B-QA-001","B-QA-002","B-QA-003","B-QA-004","B-QA-005","B-QA-006","B-QA-007","B-QA-008","B-QA-009","B-QA-010","B-QA-013","B-QA-014","B-QA-020","B-QA-023","C-001","C-002","C-003","C-004","C-005","C-006","C-007","C-008","C-009","C-010","C-011","C-012","C-013","C-014","C-015","C-016","C-017","C-018","C-019","C-020","C-021","C-022","C-023","C-024","C-025","C-026","C-027","C-028","C-029","C-030","C-031","C-032","C-033","C-034","C-035","C-036","C-042","C-043","C-044","C-045","C-046","C-049","C-050","C-051","C-052","C-API-001","C-API-002","C-API-003","C-API-004","C-API-005","C-API-006","C-API-007","C-API-008","C-API-009","C-CMD-001","C-CMD-003","C-CMD-004","C-CMD-005","C-CMD-006","C-CMD-007","C-CMD-008","C-CMD-009","C-CMD-010","C-CMD-011","C-CMD-012","C-CMD-013","C-CMD-014","C-CMD-015","C-CMD-016","C-CMD-017","C-CMD-018","C-CMD-019","C-CMD-020","C-CMD-021","C-CMD-022","C-CMD-023","C-CMD-024","C-CMD-025","C-DB-001","C-DB-002","C-DB-003","C-DB-004","C-DB-005","C-DB-006","C-DB-007","C-DB-008","C-DB-009","C-DB-010","C-DB-011","C-DB-012","C-DB-013","C-DB-014","C-DB-015","C-DB-016","C-DB-017","C-DB-018","C-DB-019","C-DB-020","C-DB-021","C-DB-022","C-DB-023","C-DB-024","C-FR-022","C-FR-023","C-FR-024","C-FR-025","C-FR-026","C-FR-027","C-FR-028","C-FR-029","C-FR-030","C-NFR-005","C-PRO-030","C-QA-001","C-QA-002","C-QA-003"]
**gateMemberships:** []
**Unlocks:** [`D-064`](../phase-d/d-064-run-and-record-the-phase-d-gate.md)
**Canonical source:** `§34 Stage 4`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Release exactly canonical Stage 4. The phase directory is a storage grouping and does not assign delivery order, membership, profile, or authority.

## Ordering and membership authority

- This immutable gate identity represents Stage 4 only.
- Required earlier gate identities: Stage 3 (`B-111`).
- A gate may consume only its own-stage work and completed earlier-stage evidence.
- This ticket freezes identity, ordering, exit behavior, profile preconditions, commands, and evidence shape only.
- 001D alone materializes final `gateMemberships` and `requiredLeaves` from the post-001C tree and operation ledgers.
- 001X subsequently replays the seed and all ledgers, validates 001D membership, and rebuilds the final stage map and READMEs.
- Any ticket families named below describe seed semantics for review; they are not a final member list.

## Canonical exit behavior

Run-only/task-only/run-plus-task constraints, case lifetime, a six-month wait, intake convergence, projection rebuild, and deterministic completion tests all pass.

## Profile preconditions and baseline-negative behavior

- Use the signed baseline capability profile and its checksummed manifest.
- Unaccepted optional physical contracts remain absent from baseline migrations and snapshots.
- Commands and APIs for every unaccepted optional family return `capability_not_installed`.

## Required commands

Run from the repository root and fail closed on any nonzero exit:

1. `node scripts/check-normative-spec.mjs`
2. `pnpm run gate:stage-4`
3. `pnpm run lint`
4. `pnpm run typecheck`

The stage runner is a required implementation artifact. A missing runner, skipped suite, stale profile manifest, or unchecksummed report fails the gate.

## Required evidence

- the exact command, exit code, UTC execution time, and complete machine-readable report for every required command;
- the canonical specification version/checksum and the signed capability-profile/manifest checksum used by the run;
- the final membership-evidence checksum emitted by 001D, without copying its member list into this ticket; and
- a non-authoritative seed-to-final reconciliation reference that 001X can replay without treating an A–G directory or README as membership authority.

## Acceptance

- [ ] Case types/cases, source-less rules, state versions/facts, tasks/assignments, task-aware work, participants, intake/resolution, waits/signals/attention/decisions/handoffs/communications, and explicit completion/reopen are evidenced.
- [ ] All Stage 3 checkpoint/resume prerequisites are complete before Stage 4 evaluates long-running case behavior.
- [ ] The evidence identifies this one gate ID/stage pair and contains no pre-001D final membership claim.
- [ ] No later-stage or unaccepted-profile contract is required to pass this gate.
