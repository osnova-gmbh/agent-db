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
