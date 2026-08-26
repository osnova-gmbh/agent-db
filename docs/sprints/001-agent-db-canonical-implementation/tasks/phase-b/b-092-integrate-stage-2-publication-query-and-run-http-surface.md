---
id: B-092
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
  - A-002
  - A-070
  - A-071
  - A-090
  - A-093
  - A-107
  - A-API-005
  - A-CMD-024
  - A-DB-029
  - A-DB-046
  - B-077
  - B-089
  - B-090
  - B-091
  - B-098
  - B-105
  - B-107
  - B-API-008
  - B-CMD-039
  - B-CMD-042
  - B-DB-031
  - B-DB-032
unlocks:
  - B-077
  - B-083
  - B-110
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-092: Integrate the Stage 2 publication, query, and run HTTP surface

**Phase:** B — Stage 2 executable publication/query vertical
**Track:** Stage 2 HTTP/read boundary
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked` until every required leaf is complete
**Dependencies:** `A-002`, `A-070`, `A-071`, `A-090`, `A-093`, `A-107`, `A-API-005`, `A-CMD-024`, `A-DB-029`, `A-DB-046`, `B-077`, `B-089`, `B-090`, `B-091`, `B-098`, `B-105`, `B-107`, `B-API-008`, `B-CMD-039`, `B-CMD-042`, `B-DB-031`, `B-DB-032`
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** `B-093`, `B-099`, `B-104`, `B-110`, `B-111`, `B-QA-022`, `B-QA-023`
**Canonical source:** AgentDb Canonical Specification 1.1, §§7.5–7.7, 10.3–10.5, 21.4, 21.6, 24.2–24.3, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Integrate Stage 2 public publication/query/run resources end to end without changing Q-owned routing, admission, grant, result, artifact, or reservation semantics.

## Preserved Q semantics

- Public query submission uses only stable publisher/agent identity and caller-controlled semantic input; the server resolves/pins current route, policy, quota, entitlement, pricing, and exchange-rate state.
- Atomic acceptance creates the exact Q graph, uses existing idempotency, and creates no execution.
- Run/result/event/artifact visibility is controlled only by current run grants with uniform non-disclosure after revocation.
- Reservation inputs and all internal installation-principal, route, deployment, pool, worker, work, dispatch, execution, and policy state remain non-public.
- Preserve Q-owned API paths, controllers, projections, commands, fixtures, and acceptance behavior.

## Event/stream patch

1. Submission events are generic immutable events appended once to mandatory run and applicable tenant-audit streams through `A-CMD-024`.
2. Public event reads are a grant-authorized projection of `run_event_stream.sequence`, including across multiple executions/restarts.
3. Exact `agentdb-event-v1` encoding and shared head/hash state remain internal; no HTTP layer reauthors them.
4. End-to-end replay returns the same accepted resource, event, and position identities.

## Owned artifact

- `tests/stage2/public-http-vertical.e2e.test.ts`

## Required tests

- Preserve all Q success/failure/replay/concurrency/no-execution/grant/revocation/artifact/reservation-input and non-leakage cases.
- Add exact acceptance event/position identity, canonical run cursor across executions/restart, no duplicate append, and hidden hash/head/link/audit/execution-position probes.

## Acceptance criteria

- Q-owned Stage 2 semantics and external contracts are unchanged.
- All event behavior consumes the S-owned event, append, encoding, shared-head, audit, and run-stream model.
- End-to-end tests and repository lint/type-check pass.

## Handoff

Record request/response fixtures, accepted Q graph, event/position IDs, run-cursor pages, grant/revocation matrix, rollback/replay traces, and exact dependency set.
