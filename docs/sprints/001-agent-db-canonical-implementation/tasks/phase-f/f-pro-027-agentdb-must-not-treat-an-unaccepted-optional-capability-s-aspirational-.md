---
id: F-PRO-027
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
  - E-001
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

# F-PRO-027: Enforce PRO-027 — AgentDb must not treat an unaccepted optional capability's aspirational tables as a baseline

**Phase:** Canonical Stage 6 trace
**Kind:** `executable-trace`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Stage policy:** `agentdb-stage-policy/1.0.0`
**Canonical stage:** `6`
**Profile:** `baseline`
**Gate:** `F-034`
**Dependencies:** [`E-001`](../phase-e/e-001-populate-and-govern-semantic-schema-metadata-over-the-phase-a-catalog-fo.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Canonical source:** AgentDb specification `1.1`, `§37`, `PRO-027`

## Canonical obligation

> AgentDb must not treat an unaccepted optional capability's aspirational tables as a baseline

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
node -e "const fs=require('node:fs');if(!fs.existsSync('docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-pro-027-agentdb-must-not-treat-an-unaccepted-optional-capability-s-aspirational-.md')||!fs.existsSync('docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/f-034-run-and-record-the-phase-f-gate.md'))process.exit(1)"
```

Then run the focused test named in the handoff and the `F-034` gate. The trace fails if either command is absent, nonzero, skipped, or does not assert the canonical obligation.

## Handoff

Record exact implementation and test paths, commands and exit codes, positive/negative/concurrency/idempotency/recovery results, and any blocking contradiction for 001V/001X. Assignment rationale: Specification 1.1 PRO-027 is principally delivered in Stage 6; the phase directory is only storage.
