---
id: B-PRO-018
phase: E
stage: 6
executionPhase: E
kind: executable-trace
optional: true
profile: learning
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - B-032
  - B-111
  - E-053
unlocks:
  - F-034
  - G-067
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# B-PRO-018: Enforce PRO-018 — AgentDb must not accept arbitrary unattributed event facts

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `learning`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** Canonical Stage 3 trace
**Kind:** `executable-trace`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-032`](../phase-b/b-032-create-optional-sessions-with-case-artifact-access-and-no-canonical-trut.md), [`B-111`](../phase-b/b-111-run-and-record-the-stage-3-coordination-hardening-gate.md), [`E-053`](../phase-e/e-053-implement-capability-profile-acceptance-workflow.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Canonical source:** AgentDb specification `1.1`, `§37`, `PRO-018`

## Canonical obligation

> AgentDb must not accept arbitrary unattributed event facts

## Executable evidence

The owning package must expose a focused automated test through the public command, query, migration, or contract boundary established by `B-032`. Record the test path, fixture IDs, durable rows/events, returned result or error, and the completed `B-111` result. A prose assertion, skipped test, missing artifact, or evidence that contradicts specification 1.1 fails this trace.

## Required cases

- Prove the smallest authorized happy path and its durable evidence.
- Prove the unauthorized or invalid-state path fails closed without forbidden rows, events, disclosure, or external effects.
- Exercise retry/idempotency and, where the clause admits races, a deterministic concurrent or stale-writer case.
- Exercise recovery after rollback/restart where the obligation changes durable state.

## Validation

Run from the repository root (PowerShell or any shell with Node.js):

```powershell
node -e "const fs=require('node:fs');if(!fs.existsSync('docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/e-pro-018-enforce-prohibition-18-agentdb-must-not-silently-apply-learnings-or-sche.md')||!fs.existsSync('docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-111-run-and-record-the-stage-3-coordination-hardening-gate.md'))process.exit(1)"
```

Then run the focused test named in the handoff and the `B-111` gate. The trace fails if either command is absent, nonzero, skipped, or does not assert the canonical obligation.

## Handoff

Record exact implementation and test paths, commands and exit codes, positive/negative/concurrency/idempotency/recovery results, and any blocking contradiction for 001V/001X. Assignment rationale: Specification 1.1 PRO-018 is principally delivered in Stage 3; the phase directory is only storage.

## Capability-profile contract

This is positive optional work for the signed `learning` profile. E-053 must verify and durably record the manifest signature, profile version, selected capabilities, and artifact checksums before any migration, command, route, OpenAPI surface, or SDK contract in this ticket activates. Baseline migrations and schema snapshots create no DDL for the `learning` physical family; before acceptance, affected commands and HTTP routes return exactly `capability_not_installed`. Accepted-profile verification installs only declared families and requires migrations, the semantic catalog, schema snapshots, OpenAPI, SDK artifacts, and tests to agree. This ticket is excluded from mandatory baseline gate closure.
