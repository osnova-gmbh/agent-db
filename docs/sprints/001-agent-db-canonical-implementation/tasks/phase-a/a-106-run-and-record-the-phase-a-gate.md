# A-106: Release Stage 1 — identity, objects, and generic events

**Phase:** A — storage grouping only
Canonical stage: 1
**Gate ID:** A-106
**Track/profile:** baseline
**Kind:** `gate`
**Optional:** `no`
**Status:** `ready` only after 001D materializes final membership and all effective prerequisites complete
**Dependencies:** [`A-091`](a-091-add-the-complete-phase-a-two-tenant-isolation-suite.md), [`A-093`](a-093-add-immutable-event-attribution-correction-audit-and-migration-checksum.md)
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
