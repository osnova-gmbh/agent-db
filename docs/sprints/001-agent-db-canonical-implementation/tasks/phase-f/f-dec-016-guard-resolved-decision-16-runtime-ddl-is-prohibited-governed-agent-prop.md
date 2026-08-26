---
id: B-DEC-016
phase: F
stage: 6
executionPhase: F
kind: executable-trace
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-053
  - B-083
unlocks:
  - F-034
  - G-065
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# B-DEC-016: Guard DEC-016 — Every production execution requires a work attempt and inherits constrained

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `baseline`  
**Optional:** `no`  
**Owning Stage gate:** `F-034`

**Phase:** Canonical Stage 2 trace
**Kind:** `executable-trace`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`A-053`](../phase-a/a-053-create-stable-capabilities-and-scoped-capability-grants.md), [`B-083`](../phase-b/b-083-run-and-record-the-phase-b-gate.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Canonical source:** AgentDb specification `1.1`, `§35`, `DEC-016`

## Canonical obligation

> Every production execution requires a work attempt and inherits constrained

## Executable evidence

The owning package must expose a focused automated test through the public command, query, migration, or contract boundary established by `A-053`. Record the test path, fixture IDs, durable rows/events, returned result or error, and the completed `B-083` result. A prose assertion, skipped test, missing artifact, or evidence that contradicts specification 1.1 fails this trace.

## Required cases

- Prove the smallest authorized happy path and its durable evidence.
- Prove the unauthorized or invalid-state path fails closed without forbidden rows, events, disclosure, or external effects.
- Exercise retry/idempotency and, where the clause admits races, a deterministic concurrent or stale-writer case.
- Exercise recovery after rollback/restart where the obligation changes durable state.

## Validation

Run from the repository root (PowerShell or any shell with Node.js):

```powershell
node -e "const fs=require('node:fs');if(!fs.existsSync('docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-dec-016-guard-resolved-decision-16-runtime-ddl-is-prohibited-governed-agent-prop.md')||!fs.existsSync('docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-083-run-and-record-the-phase-b-gate.md'))process.exit(1)"
```

Then run the focused test named in the handoff and the `B-083` gate. The trace fails if either command is absent, nonzero, skipped, or does not assert the canonical obligation.

## Handoff

Record exact implementation and test paths, commands and exit codes, positive/negative/concurrency/idempotency/recovery results, and any blocking contradiction for 001V/001X. Assignment rationale: Specification 1.1 DEC-016 is principally delivered in Stage 2; the phase directory is only storage.

## Capability-profile contract

This is mandatory baseline evidence and does not activate optional physical contracts. Baseline migrations and schema snapshots omit ingestion/analytics, learning, reference and domain modules, advanced capabilities, and all six governed-evolution table families: `schema_change_requests`, `schema_change_revisions`, `schema_change_operations`, `schema_validation_runs`, `schema_migration_runs`, and `scratch_environments`. Tests use database introspection to prove physical absence, prove runtime DDL denial, and assert exactly `capability_not_installed` from every affected command and HTTP route before signed profile acceptance.
