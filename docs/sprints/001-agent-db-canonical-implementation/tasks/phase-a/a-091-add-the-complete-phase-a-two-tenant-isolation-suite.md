---
id: A-091
phase: A
stage: 0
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
dependencies: []
unlocks:
  - A-093
  - A-106
  - G-070
  - G-QA-006
  - G-QA-007
  - G-QA-008
  - G-QA-009
  - G-QA-010
  - G-QA-011
  - G-QA-012
  - G-QA-013
  - G-QA-014
  - G-QA-016
  - G-QA-017
  - G-QA-018
  - G-QA-019
  - G-QA-020
parent: null
parentScheduling: none
requiredLeaves:
  - A-001
  - A-002
  - A-003
  - A-004
  - A-005
  - A-006
  - A-007
  - A-008
  - A-009
  - A-010
  - A-011
  - A-012
  - A-013
  - A-014
  - A-015
  - A-016
  - A-017
  - A-018
  - A-019
  - A-020
  - A-084
  - A-085
  - A-088
  - A-089
  - A-090
  - A-NFR-010
gateMemberships: []
resources: []
migrationSlot: null
---

# A-091: Release Stage 0 — authority and bootstrap

**Phase:** A — storage grouping only
Canonical stage: 0
**Gate ID:** A-091
**Track/profile:** baseline
**Kind:** `gate`
**Optional:** `no`
**Status:** `ready` only after 001D materializes final membership and all effective prerequisites complete
**Dependencies:** None; Stage 0 has no earlier gate
**requiredLeaves:** ["A-001","A-002","A-003","A-004","A-005","A-006","A-007","A-008","A-009","A-010","A-011","A-012","A-013","A-014","A-015","A-016","A-017","A-018","A-019","A-020","A-084","A-085","A-088","A-089","A-090","A-NFR-010"]
**gateMemberships:** []
**Unlocks:** [`A-106`](a-106-run-and-record-the-phase-a-gate.md)
**Canonical source:** `§34 Stage 0`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Release exactly canonical Stage 0. The phase directory is a storage grouping and does not assign delivery order, membership, profile, or authority.

## Ordering and membership authority

- This immutable gate identity represents Stage 0 only.
- Required earlier gate identities: none.
- A gate may consume only its own-stage work and completed earlier-stage evidence.
- This ticket freezes identity, ordering, exit behavior, profile preconditions, commands, and evidence shape only.
- 001D alone materializes final `gateMemberships` and `requiredLeaves` from the post-001C tree and operation ledgers.
- 001X subsequently replays the seed and all ledgers, validates 001D membership, and rebuilds the final stage map and READMEs.
- Any ticket families named below describe seed semantics for review; they are not a final member list.

## Canonical exit behavior

Fresh install, repeat migration, checksum tamper, public-schema hardening, role isolation, startup, readiness, release-manifest, and cross-language `agentdb-event-v1` golden-fixture tests all pass.

## Profile preconditions and baseline-negative behavior

- Use the signed baseline capability profile and its checksummed manifest.
- Unaccepted optional physical contracts remain absent from baseline migrations and snapshots.
- Commands and APIs for every unaccepted optional family return `capability_not_installed`.

## Required commands

Run from the repository root and fail closed on any nonzero exit:

1. `node scripts/check-normative-spec.mjs`
2. `pnpm run gate:stage-0`
3. `pnpm run lint`
4. `pnpm run typecheck`

The stage runner is a required implementation artifact. A missing runner, skipped suite, stale profile manifest, or unchecksummed report fails the gate.

## Required evidence

- the exact command, exit code, UTC execution time, and complete machine-readable report for every required command;
- the canonical specification version/checksum and the signed capability-profile/manifest checksum used by the run;
- the final membership-evidence checksum emitted by 001D, without copying its member list into this ticket; and
- a non-authoritative seed-to-final reconciliation reference that 001X can replay without treating an A–G directory or README as membership authority.

## Acceptance

- [ ] The authority cutover, frozen physical/command vocabulary, retained migrations, process bootstrap, and one schema/contract manifest are evidenced.
- [ ] Fresh and repeated migration results are byte/checksum consistent, while tampered history and privilege overlap fail.
- [ ] The evidence identifies this one gate ID/stage pair and contains no pre-001D final membership claim.
- [ ] No later-stage or unaccepted-profile contract is required to pass this gate.
