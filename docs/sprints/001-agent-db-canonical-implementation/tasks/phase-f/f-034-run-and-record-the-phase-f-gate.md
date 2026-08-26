# F-034: Release Stage 6 — optional domain modules and governed evolution

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `selected-capability`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** F — storage grouping only
**Kind:** `gate`
**Status:** `ready` only after 001D materializes final membership and all effective prerequisites complete
**Dependencies:** [`D-064`](../phase-d/d-064-run-and-record-the-phase-d-gate.md), [`E-051`](../phase-e/e-051-run-and-record-the-phase-e-gate.md)
**Unlocks:** [`G-072`](../phase-g/g-072-run-and-record-the-phase-g-and-final-release-gate.md)
**Canonical source:** `§34 Stage 6`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Release exactly canonical Stage 6. The phase directory is a storage grouping and does not assign delivery order, membership, profile, or authority.

## Ordering and membership authority

- This immutable gate identity represents Stage 6 only.
- Required earlier gate identities: Stage 5 (`D-064`) plus the same-stage baseline-negative check (`E-051`).
- A gate may consume only its own-stage work and completed earlier-stage evidence.
- This ticket freezes identity, ordering, exit behavior, profile preconditions, commands, and evidence shape only.
- 001D alone materializes final `gateMemberships` and `requiredLeaves` from the post-001C tree and operation ledgers.
- 001X subsequently replays the seed and all ledgers, validates 001D membership, and rebuilds the final stage map and READMEs.
- Any ticket families named below describe seed semantics for review; they are not a final member list.

## Canonical exit behavior

Before profile acceptance, optional capabilities are absent and return `capability_not_installed`; after a signed profile is accepted, catalog consistency, tenant isolation, immutable approval, and migration-safety tests all pass without delaying the Stage 2 publication/run vertical.

## Profile preconditions and baseline-negative behavior

- E-051 baseline-negative evidence is mandatory and current before any positive Stage 6 path runs.
- A positive run requires a signature-verified, checksummed profile manifest that names the exact selected family.
- Only declared optional physical contracts may be installed; unselected families remain absent and return `capability_not_installed`.
- Baseline catalog/manifest and denial evidence remain mandatory but are not converted into optional positive members.

## Required commands

Run from the repository root and fail closed on any nonzero exit:

1. `node scripts/check-normative-spec.mjs`
2. `pnpm run gate:stage-6 -- --profile <signed-profile-manifest>`
3. `pnpm run lint`
4. `pnpm run typecheck`

The stage runner is a required implementation artifact. A missing runner, skipped suite, stale profile manifest, or unchecksummed report fails the gate.

## Required evidence

- the exact command, exit code, UTC execution time, and complete machine-readable report for every required command;
- the canonical specification version/checksum and the signed capability-profile/manifest checksum used by the run;
- the final membership-evidence checksum emitted by 001D, without copying its member list into this ticket; and
- a non-authoritative seed-to-final reconciliation reference that 001X can replay without treating an A–G directory or README as membership authority.

## Acceptance

- [ ] The expanded semantic catalog or selected module/ingestion/analytics/learning/governance family is activated only after profile acceptance.
- [ ] Schema, migration, catalog, OpenAPI, SDK, and tests agree with the accepted profile; failed or partial DDL never reports active/installed.
- [ ] The evidence identifies this one gate ID/stage pair and contains no pre-001D final membership claim.
- [ ] No later-stage or unaccepted-profile contract is required to pass this gate.

## Capability-profile contract

This is positive optional work for the signed `selected-capability` profile. E-053 must verify and durably record the manifest signature, profile version, selected capabilities, and artifact checksums before any migration, command, route, OpenAPI surface, or SDK contract in this ticket activates. Baseline migrations and schema snapshots create no DDL for the `selected-capability` physical family; before acceptance, affected commands and HTTP routes return exactly `capability_not_installed`. Accepted-profile verification installs only declared families and requires migrations, the semantic catalog, schema snapshots, OpenAPI, SDK artifacts, and tests to agree. This ticket is excluded from mandatory baseline gate closure.
