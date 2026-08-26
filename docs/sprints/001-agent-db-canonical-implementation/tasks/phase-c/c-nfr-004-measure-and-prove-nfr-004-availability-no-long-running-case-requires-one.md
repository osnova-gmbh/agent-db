---
id: B-NFR-004
phase: C
stage: 3
executionPhase: C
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
  - G-064
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-111
resources: []
migrationSlot: null
---

# B-NFR-004: Measure and prove NFR-004 — no long-running case requires one long-lived process or lease

**Phase:** Canonical Stage 3 trace
**Kind:** `executable-trace`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Stage policy:** `agentdb-stage-policy/1.0.0`
**Canonical stage:** `3`
**Profile:** `baseline`
**Gate:** `B-111`
**Dependencies:** [`B-032`](../phase-b/b-032-create-optional-sessions-with-case-artifact-access-and-no-canonical-trut.md)
**requiredLeaves:** []
**gateMemberships:** ["B-111"]
**Canonical source:** AgentDb specification `1.1`, `§32`, `NFR-004`

## Canonical obligation

> no long-running case requires one long-lived process or lease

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
node -e "const fs=require('node:fs');const s=fs.readFileSync('docs/normative/agent.db -- full spec.md','utf8');if(!s.includes('NFR-004'))process.exit(1);if(!fs.existsSync('docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-032-create-optional-sessions-with-case-artifact-access-and-no-canonical-trut.md'))process.exit(1)"
```

Then run the focused test named in the handoff and the `B-111` gate. The trace fails if either command is absent, nonzero, skipped, or does not assert the canonical obligation.

## Handoff

Record exact implementation and test paths, commands and exit codes, positive/negative/concurrency/idempotency/recovery results, and any blocking contradiction for 001V/001X. Assignment rationale: Specification 1.1 NFR-004 is principally delivered in Stage 3; the phase directory is only storage.
