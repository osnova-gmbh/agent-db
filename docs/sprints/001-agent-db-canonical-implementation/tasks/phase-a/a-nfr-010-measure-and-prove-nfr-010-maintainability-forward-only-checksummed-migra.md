---
id: A-NFR-010
phase: A
stage: 0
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
  - A-012
  - G-001
  - G-072
unlocks:
  - A-091
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-091
resources: []
migrationSlot: null
---

# A-NFR-010: Measure and prove NFR-010 — forward-only checksummed migrations and generated contracts prevent schema/API drift

**Phase:** Canonical Stage 7 trace
**Kind:** `executable-trace`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Stage policy:** `agentdb-stage-policy/1.0.0`
**Canonical stage:** `7`
**Profile:** `hosted`
**Gate:** `G-072`
**Dependencies:** [`A-012`](a-012-create-schema-migrations-and-component-versions-ledgers.md), [`G-001`](../phase-g/g-001-complete-v1-resources-for-all-canonical-command-query-families-not-deliv.md), [`G-072`](../phase-g/g-072-run-and-record-the-phase-g-and-final-release-gate.md)
**requiredLeaves:** []
**gateMemberships:** ["A-091"]
**Canonical source:** AgentDb specification `1.1`, `§32`, `NFR-010`

## Canonical obligation

> forward-only checksummed migrations and generated contracts prevent schema/API drift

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
node -e "const fs=require('node:fs');const s=fs.readFileSync('docs/normative/agent.db -- full spec.md','utf8');if(!s.includes('NFR-010'))process.exit(1);if(!fs.existsSync('docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/g-001-complete-v1-resources-for-all-canonical-command-query-families-not-deliv.md'))process.exit(1)"
```

Then run the focused test named in the handoff and the `G-072` gate. The trace fails if either command is absent, nonzero, skipped, or does not assert the canonical obligation.

## Handoff

Record exact implementation and test paths, commands and exit codes, positive/negative/concurrency/idempotency/recovery results, and any blocking contradiction for 001V/001X. Assignment rationale: Specification 1.1 NFR-010 is principally delivered in Stage 7; the phase directory is only storage.

## Specification 1.1 reconciliation

Treat `core.schema_migrations` as the immutable applied-migration and checksum authority and `core.component_versions` as the separate product, schema, API, queue, OpenAPI, SDK, and release compatibility authority. Migration ordering, tamper detection, startup/readiness checks, and maintainability evidence must test the appropriate ledger independently; neither ledger may stand in for or rewrite the other. This contract is directly supported by specification 1.1 §§6.4, 20.3, 28.3, and 29.1.

Evidence must include independent drift cases: an altered applied-migration checksum fails against `core.schema_migrations`, while each incompatible product, schema, API, queue, OpenAPI, SDK, or release surface fails against `core.component_versions` without changing migration history.
