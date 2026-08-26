# B-111: Release Stage 3 — coordination hardening

**Phase:** B — storage grouping only
Canonical stage: 3
**Gate ID:** B-111
**Track/profile:** baseline
**Kind:** `gate`
**Optional:** `no`
**Status:** `ready` only after 001D materializes final membership and all effective prerequisites complete
**Dependencies:** [`B-083`](b-083-run-and-record-the-phase-b-gate.md)
**requiredLeaves:** ["B-032","B-033","B-034","B-035","B-058","B-059","B-060","B-061","B-062","B-063","B-064","B-065","B-075","B-076","B-078","B-079","B-080","B-081","B-CMD-018","B-CMD-022","B-CMD-023","B-CMD-030","B-CMD-032","B-CMD-033","B-DB-009","B-DB-010","B-DB-011","B-DB-019","B-DB-020","B-DB-021","B-DB-022","B-DEC-022","B-DEC-023","B-DEC-024","B-DEC-025","B-FR-061","B-NFR-004","B-PRO-016","B-PRO-017","B-PRO-019","B-PRO-020","B-PRO-021","B-PRO-022","B-PRO-023","B-QA-012","B-QA-017","B-QA-018","B-QA-019","B-QA-021","B-QA-022","C-037","C-038","C-039","C-040","C-041","C-047","C-CMD-002","C-FR-019"]
**gateMemberships:** []
**Unlocks:** [`C-048`](../phase-c/c-048-run-and-record-the-phase-c-gate.md)
**Canonical source:** `§34 Stage 3`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Release exactly canonical Stage 3. The phase directory is a storage grouping and does not assign delivery order, membership, profile, or authority.

## Ordering and membership authority

- This immutable gate identity represents Stage 3 only.
- Required earlier gate identities: Stage 2 (`B-083`).
- A gate may consume only its own-stage work and completed earlier-stage evidence.
- This ticket freezes identity, ordering, exit behavior, profile preconditions, commands, and evidence shape only.
- 001D alone materializes final `gateMemberships` and `requiredLeaves` from the post-001C tree and operation ledgers.
- 001X subsequently replays the seed and all ledgers, validates 001D membership, and rebuilds the final stage map and READMEs.
- Any ticket families named below describe seed semantics for review; they are not a final member list.

## Canonical exit behavior

Park leaves no active worker or transport authority; redelivery returns `already_parked` or `already_settled` without duplicate execution; and stale coordinator claims cannot acknowledge replacement work.

## Profile preconditions and baseline-negative behavior

- Use the signed baseline capability profile and its checksummed manifest.
- Unaccepted optional physical contracts remain absent from baseline migrations and snapshots.
- Commands and APIs for every unaccepted optional family return `capability_not_installed`.

## Required commands

Run from the repository root and fail closed on any nonzero exit:

1. `node scripts/check-normative-spec.mjs`
2. `pnpm run gate:stage-3`
3. `pnpm run lint`
4. `pnpm run typecheck`

The stage runner is a required implementation artifact. A missing runner, skipped suite, stale profile manifest, or unchecksummed report fails the gate.

## Required evidence

- the exact command, exit code, UTC execution time, and complete machine-readable report for every required command;
- the canonical specification version/checksum and the signed capability-profile/manifest checksum used by the run;
- the final membership-evidence checksum emitted by 001D, without copying its member list into this ticket; and
- a non-authoritative seed-to-final reconciliation reference that 001X can replay without treating an A–G directory or README as membership authority.

## Acceptance

- [ ] Park, continuation, redrive, dead-letter, checkpoints, safe resume, normalized execution steps/model/tool calls, coordinator fencing, reconciliation, and retention-batch behavior is evidenced.
- [ ] Case lifecycle, six-month wait, and other Stage 4 outcomes are not prerequisites of this gate.
- [ ] The evidence identifies this one gate ID/stage pair and contains no pre-001D final membership claim.
- [ ] No later-stage or unaccepted-profile contract is required to pass this gate.
