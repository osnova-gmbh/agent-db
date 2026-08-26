# C-NFR-005: Measure and prove NFR-005 — indexes and bounded commands support tenant, case, queue, and time access paths; large bodies are externalized

**Phase:** Canonical Stage 4 trace
**Kind:** `executable-trace`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Stage policy:** `agentdb-stage-policy/1.0.0`
**Canonical stage:** `4`
**Profile:** `baseline`
**Gate:** `C-048`
**Dependencies:** [`B-001`](../phase-b/b-001-create-versioned-case-types-with-object-type-state-schema-state-machine.md), [`C-048`](../phase-c/c-048-run-and-record-the-phase-c-gate.md)
**Canonical source:** AgentDb specification `1.1`, `§32`, `NFR-005`

## Canonical obligation

> indexes and bounded commands support tenant, case, queue, and time access paths; large bodies are externalized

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
node -e "const fs=require('node:fs');const s=fs.readFileSync('docs/normative/agent.db -- full spec.md','utf8');if(!s.includes('NFR-005'))process.exit(1);if(!fs.existsSync('docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/b-001-create-versioned-case-types-with-object-type-state-schema-state-machine.md'))process.exit(1)"
```

Then run the focused test named in the handoff and the `C-048` gate. The trace fails if either command is absent, nonzero, skipped, or does not assert the canonical obligation.

## Handoff

Record exact implementation and test paths, commands and exit codes, positive/negative/concurrency/idempotency/recovery results, and any blocking contradiction for 001V/001X. Assignment rationale: Specification 1.1 NFR-005 is principally delivered in Stage 4; the phase directory is only storage.
