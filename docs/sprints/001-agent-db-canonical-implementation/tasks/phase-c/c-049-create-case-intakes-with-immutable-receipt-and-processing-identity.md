---
id: C-049
phase: C
stage: 4
executionPhase: C
kind: schema
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-077
unlocks:
  - C-046
  - C-048
  - C-050
  - C-052
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-049: Create typed case_intakes with immutable receipt linkage and processing identity

**Phase:** C — Long-running coordination  
**Track:** C.4 Typed coordination boundaries  
**Kind:** `schema`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-077`](../phase-a/a-077-create-inbox-messages-with-source-identity-payload-commitment-processing.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Canonical source:** [AgentDb Canonical Specification 1.1](../../../../normative/agent.db%20--%20full%20spec.md), especially §§10, 14–16, 23.4–23.8, and 34 Stage 4

## Objective

Create typed case_intakes with immutable receipt linkage and processing identity.

## Contract

Preserve tenant binding, typed authority, immutable receipt and provenance identities, expected-version and idempotency behavior, attributed canonical events, and non-leaking errors. Receipt, intake, signal, and bulk-ingestion identities remain distinct.

## Acceptance criteria

- [ ] The named schema or boundary is implemented and generated contracts round-trip without drift.
- [ ] Happy path, cross-tenant denial, same-key replay, different-payload conflict, and relevant concurrency behavior are tested.
- [ ] No direct arbitrary fact append or implicit case creation bypasses typed resolution.
