---
id: D-NFR-006
phase: D
stage: 5
executionPhase: D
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
  - D-001
unlocks:
  - D-064
  - G-064
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-NFR-006: Measure and prove NFR-006 — agent, model, tool, policy, schema, context, evidence, and code versions are attributable

**Phase:** Canonical Stage 5 trace
**Kind:** `executable-trace`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Stage policy:** `agentdb-stage-policy/1.0.0`
**Canonical stage:** `5`
**Profile:** `baseline`
**Gate:** `D-064`
**Dependencies:** [`D-001`](d-001-spike-and-select-standalone-object-storage-plus-envelope-encryption-impl.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Canonical source:** AgentDb specification `1.1`, `§32`, `NFR-006`

## Canonical obligation

> agent, model, tool, policy, schema, context, evidence, and code versions are attributable

## Executable evidence

The owning package must expose a focused automated test through the public command, query, migration, or contract boundary established by `D-001`. Record the test path, fixture IDs, durable rows/events, returned result or error, and the completed `D-064` result. A prose assertion, skipped test, missing artifact, or evidence that contradicts specification 1.1 fails this trace.

## Required cases

- Prove the smallest authorized happy path and its durable evidence.
- Prove the unauthorized or invalid-state path fails closed without forbidden rows, events, disclosure, or external effects.
- Exercise retry/idempotency and, where the clause admits races, a deterministic concurrent or stale-writer case.
- Exercise recovery after rollback/restart where the obligation changes durable state.

## Validation

Run from the repository root (PowerShell or any shell with Node.js):

```powershell
node -e "const fs=require('node:fs');const s=fs.readFileSync('docs/normative/agent.db -- full spec.md','utf8');if(!s.includes('NFR-006'))process.exit(1);if(!fs.existsSync('docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/d-001-spike-and-select-standalone-object-storage-plus-envelope-encryption-impl.md'))process.exit(1)"
```

Then run the focused test named in the handoff and the `D-064` gate. The trace fails if either command is absent, nonzero, skipped, or does not assert the canonical obligation.

## Handoff

Record exact implementation and test paths, commands and exit codes, positive/negative/concurrency/idempotency/recovery results, and any blocking contradiction for 001V/001X. Assignment rationale: Specification 1.1 NFR-006 is principally delivered in Stage 5; the phase directory is only storage.
