---
id: B-PRO-021
phase: B
stage: 3
executionPhase: B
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
  - B-032
unlocks:
  - B-111
  - G-067
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-111
resources: []
migrationSlot: null
---

# B-PRO-021: Enforce PRO-021 — AgentDb must not grant ordinary agents direct protected-table DML or runtime DDL

**Phase:** Canonical Stage 3 trace
**Kind:** `executable-trace`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Stage policy:** `agentdb-stage-policy/1.0.0`
**Canonical stage:** `3`
**Profile:** `baseline`
**Gate:** `B-111`
**Dependencies:** [`B-032`](b-032-create-optional-sessions-with-case-artifact-access-and-no-canonical-trut.md)
**requiredLeaves:** []
**gateMemberships:** ["B-111"]
**Canonical source:** AgentDb specification `1.1`, `§37`, `PRO-021`

## Canonical obligation

> AgentDb must not grant ordinary agents direct protected-table DML or runtime DDL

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
node -e "const fs=require('node:fs');if(!fs.existsSync('docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-pro-021-agentdb-must-not-grant-ordinary-agents-direct-protected-table-dml-or-run.md')||!fs.existsSync('docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-111-run-and-record-the-stage-3-coordination-hardening-gate.md'))process.exit(1)"
```

Then run the focused test named in the handoff and the `B-111` gate. The trace fails if either command is absent, nonzero, skipped, or does not assert the canonical obligation.

## Handoff

Record exact implementation and test paths, commands and exit codes, positive/negative/concurrency/idempotency/recovery results, and any blocking contradiction for 001V/001X. Assignment rationale: Specification 1.1 PRO-021 is principally delivered in Stage 3; the phase directory is only storage.
