# C-051: Create immutable case_state_facts attributed to accepted typed commands and canonical events

**Phase:** C — Long-running coordination  
**Track:** C.4 Typed coordination boundaries  
**Kind:** `schema`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-004`](b-004-create-immutable-case-state-versions-with-schema-version-cause-event-seq.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Canonical source:** [AgentDb Canonical Specification 1.1](../../../../normative/agent.db%20--%20full%20spec.md), especially §§10, 14–16, 23.4–23.8, and 34 Stage 4

## Objective

Create immutable case_state_facts attributed to accepted typed commands and canonical events.

## Contract

Preserve tenant binding, typed authority, immutable receipt and provenance identities, expected-version and idempotency behavior, attributed canonical events, and non-leaking errors. Receipt, intake, signal, and bulk-ingestion identities remain distinct.

## Acceptance criteria

- [ ] The named schema or boundary is implemented and generated contracts round-trip without drift.
- [ ] Happy path, cross-tenant denial, same-key replay, different-payload conflict, and relevant concurrency behavior are tested.
- [ ] No direct arbitrary fact append or implicit case creation bypasses typed resolution.
