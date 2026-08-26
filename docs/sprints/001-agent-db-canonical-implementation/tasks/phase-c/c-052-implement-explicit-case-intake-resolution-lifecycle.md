---
id: C-052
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
  - C-049
unlocks:
  - C-046
  - C-048
  - C-API-009
  - C-CMD-022
  - C-CMD-023
  - C-CMD-024
  - C-CMD-025
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-052: Implement inbox to intake to resolution-candidate processing with explicit acceptance, proposal, resolution, or quarantine

**Phase:** C — Long-running coordination  
**Track:** C.4 Typed coordination boundaries  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`C-049`](c-049-create-case-intakes-with-immutable-receipt-and-processing-identity.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Canonical source:** [AgentDb Canonical Specification 1.1](../../../../normative/agent.db%20--%20full%20spec.md), especially §§10, 14–16, 23.4–23.8, and 34 Stage 4

## Objective

Implement inbox to intake to resolution-candidate processing with explicit acceptance, proposal, resolution, or quarantine.

## Contract

Preserve tenant binding, typed authority, immutable receipt and provenance identities, expected-version and idempotency behavior, attributed canonical events, and non-leaking errors. Receipt, intake, signal, and bulk-ingestion identities remain distinct.

## Acceptance criteria

- [ ] The named schema or boundary is implemented and generated contracts round-trip without drift.
- [ ] Happy path, cross-tenant denial, same-key replay, different-payload conflict, and relevant concurrency behavior are tested.
- [ ] No direct arbitrary fact append or implicit case creation bypasses typed resolution.
