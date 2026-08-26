---
id: B-DB-028
phase: B
stage: 2
executionPhase: B
kind: schema-leaf
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-001
  - A-070
  - A-071
  - A-079
  - A-107
  - A-CMD-024
  - A-DB-029
  - A-DB-037
  - A-DB-046
  - B-084
  - B-085
  - B-086
  - B-087
  - B-088
  - B-DB-032
unlocks:
  - B-083
  - B-089
  - B-098
  - B-107
  - B-CMD-039
  - B-DB-031
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-DB-028: Implement query-admission constraints and idempotency commitments

**Phase:** B — Stage 2 executable publication/query vertical
**Track:** Deterministic routing and atomic query acceptance
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-001`, `A-070`, `A-071`, `A-079`, `A-107`, `A-CMD-024`, `A-DB-029`, `A-DB-037`, `A-DB-046`, `B-084`, `B-085`, `B-086`, `B-087`, `B-088`, `B-DB-032`
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** `B-089`, `B-098`, `B-107`, `B-CMD-039`, `B-DB-031`
**Canonical source:** AgentDb Canonical Specification 1.1, §§7.5–7.7, 10.3–10.5, 21.2, 21.4, 21.6, 23.5, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement only the database schema boundary for deterministic route selection and atomic query-acceptance commitments.

## Preserved Q semantics

1. Extend the existing `A-079`/`A-DB-037` idempotency aggregate; do not create a second key or lifecycle.
2. Keep the raw request commitment limited to caller-controlled semantic input and keep server-derived route/current policy state only in the immutable accepted result.
3. Pin the exact definition/version/installation/principal/deployment/pool tuple and every route, entitlement, quota, pricing, exchange-rate, and policy version.
4. Constrain the accepted result to usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, outbox, and no execution.
5. Preserve tenant references, forced RLS, ownership/grants, idempotency-before-reresolution, revoked-disclosure behavior, and all Q-owned migration/test artifact paths.

## Event/stream patch

- Bind the accepted result to generic events and exact `run_event_stream` plus `tenant_audit_stream` positions produced by `A-CMD-024`.
- Depend directly on `event_stream_heads` and exact `agentdb-event-v1` encoding/fixture tickets; define none of those identities locally.
- Require immutable position references from one complete append transaction; no partial event/position graph may satisfy acceptance.

## Owned artifacts

- `packages/db-core/migrations/phase-b/028_query_admission_constraints.sql`
- `tests/stage2/query-admission.schema.test.ts`

## Required tests

- Preserve all Q schema cases: exact accepted graph, cross-tenant/mismatch rejection, immutable pins, one result per key, no execution, RLS/grants, repeated migration, and checksum drift.
- Add assertions for required run/tenant-audit positions, shared head identities, canonical encoding version, identical replay, and rollback on missing/conflicting event commitment.

## Acceptance criteria

- No Q-owned admission, route, run, grant, reservation, dispatch, outbox, or no-execution semantic changed.
- This leaf consumes, but does not define, generic event/stream/append/encoding identities.
- Focused schema tests and the owning package lint/type-check pass.

## Handoff

Record migration checksum, preserved accepted-resource constraints, event-position foreign keys, role/grant results, replay/rollback cases, and exact post-Q dependency IDs.
