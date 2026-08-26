---
id: B-105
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
  - B-API-008
  - B-CMD-042
  - B-DB-031
  - B-DB-032
unlocks:
  - B-083
  - B-087
  - B-092
  - B-110
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-105: Test run-grant isolation and nonleaking disclosure

**Phase:** B — Stage 2 executable publication/query vertical
**Track:** Stage 2 HTTP/read boundary
**Kind:** `implementation-test`
**Optional:** `no`
**Status:** `blocked` until dependencies are complete
**Dependencies:** `A-002`, `A-070`, `A-071`, `A-107`, `A-API-005`, `A-CMD-024`, `A-DB-029`, `A-DB-046`, `B-056`, `B-API-008`, `B-CMD-042`, `B-DB-031`, `B-DB-032`
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** `B-092`, `B-110`, `B-QA-022`, `B-QA-023`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.3–10.5, 21.4, 21.6, 24.2–24.3, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Prove that Stage 2 run resources disclose data only through current grants and that canonical event pagination leaks no internal execution or routing state.

## Preserved Q test matrix

- Submitter and explicitly granted users may read only allowed run/result/event/artifact resources.
- Exact permission keys remain non-substitutable (`run.read`, `run.events`, `run.result`, `run.artifacts`, and `run.cancel`), and every unauthorized-grantor path remains denied.
- Revocation removes subsequent visibility without revealing prior existence; cross-tenant, guessed-ID, reservation-owner, worker, and installation-member access remains denied.
- Grant create/revoke behavior, object-backed run authorization, artifact metadata/download checks, opaque errors, and public-field allowlists remain unchanged.
- Reservation inputs and internal route, principal, deployment, pool, work, execution, dispatch, and policy fields remain unavailable.

## Event/stream patch

- Assert authorized event pages follow only `run_event_stream.sequence` across multiple executions and restarts.
- Assert immutable generic event/type-version projections and no leakage of stream hashes, heads, audit/execution positions, platform links, or commitment bytes.
- Assert revoked and unauthorized callers cannot infer event count, position gaps, type, payload, or artifact linkage.

## Owned artifact

- `tests/stage2/run-grant-isolation.security.test.ts`

## Acceptance criteria

- Every Q-owned grant/disclosure assertion remains executable and unchanged in meaning.
- Event cases consume `A-070`, `A-071`/`A-107`, `A-DB-046`, `A-CMD-024`, `A-DB-029`, and `B-DB-032`.
- Focused security/HTTP tests and the owning package lint/type-check pass.

## Handoff

Record actor/grant matrix, response equivalence after denial/revocation, event page fixtures, hidden-field probes, and exact event dependencies.
