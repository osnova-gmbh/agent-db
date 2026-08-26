---
id: C-FR-026
phase: C
stage: 4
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
  - B-001
unlocks:
  - C-048
  - G-063
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-FR-026: Trace and prove FR-026 — Store structured communications, waits, signals, decisions, attention, and handoffs

**Phase:** Canonical Stage 4 trace
**Kind:** `executable-trace`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Stage policy:** `agentdb-stage-policy/1.0.0`
**Canonical stage:** `4`
**Profile:** `baseline`
**Gate:** `C-048`
**Dependencies:** [`B-001`](../phase-b/b-001-create-versioned-case-types-with-object-type-state-schema-state-machine.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Canonical source:** AgentDb specification `1.1`, `§31`, `FR-026`

## Canonical obligation

> Store structured communications, waits, signals, decisions, attention, and handoffs

## Executable evidence

The owning package must expose a focused automated test through the public command, query, migration, or contract boundary established by `B-001`. Record the test path, fixture IDs, durable rows/events, returned result or error, and the completed `C-048` result. A prose assertion, skipped test, missing artifact, or evidence that contradicts specification 1.1 fails this trace.

## Required cases

- Prove the smallest authorized happy path and its durable evidence.
- Prove the unauthorized or invalid-state path fails closed without forbidden rows, events, disclosure, or external effects.
- Exercise retry/idempotency and, where the clause admits races, a deterministic concurrent or stale-writer case.
- Exercise recovery after rollback/restart where the obligation changes durable state.

## Validation

Run from the repository root (PowerShell or any shell with Node.js):

```powershell
node -e "const fs=require('node:fs');const s=fs.readFileSync('docs/normative/agent.db -- full spec.md','utf8');if(!s.includes('FR-026'))process.exit(1);if(!fs.existsSync('docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-001-create-versioned-case-types-with-object-type-state-schema-state-machine.md'))process.exit(1)"
```

Then run the focused test named in the handoff and the `C-048` gate. The trace fails if either command is absent, nonzero, skipped, or does not assert the canonical obligation.

## Handoff

Record exact implementation and test paths, commands and exit codes, positive/negative/concurrency/idempotency/recovery results, and any blocking contradiction for 001V/001X. Assignment rationale: Specification 1.1 FR-026 is principally delivered in Stage 4; the phase directory is only storage.
