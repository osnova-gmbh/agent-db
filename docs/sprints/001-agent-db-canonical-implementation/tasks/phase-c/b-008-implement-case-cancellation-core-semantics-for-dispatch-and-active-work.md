# B-008: Implement case cancellation core semantics for dispatch and active work, plus typed extension hooks for later wait/action cancellation handlers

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

Implement case cancellation core semantics for dispatch and active work, plus typed extension hooks for later wait/action cancellation handlers.

## Contract

Implement this Stage 4 leaf through the canonical object, command, event, authorization, expected-version, idempotency, and tenant-isolation boundaries. Reuse shared event-stream contracts and immutable provenance; transport state is never canonical authority.

## Acceptance criteria

- [ ] The objective is implemented with focused happy-path, authorization, replay/conflict, and concurrency coverage where applicable.
- [ ] Canonical state, immutable history, transport state, runtime execution, and external effects remain distinct.
- [ ] The owning package's lint, type-check, and related integration tests pass.
