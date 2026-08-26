---
id: A-API-005
phase: A
stage: 1
executionPhase: A
kind: api-resource
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-070
  - A-072
  - A-074
  - A-075
  - A-CMD-023
unlocks:
  - A-106
  - B-092
  - B-105
  - B-110
  - B-API-008
  - B-CMD-042
  - B-DB-031
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-API-005: Implement `/v1/events`

**Phase:** A — Executable foundation
**Track:** Required HTTP resources
**Kind:** `api-resource`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-070`, `A-072`, `A-074`, `A-075`, `A-CMD-023`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-086`, `B-092`, `B-105`, `B-110`, `B-API-008`, `B-CMD-042`, `B-DB-031`, `G-INV-001`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.1–10.7, 23.5, and 24.2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement generated, bounded event retrieval and authorized correction entry points without exposing arbitrary generic append.

## Required implementation

1. Generate camelCase contract/OpenAPI/SDK shapes from one source for event envelope, immutable type/version identity, effective/historical attribution, relationships, typed platform links, stream memberships, and stable errors.
2. Authenticate and establish transaction-local platform or tenant context; query only bounded security-barrier projections with effective-access filtering.
3. Use keyset cursors from authoritative stream positions. Never order by `occurredAt`, queue position, or merged timestamps.
4. Apply link/payload classification, retention, purpose, and redaction before disclosure; return nonleaking not-found/permission results.
5. Route correction requests only to `correct_event_attribution` with idempotency/expected-head inputs.
6. Do not expose public `emit_event`, raw append, direct table DML, unbounded collections, hidden post-response writes, or provider/storage authority.

## Required tests

- Round-trip generated event/query/correction contracts and one platform/tenant fixture.
- Verify effective versus historical attribution, relationship provenance, typed platform links, stable cursors, and redaction.
- Reject cross-tenant/unauthorized access, unbounded or malformed cursors, hidden payload/link disclosure, arbitrary append, and source-time ordering.
- Prove contract drift, stable errors, idempotent correction mapping, and no direct protected-table access.

## Acceptance criteria

- `/v1/events` exposes canonical immutable facts through authorized bounded projections only.
- Run-specific event access composes this contract with `run.events` and `run_event_stream` in Phase B.
- Focused API/contract tests and the owning package lint/type-check pass.

## Handoff

Record generated checksums, operation-to-query/command mapping, cursor and redaction fixtures, authorization matrix, drift result, and Phase B run-event consumers.
