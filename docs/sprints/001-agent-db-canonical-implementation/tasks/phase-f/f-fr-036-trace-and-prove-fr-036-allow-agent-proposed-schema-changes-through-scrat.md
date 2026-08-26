---
id: F-FR-036
phase: F
stage: 6
executionPhase: F
kind: executable-trace
optional: true
profile: governance
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - E-001
  - E-053
unlocks:
  - F-034
  - G-063
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# F-FR-036: Trace and prove FR-036 — Allow agent-proposed schema changes through scratch, judge, approval, and restricted execution

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `governance`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** Canonical Stage 6 trace
**Kind:** `executable-trace`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`E-001`](../phase-e/e-001-populate-and-govern-semantic-schema-metadata-over-the-phase-a-catalog-fo.md), [`E-053`](../phase-e/e-053-implement-capability-profile-acceptance-workflow.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Canonical source:** AgentDb specification `1.1`, `§31`, `FR-036`

## Canonical obligation

> Allow agent-proposed schema changes through scratch, judge, approval, and restricted execution

## Executable evidence

The owning package must expose a focused automated test through the public command, query, migration, or contract boundary established by `E-001`. Record the test path, fixture IDs, durable rows/events, returned result or error, and the completed `F-034` result. A prose assertion, skipped test, missing artifact, or evidence that contradicts specification 1.1 fails this trace.

## Required cases

- Prove the smallest authorized happy path and its durable evidence.
- Prove the unauthorized or invalid-state path fails closed without forbidden rows, events, disclosure, or external effects.
- Exercise retry/idempotency and, where the clause admits races, a deterministic concurrent or stale-writer case.
- Exercise recovery after rollback/restart where the obligation changes durable state.

## Validation

Run from the repository root (PowerShell or any shell with Node.js):

```powershell
node -e "const fs=require('node:fs');const s=fs.readFileSync('docs/normative/agent.db -- full spec.md','utf8');if(!s.includes('FR-036'))process.exit(1);if(!fs.existsSync('docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-001-populate-and-govern-semantic-schema-metadata-over-the-phase-a-catalog-fo.md'))process.exit(1)"
```

Then run the focused test named in the handoff and the `F-034` gate. The trace fails if either command is absent, nonzero, skipped, or does not assert the canonical obligation.

## Handoff

Record exact implementation and test paths, commands and exit codes, positive/negative/concurrency/idempotency/recovery results, and any blocking contradiction for 001V/001X. Assignment rationale: Specification 1.1 FR-036 is principally delivered in Stage 6; the phase directory is only storage.

## Capability-profile contract

This is positive optional work for the signed `governance` profile. E-053 must verify and durably record the manifest signature, profile version, selected capabilities, and artifact checksums before any migration, command, route, OpenAPI surface, or SDK contract in this ticket activates. Baseline migrations and schema snapshots create no DDL for the six governed-evolution table families (`schema_change_requests`, `schema_change_revisions`, `schema_change_operations`, `schema_validation_runs`, `schema_migration_runs`, and `scratch_environments`); before acceptance, affected commands and HTTP routes return exactly `capability_not_installed`. Accepted-profile verification installs only declared families and requires migrations, the semantic catalog, schema snapshots, OpenAPI, SDK artifacts, and tests to agree. This ticket is excluded from mandatory baseline gate closure.
