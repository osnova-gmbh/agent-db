---
id: B-083
phase: B
stage: 2
executionPhase: B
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
  - A-106
unlocks:
  - B-111
  - B-DEC-016
  - B-PRO-011
  - G-070
parent: null
parentScheduling: none
requiredLeaves:
  - A-053
  - A-054
  - A-055
  - A-056
  - A-API-006
  - A-CMD-013
  - A-CMD-014
  - A-DB-014
  - A-DB-015
  - A-DB-016
  - A-DB-017
  - A-DB-018
  - B-027
  - B-028
  - B-029
  - B-030
  - B-031
  - B-036
  - B-037
  - B-038
  - B-039
  - B-040
  - B-041
  - B-042
  - B-043
  - B-044
  - B-045
  - B-046
  - B-047
  - B-048
  - B-049
  - B-050
  - B-051
  - B-052
  - B-053
  - B-054
  - B-055
  - B-056
  - B-057
  - B-067
  - B-073
  - B-074
  - B-077
  - B-082
  - B-084
  - B-085
  - B-086
  - B-087
  - B-088
  - B-089
  - B-090
  - B-091
  - B-092
  - B-093
  - B-094
  - B-095
  - B-096
  - B-097
  - B-098
  - B-099
  - B-100
  - B-101
  - B-102
  - B-103
  - B-104
  - B-105
  - B-106
  - B-107
  - B-108
  - B-109
  - B-110
  - B-API-003
  - B-API-004
  - B-API-005
  - B-API-006
  - B-API-007
  - B-API-008
  - B-API-009
  - B-API-010
  - B-API-011
  - B-API-012
  - B-API-013
  - B-CMD-014
  - B-CMD-015
  - B-CMD-016
  - B-CMD-017
  - B-CMD-019
  - B-CMD-020
  - B-CMD-021
  - B-CMD-029
  - B-CMD-031
  - B-CMD-034
  - B-CMD-035
  - B-CMD-036
  - B-CMD-037
  - B-CMD-038
  - B-CMD-039
  - B-CMD-040
  - B-CMD-041
  - B-CMD-042
  - B-DB-008
  - B-DB-015
  - B-DB-016
  - B-DB-017
  - B-DB-018
  - B-DB-023
  - B-DB-024
  - B-DB-025
  - B-DB-026
  - B-DB-027
  - B-DB-028
  - B-DB-029
  - B-DB-030
  - B-DB-031
  - B-DB-032
  - B-DEC-012
  - B-DEC-013
  - B-DEC-014
  - B-DEC-015
  - B-DEC-017
  - B-DEC-018
  - B-DEC-019
  - B-FR-016
  - B-FR-017
  - B-FR-018
  - B-FR-020
  - B-FR-021
  - B-FR-049
  - B-FR-050
  - B-FR-051
  - B-FR-052
  - B-FR-053
  - B-FR-054
  - B-FR-055
  - B-FR-056
  - B-FR-057
  - B-FR-058
  - B-FR-059
  - B-FR-060
  - B-NFR-003
  - B-PRO-012
  - B-PRO-013
  - B-PRO-014
  - B-PRO-015
  - B-QA-011
  - B-QA-015
  - B-QA-016
gateMemberships: []
resources: []
migrationSlot: null
---

# B-083: Release Stage 2 — executable publication/query vertical

**Phase:** B — storage grouping only
Canonical stage: 2
**Gate ID:** B-083
**Track/profile:** baseline
**Kind:** `gate`
**Optional:** `no`
**Status:** `ready` only after 001D materializes final membership and all effective prerequisites complete
**Dependencies:** [`A-106`](../phase-a/a-106-run-and-record-the-phase-a-gate.md)
**requiredLeaves:** ["A-053","A-054","A-055","A-056","A-API-006","A-CMD-013","A-CMD-014","A-DB-014","A-DB-015","A-DB-016","A-DB-017","A-DB-018","B-027","B-028","B-029","B-030","B-031","B-036","B-037","B-038","B-039","B-040","B-041","B-042","B-043","B-044","B-045","B-046","B-047","B-048","B-049","B-050","B-051","B-052","B-053","B-054","B-055","B-056","B-057","B-067","B-073","B-074","B-077","B-082","B-084","B-085","B-086","B-087","B-088","B-089","B-090","B-091","B-092","B-093","B-094","B-095","B-096","B-097","B-098","B-099","B-100","B-101","B-102","B-103","B-104","B-105","B-106","B-107","B-108","B-109","B-110","B-API-003","B-API-004","B-API-005","B-API-006","B-API-007","B-API-008","B-API-009","B-API-010","B-API-011","B-API-012","B-API-013","B-CMD-014","B-CMD-015","B-CMD-016","B-CMD-017","B-CMD-019","B-CMD-020","B-CMD-021","B-CMD-029","B-CMD-031","B-CMD-034","B-CMD-035","B-CMD-036","B-CMD-037","B-CMD-038","B-CMD-039","B-CMD-040","B-CMD-041","B-CMD-042","B-DB-008","B-DB-015","B-DB-016","B-DB-017","B-DB-018","B-DB-023","B-DB-024","B-DB-025","B-DB-026","B-DB-027","B-DB-028","B-DB-029","B-DB-030","B-DB-031","B-DB-032","B-DEC-012","B-DEC-013","B-DEC-014","B-DEC-015","B-DEC-017","B-DEC-018","B-DEC-019","B-FR-016","B-FR-017","B-FR-018","B-FR-020","B-FR-021","B-FR-049","B-FR-050","B-FR-051","B-FR-052","B-FR-053","B-FR-054","B-FR-055","B-FR-056","B-FR-057","B-FR-058","B-FR-059","B-FR-060","B-NFR-003","B-PRO-012","B-PRO-013","B-PRO-014","B-PRO-015","B-QA-011","B-QA-015","B-QA-016"]
**gateMemberships:** []
**Unlocks:** [`B-111`](b-111-run-and-record-the-stage-3-coordination-hardening-gate.md)
**Canonical source:** `§34 Stage 2`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Release exactly canonical Stage 2. The phase directory is a storage grouping and does not assign delivery order, membership, profile, or authority.

## Ordering and membership authority

- This immutable gate identity represents Stage 2 only.
- Required earlier gate identities: Stage 1 (`A-106`).
- A gate may consume only its own-stage work and completed earlier-stage evidence.
- This ticket freezes identity, ordering, exit behavior, profile preconditions, commands, and evidence shape only.
- 001D alone materializes final `gateMemberships` and `requiredLeaves` from the post-001C tree and operation ledgers.
- 001X subsequently replays the seed and all ledgers, validates 001D membership, and rebuilds the final stage map and READMEs.
- Any ticket families named below describe seed semantics for review; they are not a final member list.

## Canonical exit behavior

Duplicate stable-key rejection; two-tenant shared-pool isolation; two-principal run isolation; quota/occupancy races; reservation retry deduplication; no execution before claim; stable multi-execution run cursors; model-call budget enforcement; stale-worker rejection; crash convergence; no queue truth; and a process-modeler query surviving full restart with immutable artifacts all pass.

## Profile preconditions and baseline-negative behavior

- Use the signed baseline capability profile and its checksummed manifest.
- Unaccepted optional physical contracts remain absent from baseline migrations and snapshots.
- Commands and APIs for every unaccepted optional family return `capability_not_installed`.

## Required commands

Run from the repository root and fail closed on any nonzero exit:

1. `node scripts/check-normative-spec.mjs`
2. `pnpm run gate:stage-2`
3. `pnpm run lint`
4. `pnpm run typecheck`

The stage runner is a required implementation artifact. A missing runner, skipped suite, stale profile manifest, or unchecksummed report fails the gate.

## Required evidence

- the exact command, exit code, UTC execution time, and complete machine-readable report for every required command;
- the canonical specification version/checksum and the signed capability-profile/manifest checksum used by the run;
- the final membership-evidence checksum emitted by 001D, without copying its member list into this ticket; and
- a non-authoritative seed-to-final reconciliation reference that 001X can replay without treating an A–G directory or README as membership authority.

## Acceptance

- [ ] Publisher/definition/version, installation/deployment/pool, run/grant/reservation, run-only work/dispatch, fenced attempt/execution, minimal context/evidence, query/run HTTP, and compatibility-projection behavior is evidenced.
- [ ] Case-only and Stage 3 coordination behavior is absent from this gate's final membership.
- [ ] The evidence identifies this one gate ID/stage pair and contains no pre-001D final membership claim.
- [ ] No later-stage or unaccepted-profile contract is required to pass this gate.
