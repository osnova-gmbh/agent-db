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
