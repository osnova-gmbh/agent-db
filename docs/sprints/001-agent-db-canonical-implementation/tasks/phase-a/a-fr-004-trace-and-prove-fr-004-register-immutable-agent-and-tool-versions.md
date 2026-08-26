---
id: A-FR-004
phase: A
stage: 1
executionPhase: A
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
  - A-021
unlocks:
  - A-106
  - G-063
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-FR-004: Trace and prove FR-004 — Register governed publishers, stable agent definitions, immutable agent/tool versions, and tenant installations

**Phase:** Canonical Stage 1 trace
**Kind:** `executable-trace`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Stage policy:** `agentdb-stage-policy/1.0.0`
**Canonical stage:** `1`
**Profile:** `baseline`
**Gate:** `A-106`
**Dependencies:** [`A-021`](a-021-implement-trusted-authentication-to-tenant-principal-resolution-at-the-a.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Canonical source:** AgentDb specification `1.1`, `§31`, `FR-004`

## Canonical obligation

> Register governed publishers, stable agent definitions, immutable agent/tool versions, and tenant installations

## Executable evidence

The owning package must expose a focused automated test through the public command, query, migration, or contract boundary established by `A-021`. Record the test path, fixture IDs, durable rows/events, returned result or error, and the completed `A-106` result. A prose assertion, skipped test, missing artifact, or evidence that contradicts specification 1.1 fails this trace.

## Required cases

- Prove the smallest authorized happy path and its durable evidence.
- Prove the unauthorized or invalid-state path fails closed without forbidden rows, events, disclosure, or external effects.
- Exercise retry/idempotency and, where the clause admits races, a deterministic concurrent or stale-writer case.
- Exercise recovery after rollback/restart where the obligation changes durable state.

## Validation

Run from the repository root (PowerShell or any shell with Node.js):

```powershell
node -e "const fs=require('node:fs');const s=fs.readFileSync('docs/normative/agent.db -- full spec.md','utf8');if(!s.includes('FR-004'))process.exit(1);if(!fs.existsSync('docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-021-implement-trusted-authentication-to-tenant-principal-resolution-at-the-a.md'))process.exit(1)"
```

Then run the focused test named in the handoff and the `A-106` gate. The trace fails if either command is absent, nonzero, skipped, or does not assert the canonical obligation.

## Handoff

Record exact implementation and test paths, commands and exit codes, positive/negative/concurrency/idempotency/recovery results, and any blocking contradiction for 001V/001X. Assignment rationale: Specification 1.1 FR-004 is principally delivered in Stage 1; the phase directory is only storage.
