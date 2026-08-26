---
id: B-110
phase: B
stage: 2
executionPhase: B
kind: implementation-test
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-002
  - A-070
  - A-071
  - A-107
  - A-API-005
  - A-CMD-024
  - A-DB-029
  - A-DB-046
  - B-056
  - B-077
  - B-092
  - B-098
  - B-105
  - B-107
  - B-API-008
  - B-CMD-042
  - B-DB-031
  - B-DB-032
unlocks:
  - B-083
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-110: Test Stage 2 HTTP contracts, grants, and reservation-input denial

**Phase:** B — Stage 2 executable publication/query vertical
**Track:** Stage 2 HTTP/read boundary
**Kind:** `implementation-test`
**Optional:** `no`
**Status:** `blocked` until dependencies are complete
**Dependencies:** `A-002`, `A-070`, `A-071`, `A-107`, `A-API-005`, `A-CMD-024`, `A-DB-029`, `A-DB-046`, `B-056`, `B-077`, `B-092`, `B-098`, `B-105`, `B-107`, `B-API-008`, `B-CMD-042`, `B-DB-031`, `B-DB-032`
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** `B-111`, `B-QA-023`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.3–10.5, 21.4, 21.6, 24.2–24.3, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Provide the final Stage 2 HTTP contract proof while preserving Q-owned grant and reservation-input boundaries.

## Preserved Q test matrix

- Validate query submission and run/grant/result/event/artifact contracts, statuses, schemas, pagination, continuation tampering, content negotiation, and artifact download behavior.
- Validate current-grant authorization, revocation, tenant isolation, guessed-ID non-disclosure, uniform errors, and public-field allowlists.
- Reject every client-supplied price, cost, exchange-rate, quota, usage-reservation, occupancy-reservation, route, principal, deployment, pool, worker, work, dispatch, or execution input.
- Preserve no-execution-before-claim, immutable accepted pins, and all Q-owned fixture/artifact paths.

## Event/stream patch

- Validate run-event pages against the immutable generic envelope/type version and only `run_event_stream.sequence`.
- Exercise pages spanning executions and restart; reject timestamp, queue, arrival, or execution-local cursor behavior.
- Assert no internal encoding/hash bytes, shared heads, platform links, tenant-audit positions, execution positions, or allocator metadata escapes.

## Owned artifact

- `tests/stage2/http-contract.e2e.test.ts`

## Acceptance criteria

- Q-owned Stage 2 contracts and security cases remain unchanged in meaning.
- Event assertions reference the S-owned schema/append/encoding/head/run-stream tickets.
- End-to-end HTTP/security tests and repository lint/type-check pass.

## Handoff

Record contract snapshots, denial matrix, grant/revocation results, run-event page fixtures, restart results, and exact event-model dependencies.
