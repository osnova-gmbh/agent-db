# D-064: Release Stage 5 — actions, advanced context, and evidence

**Phase:** D — storage grouping only
Canonical stage: 5
**Gate ID:** D-064
**Track/profile:** baseline
**Kind:** `gate`
**Optional:** `no`
**Status:** `ready` only after 001D materializes final membership and all effective prerequisites complete
**Dependencies:** [`C-048`](../phase-c/c-048-run-and-record-the-phase-c-gate.md)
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
