---
id: G-FR-065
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
  - G-063
  - G-072
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-FR-065: Trace and prove FR-065 — Advertise one baseline capability profile and return capability_not_installed until optional profiles and their physical contracts are accepted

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
**Canonical source:** AgentDb specification `1.1`, `§31`, `FR-065`

## Canonical obligation

> Advertise one baseline capability profile and return capability_not_installed until optional profiles and their physical contracts are accepted

## Executable evidence

The owning package must expose a focused automated test through the public command, HTTP, migration, and generated-contract boundaries. The mandatory baseline fixture verifies the E-052 manifest signature, version, selected baseline capabilities, and checksums; introspects the database to prove that ingestion/analytics, learning, optional-module, advanced-capability, and all six governed-evolution table families are physically absent; proves runtime DDL denial; and asserts the exact stable code `capability_not_installed` from every affected command and HTTP route. Empty optional tables and no-op handlers fail this trace.

When, and only when, a signed optional profile is selected, conditional positive evidence must show that E-053 recorded acceptance before migration, only the declared family was installed, every unselected family stayed physically absent, and migrations, catalog, schema snapshots, OpenAPI, SDK artifacts, and tests agree with the accepted checksums. Optional positive evidence is not a mandatory baseline release dependency.

## Required cases

- Prove the smallest authorized happy path and its durable evidence.
- Prove the unauthorized or invalid-state path fails closed without forbidden rows, events, disclosure, or external effects.
- Exercise retry/idempotency and, where the clause admits races, a deterministic concurrent or stale-writer case.
- Exercise recovery after rollback/restart where the obligation changes durable state.
- Run the baseline-negative fixture unconditionally and the selected-profile positive matrix conditionally for each selected profile.

## Validation

Run from the repository root (PowerShell or any shell with Node.js):

```powershell
node -e "throw new Error('G-FR-065: focused acceptance test required for this ticket obligation')"
```

Then run the focused test named in the handoff and the `G-072` gate. The trace fails if either command is absent, nonzero, skipped, or does not assert the canonical obligation.

## Handoff

Record exact implementation and test paths, commands and exit codes, positive/negative/concurrency/idempotency/recovery results, and any blocking contradiction for 001V/001X. Assignment rationale: Specification 1.1 FR-065 is principally delivered in Stage 7; the phase directory is only storage.
