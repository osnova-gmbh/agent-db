---
id: B-089
phase: B
stage: 2
executionPhase: B
kind: integration
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - A-070
  - A-071
  - A-107
  - A-108
  - A-CMD-024
  - A-DB-029
  - A-DB-046
  - B-077
  - B-084
  - B-085
  - B-086
  - B-087
  - B-088
  - B-CMD-039
  - B-DB-028
  - B-DB-032
unlocks:
  - B-038
  - B-039
  - B-041
  - B-042
  - B-043
  - B-044
  - B-045
  - B-048
  - B-077
  - B-083
  - B-090
  - B-092
  - B-099
  - B-101
  - B-107
  - B-108
  - B-API-008
  - B-API-011
  - B-API-013
  - B-CMD-040
  - B-DB-031
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-089: Integrate deterministic routing and atomic `accept_query`

**Phase:** B — Stage 2 executable publication/query vertical
**Track:** Deterministic routing and atomic query acceptance
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked` until every required leaf is complete
**Dependencies:** `A-070`, `A-071`, `A-107`, `A-108`, `A-CMD-024`, `A-DB-029`, `A-DB-046`, `B-077`, `B-084`, `B-085`, `B-086`, `B-087`, `B-088`, `B-CMD-039`, `B-DB-028`, `B-DB-032`
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** `B-090`, `B-092`, `B-098`, `B-107`, `B-API-008`, `B-DB-029`, `B-DB-031`
**Canonical source:** AgentDb Canonical Specification 1.1, §§7.5–7.7, 10.3–10.5, 21.2, 21.4, 21.6, 23.5, 24.3, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Integrate deterministic installed-publication routing and the atomic `accept_query` transaction without moving any Q-owned semantic boundary.

## Preserved Q semantics

- Route only from `(publisher_key, stable_key)` through current eligible installation, installation-principal, deployment, and deployment-pool state.
- Pin the exact routed tuple and all mutable policy/entitlement/quota/pricing/exchange-rate versions in the immutable result.
- Use the existing idempotency aggregate; repeat reads the stored authorized result before current-state rerouting, while changed request commitment conflicts.
- First acceptance atomically creates independent reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, accepted result, and outbox, but no execution.
- Dispatch is advisory; claim creates the first execution. Preserve ambiguity, revocation, cross-tenant denial, rollback, and retry semantics.

## Event/stream patch

1. Require acceptance events to use the immutable generic envelope and exact `agentdb-event-v1` fixtures.
2. Require `A-CMD-024` to append run and applicable tenant-audit positions through shared `event_stream_heads`.
3. Assert complete atomicity between the Q-owned accepted graph and event/position graph.
4. Replay returns the same event and positions; locally defined event rows, hashes, allocators, or append helpers are forbidden.

## Owned artifact

- `tests/stage2/query-acceptance.integration.test.ts`

## Required tests

- Preserve deterministic route success/failure, exact pinning, idempotent replay/mismatch, reservation failure, no-execution-before-claim, grant isolation, concurrent requests, injected rollback, and restart tests.
- Add canonical encoding bytes/hash, run/audit positions, complete sorted head locking, and duplicate-append denial.

## Acceptance criteria

- Q-owned route/admission/resource semantics are unchanged.
- Every event claim points to the S-owned model and newly allocated run-stream leaf.
- Focused integration tests and the owning package lint/type-check pass.

## Handoff

Record route fixture, pinned tuple, event/position IDs, canonical fixture version, lock trace, replay/rollback results, and exact Q assertions retained.
