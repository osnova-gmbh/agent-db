---
id: G-NFR-016
phase: G
stage: 7
executionPhase: G
kind: executable-trace
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - G-001
unlocks:
  - G-064
  - G-072
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-NFR-016: Measure and prove NFR-016 — supported tenant-schema count, catalog size, migration fan-out/window, backup/restore time, and failure isolation are measured and published; overflow uses another installation or dedicated_database

**Phase:** Canonical Stage 7 trace
**Kind:** `executable-trace`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Stage policy:** `agentdb-stage-policy/1.0.0`
**Canonical stage:** `7`
**Profile:** `hosted`
**Gate:** `G-072`
**Dependencies:** [`G-001`](g-001-complete-v1-resources-for-all-canonical-command-query-families-not-deliv.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Canonical source:** AgentDb specification `1.1`, `§32`, `NFR-016`

## Canonical obligation

> supported tenant-schema count, catalog size, migration fan-out/window, backup/restore time, and failure isolation are measured and published; overflow uses another installation or dedicated_database

## Executable evidence

The owning package must expose a focused automated test through the public command, query, migration, or contract boundary established by `G-001`. Record the test path, fixture IDs, durable rows/events, returned result or error, and the completed `G-072` result. A prose assertion, skipped test, missing artifact, or evidence that contradicts specification 1.1 fails this trace.

## Required cases

- Prove the smallest authorized happy path and its durable evidence.
- Prove the unauthorized or invalid-state path fails closed without forbidden rows, events, disclosure, or external effects.
- Exercise retry/idempotency and, where the clause admits races, a deterministic concurrent or stale-writer case.
- Exercise recovery after rollback/restart where the obligation changes durable state.

## Validation

Run from the repository root (PowerShell or any shell with Node.js):

```powershell
node -e "throw new Error('G-NFR-016: focused acceptance test required for this ticket obligation')"
```

Then run the focused test named in the handoff and the `G-072` gate. The trace fails if either command is absent, nonzero, skipped, or does not assert the canonical obligation.

## Handoff

Record exact implementation and test paths, commands and exit codes, positive/negative/concurrency/idempotency/recovery results, and any blocking contradiction for 001V/001X. Assignment rationale: Specification 1.1 NFR-016 is principally delivered in Stage 7; the phase directory is only storage.
