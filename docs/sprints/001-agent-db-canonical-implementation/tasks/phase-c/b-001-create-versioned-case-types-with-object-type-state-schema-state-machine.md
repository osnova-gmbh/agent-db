---
id: B-001
phase: C
stage: 4
executionPhase: C
kind: implementation
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - B-111
unlocks:
  - C-048
  - C-FR-022
  - C-FR-023
  - C-FR-024
  - C-FR-025
  - C-FR-026
  - C-FR-027
  - C-FR-028
  - C-FR-029
  - C-FR-030
  - C-NFR-005
  - C-PRO-030
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# B-001: Create versioned case_types with object type, state schema, state machine, completion policy, defaults, and module binding

**Phase:** C — Long-running coordination  
**Track:** C.0 Stage 4 case and task foundation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-111`](../phase-b/b-111-run-and-record-the-stage-3-coordination-hardening-gate.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Canonical source:** [AgentDb Canonical Specification 1.1](../../../../normative/agent.db%20--%20full%20spec.md), especially §§9–16 and 34 Stage 4

## Objective

Create versioned `case_types` with object type, state schema, state machine, completion policy, defaults, and module binding.

## Contract

Implement this Stage 4 leaf through the canonical object, command, event, authorization, expected-version, idempotency, and tenant-isolation boundaries. Reuse shared event-stream contracts and immutable provenance; transport state is never canonical authority.

## Acceptance criteria

- [ ] The objective is implemented with focused happy-path, authorization, replay/conflict, and concurrency coverage where applicable.
- [ ] Canonical state, immutable history, transport state, runtime execution, and external effects remain distinct.
- [ ] The owning package's lint, type-check, and related integration tests pass.
