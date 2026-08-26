---
id: B-FR-050
phase: B
stage: 2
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
  - A-053
unlocks:
  - B-083
  - G-063
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-FR-050: Trace and prove FR-050 — Bind every tenant installation to one operational agent principal and every deployment to a compatible installation/version/pool route

**Phase:** Canonical Stage 2 trace
**Kind:** `executable-trace`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Stage policy:** `agentdb-stage-policy/1.0.0`
**Canonical stage:** `2`
**Profile:** `baseline`
**Gate:** `B-083`
**Dependencies:** [`A-053`](../phase-a/a-053-create-stable-capabilities-and-scoped-capability-grants.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Canonical source:** AgentDb specification `1.1`, `§31`, `FR-050`

## Canonical obligation

> Bind every tenant installation to one operational agent principal and every deployment to a compatible installation/version/pool route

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
node -e "const fs=require('node:fs');const s=fs.readFileSync('docs/normative/agent.db -- full spec.md','utf8');if(!s.includes('FR-050'))process.exit(1);if(!fs.existsSync('docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/a-053-create-stable-capabilities-and-scoped-capability-grants.md'))process.exit(1)"
```

Then run the focused test named in the handoff and the `B-083` gate. The trace fails if either command is absent, nonzero, skipped, or does not assert the canonical obligation.

## Handoff

Record exact implementation and test paths, commands and exit codes, positive/negative/concurrency/idempotency/recovery results, and any blocking contradiction for 001V/001X. Assignment rationale: Specification 1.1 FR-050 is principally delivered in Stage 2; the phase directory is only storage.
