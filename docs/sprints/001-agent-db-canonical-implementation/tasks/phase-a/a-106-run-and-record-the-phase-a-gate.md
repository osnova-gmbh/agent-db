---
id: A-106
phase: A
stage: 1
executionPhase: A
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
  - A-091
  - A-093
unlocks:
  - B-083
  - G-070
parent: null
parentScheduling: none
requiredLeaves:
  - A-021
  - A-022
  - A-023
  - A-024
  - A-025
  - A-026
  - A-027
  - A-028
  - A-029
  - A-030
  - A-031
  - A-032
  - A-033
  - A-034
  - A-035
  - A-036
  - A-037
  - A-038
  - A-039
  - A-040
  - A-041
  - A-042
  - A-043
  - A-044
  - A-045
  - A-046
  - A-047
  - A-048
  - A-049
  - A-057
  - A-058
  - A-059
  - A-060
  - A-061
  - A-062
  - A-063
  - A-064
  - A-065
  - A-066
  - A-067
  - A-068
  - A-069
  - A-070
  - A-071
  - A-072
  - A-073
  - A-074
  - A-075
  - A-076
  - A-077
  - A-078
  - A-079
  - A-080
  - A-081
  - A-082
  - A-083
  - A-086
  - A-087
  - A-092
  - A-093
  - A-094
  - A-095
  - A-096
  - A-097
  - A-098
  - A-099
  - A-100
  - A-101
  - A-102
  - A-103
  - A-104
  - A-105
  - A-107
  - A-108
  - A-API-001
  - A-API-002
  - A-API-003
  - A-API-004
  - A-API-005
  - A-CMD-001
  - A-CMD-002
  - A-CMD-003
  - A-CMD-004
  - A-CMD-005
  - A-CMD-006
  - A-CMD-007
  - A-CMD-008
  - A-CMD-009
  - A-CMD-015
  - A-CMD-016
  - A-CMD-017
  - A-CMD-018
  - A-CMD-019
  - A-CMD-020
  - A-CMD-021
  - A-CMD-022
  - A-CMD-023
  - A-CMD-024
  - A-DB-001
  - A-DB-002
  - A-DB-003
  - A-DB-004
  - A-DB-005
  - A-DB-006
  - A-DB-007
  - A-DB-008
  - A-DB-009
  - A-DB-010
  - A-DB-013
  - A-DB-019
  - A-DB-020
  - A-DB-021
  - A-DB-022
  - A-DB-023
  - A-DB-024
  - A-DB-025
  - A-DB-026
  - A-DB-027
  - A-DB-028
  - A-DB-029
  - A-DB-030
  - A-DB-031
  - A-DB-032
  - A-DB-033
  - A-DB-034
  - A-DB-035
  - A-DB-036
  - A-DB-037
  - A-DB-038
  - A-DB-039
  - A-DB-040
  - A-DB-041
  - A-DB-042
  - A-DB-043
  - A-DB-044
  - A-DB-045
  - A-DB-046
  - A-DB-047
  - A-DB-048
  - A-DB-049
  - A-DB-050
  - A-DB-051
  - A-DB-052
  - A-DB-053
  - A-DEC-001
  - A-DEC-002
  - A-DEC-003
  - A-DEC-004
  - A-DEC-005
  - A-DEC-006
  - A-DEC-007
  - A-DEC-008
  - A-DEC-009
  - A-DEC-010
  - A-DEC-011
  - A-FR-001
  - A-FR-002
  - A-FR-003
  - A-FR-004
  - A-FR-005
  - A-FR-006
  - A-FR-007
  - A-FR-008
  - A-FR-009
  - A-FR-010
  - A-FR-011
  - A-FR-012
  - A-FR-013
  - A-FR-014
  - A-FR-015
  - A-NFR-001
  - A-NFR-002
  - A-PRO-001
  - A-PRO-002
  - A-PRO-003
  - A-PRO-004
  - A-PRO-005
  - A-PRO-006
  - A-PRO-007
  - A-PRO-008
  - A-PRO-009
  - A-PRO-010
gateMemberships: []
resources: []
migrationSlot: null
---

# A-106: Release Stage 1 — identity, objects, and generic events

**Phase:** A — storage grouping only
Canonical stage: 1
**Gate ID:** A-106
**Track/profile:** baseline
**Kind:** `gate`
**Optional:** `no`
**Status:** `ready` only after 001D materializes final membership and all effective prerequisites complete
**Dependencies:** [`A-091`](a-091-add-the-complete-phase-a-two-tenant-isolation-suite.md), [`A-093`](a-093-add-immutable-event-attribution-correction-audit-and-migration-checksum.md)
**requiredLeaves:** ["A-021","A-022","A-023","A-024","A-025","A-026","A-027","A-028","A-029","A-030","A-031","A-032","A-033","A-034","A-035","A-036","A-037","A-038","A-039","A-040","A-041","A-042","A-043","A-044","A-045","A-046","A-047","A-048","A-049","A-057","A-058","A-059","A-060","A-061","A-062","A-063","A-064","A-065","A-066","A-067","A-068","A-069","A-070","A-071","A-072","A-073","A-074","A-075","A-076","A-077","A-078","A-079","A-080","A-081","A-082","A-083","A-086","A-087","A-092","A-093","A-094","A-095","A-096","A-097","A-098","A-099","A-100","A-101","A-102","A-103","A-104","A-105","A-107","A-108","A-API-001","A-API-002","A-API-003","A-API-004","A-API-005","A-CMD-001","A-CMD-002","A-CMD-003","A-CMD-004","A-CMD-005","A-CMD-006","A-CMD-007","A-CMD-008","A-CMD-009","A-CMD-015","A-CMD-016","A-CMD-017","A-CMD-018","A-CMD-019","A-CMD-020","A-CMD-021","A-CMD-022","A-CMD-023","A-CMD-024","A-DB-001","A-DB-002","A-DB-003","A-DB-004","A-DB-005","A-DB-006","A-DB-007","A-DB-008","A-DB-009","A-DB-010","A-DB-013","A-DB-019","A-DB-020","A-DB-021","A-DB-022","A-DB-023","A-DB-024","A-DB-025","A-DB-026","A-DB-027","A-DB-028","A-DB-029","A-DB-030","A-DB-031","A-DB-032","A-DB-033","A-DB-034","A-DB-035","A-DB-036","A-DB-037","A-DB-038","A-DB-039","A-DB-040","A-DB-041","A-DB-042","A-DB-043","A-DB-044","A-DB-045","A-DB-046","A-DB-047","A-DB-048","A-DB-049","A-DB-050","A-DB-051","A-DB-052","A-DB-053","A-DEC-001","A-DEC-002","A-DEC-003","A-DEC-004","A-DEC-005","A-DEC-006","A-DEC-007","A-DEC-008","A-DEC-009","A-DEC-010","A-DEC-011","A-FR-001","A-FR-002","A-FR-003","A-FR-004","A-FR-005","A-FR-006","A-FR-007","A-FR-008","A-FR-009","A-FR-010","A-FR-011","A-FR-012","A-FR-013","A-FR-014","A-FR-015","A-NFR-001","A-NFR-002","A-PRO-001","A-PRO-002","A-PRO-003","A-PRO-004","A-PRO-005","A-PRO-006","A-PRO-007","A-PRO-008","A-PRO-009","A-PRO-010"]
**gateMemberships:** []
**Unlocks:** [`B-083`](../phase-b/b-083-run-and-record-the-phase-b-gate.md)
**Canonical source:** `§34 Stage 1`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Release exactly canonical Stage 1. The phase directory is a storage grouping and does not assign delivery order, membership, profile, or authority.

## Ordering and membership authority

- This immutable gate identity represents Stage 1 only.
- Required earlier gate identities: Stage 0 (`A-091`).
- A gate may consume only its own-stage work and completed earlier-stage evidence.
- This ticket freezes identity, ordering, exit behavior, profile preconditions, commands, and evidence shape only.
- 001D alone materializes final `gateMemberships` and `requiredLeaves` from the post-001C tree and operation ledgers.
- 001X subsequently replays the seed and all ledgers, validates 001D membership, and rebuilds the final stage map and READMEs.
- Any ticket families named below describe seed semantics for review; they are not a final member list.

## Canonical exit behavior

Two-tenant isolation, object-subtype enforcement, immutable generic events, platform/tenant scope, canonical append/lock/hash/idempotency/rollback, null-safe concurrent platform-head allocation, type-owner/version publication, concurrent audit ordering, and no-direct-runtime-DML tests all pass.

## Profile preconditions and baseline-negative behavior

- Use the signed baseline capability profile and its checksummed manifest.
- Unaccepted optional physical contracts remain absent from baseline migrations and snapshots.
- Commands and APIs for every unaccepted optional family return `capability_not_installed`.

## Required commands

Run from the repository root and fail closed on any nonzero exit:

1. `node scripts/check-normative-spec.mjs`
2. `pnpm run gate:stage-1`
3. `pnpm run lint`
4. `pnpm run typecheck`

The stage runner is a required implementation artifact. A missing runner, skipped suite, stale profile manifest, or unchecksummed report fails the gate.

## Required evidence

- the exact command, exit code, UTC execution time, and complete machine-readable report for every required command;
- the canonical specification version/checksum and the signed capability-profile/manifest checksum used by the run;
- the final membership-evidence checksum emitted by 001D, without copying its member list into this ticket; and
- a non-authoritative seed-to-final reconciliation reference that 001X can replay without treating an A–G directory or README as membership authority.

## Acceptance

- [ ] Tenant, principal, organization, workspace, selective object, event-type/version, generic event, inbox/outbox/idempotency, forced-RLS, and command-boundary behavior is evidenced.
- [ ] Stage 0 evidence is complete before this gate evaluates Stage 1 behavior.
- [ ] The evidence identifies this one gate ID/stage pair and contains no pre-001D final membership claim.
- [ ] No later-stage or unaccepted-profile contract is required to pass this gate.
