---
id: E-051
phase: E
stage: 6
executionPhase: E
kind: verification
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - D-064
unlocks:
  - F-034
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# E-051: Verify Stage 6 baseline optional-capability absence

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `baseline`  
**Optional:** `no`  
**Owning Stage gate:** `F-034`

**Phase:** E — storage grouping only
**Kind:** `verification`
**Status:** `ready` when the Stage 5 gate is complete
**Dependencies:** [`D-064`](../phase-d/d-064-run-and-record-the-phase-d-gate.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`F-034`](../phase-f/f-034-run-and-record-the-phase-f-gate.md)
**Canonical source:** `§§18.8, 20.10–20.11, 30, 34 Stage 6`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Provide the mandatory baseline-negative check consumed by the canonical Stage 6 positive gate. This ticket is not a ninth Stage gate and does not activate an optional profile.

## Required baseline-negative behavior

- The signed baseline profile and checksummed manifest are advertised and verified.
- Baseline migrations, schema snapshots, catalog compatibility surfaces, OpenAPI, and SDK contain no unaccepted ingestion/analytics, learning, reference-module, advanced-capability, or governance physical contract.
- Every unaccepted optional command and endpoint returns exactly `capability_not_installed`.
- Runtime DDL and undeclared profile activation fail closed.
- A failed or partially applied optional migration cannot report installed or active.

## Required commands and evidence

1. Run `node scripts/check-normative-spec.mjs`.
2. Run `pnpm run gate:stage-6:baseline-negative`.
3. Run `pnpm run lint` and `pnpm run typecheck`.
4. Record profile/manifest checksums, database-introspection absence results, command/API error fixtures, schema/contract drift output, and the 001D membership-evidence checksum.

## Membership authority

001D alone materializes final membership and required leaves. 001X replays the final operation ledgers and rebuilds the stage map and READMEs. No current Phase E/F list is frozen here.

## Capability-profile contract

This is mandatory baseline evidence and does not activate optional physical contracts. Baseline migrations and schema snapshots omit ingestion/analytics, learning, reference and domain modules, advanced capabilities, and all six governed-evolution table families: `schema_change_requests`, `schema_change_revisions`, `schema_change_operations`, `schema_validation_runs`, `schema_migration_runs`, and `scratch_environments`. Tests use database introspection to prove physical absence, prove runtime DDL denial, and assert exactly `capability_not_installed` from every affected command and HTTP route before signed profile acceptance.
