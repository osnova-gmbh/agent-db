---
id: B-077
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
  - A-DB-047
  - B-027
  - B-028
  - B-029
  - B-030
  - B-031
  - B-032
  - B-033
  - B-034
  - B-035
  - B-036
  - B-037
  - B-038
  - B-039
  - B-084
  - B-085
  - B-086
  - B-087
  - B-088
  - B-089
  - B-090
  - B-091
  - B-092
  - B-DB-008
  - B-DB-032
unlocks:
  - B-083
  - B-089
  - B-092
  - B-110
  - B-CMD-039
  - B-DB-031
  - D-049
  - D-051
  - D-053
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-077: Implement the first Stage 2 vertical path

**Phase:** B — Stage 2 executable publication/query vertical
**Track:** Full Stage 2 integration
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked` until every required leaf is complete
**Dependencies:** `A-070`, `A-071`, `A-107`, `A-108`, `A-CMD-024`, `A-DB-029`, `A-DB-046`, `A-DB-047`, `B-027`, `B-028`, `B-029`, `B-030`, `B-031`, `B-032`, `B-033`, `B-034`, `B-035`, `B-036`, `B-037`, `B-038`, `B-039`, `B-DB-008`, `B-DB-032`, `B-084`, `B-085`, `B-086`, `B-087`, `B-088`, `B-089`, `B-090`, `B-091`, `B-092`
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** `B-040`, `B-050`, `B-051`, `B-083`, `B-085`, `B-086`, `B-087`, `B-088`, `B-089`, `B-090`, `B-091`, `B-092`, `B-098`, `B-099`, `B-104`, `B-110`, `B-CMD-039`, `B-DB-031`, `B-PRO-013`, `B-PRO-014`, `B-PRO-016`, `B-PRO-018`, `B-PRO-019`, `B-QA-015`, `B-QA-016`, `B-QA-019`, `B-QA-023`, `C-068`, `D-049`, `D-051`, `D-053`, `E-050`, `E-051`, `F-027`, `F-028`, `G-060`
**Canonical source:** AgentDb Canonical Specification 1.1, §§7.5–7.7, 10.3–10.6, 12.1, 21.2, 21.4, 21.6, 23.5, 24.3, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Integrate the canonical publication → query → run → grant → reservations → run-only work → dispatch → pool claim → current fenced attempt → execution → result artifact → restart Stage 2 path while consuming the canonical S-owned event and stream model. Case and task coordination are Stage 4 concerns and are not prerequisites for this gate.

## Preserved Q vertical

- Preserve publisher/definition/version publication, tenant/organization/customer/installation/principal/deployment/pool setup, deterministic route, independent usage/occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, outbox, and no execution before claim.
- Preserve claim-time execution creation, lease/fencing, worker isolation, progress/result/artifact handling, result settlement, grant authorization, and restart/retry semantics.
- Preserve all existing B child ownership, artifact paths, public contracts, transaction boundaries, and direct-write denial.

## Event/stream patch

1. Every accepted/domain/runtime fact uses the scoped immutable generic event envelope, immutable type version, and exact `agentdb-event-v1` encoding.
2. Every producer calls `A-CMD-024` with its complete semantic stream set before locking: platform/tenant audit plus case/run/execution as applicable.
3. Runtime observations normally enter run and execution streams atomically; the run sequence is the caller-facing cursor across retries, restarts, and multiple executions.
4. All participating shared heads are locked in globally sorted identity order; event, positions, heads, business state, reservation effects, artifacts, and outbox/timer rows commit or roll back together.
5. Replay returns existing fact/position identities; no child defines an event schema, hash formula, stream allocator, or local append primitive.

## Owned artifact

- `tests/stage2/first-vertical-path.e2e.test.ts`

## Required tests

- Preserve every Q vertical success, rejection, route, reservation, grant, no-execution, claim/fence, artifact, settlement, retry/restart, RLS, and disclosure case.
- Add platform/tenant/case/run/execution membership coverage, exact encoding fixtures, sorted-lock concurrency, all-or-nothing rollback, correction, and trusted-anchor handoff inputs.

## Acceptance criteria

- The full Q vertical remains unchanged outside event dependencies.
- Every event-producing/read path resolves to one S-owned envelope, encoder, allocator, append, and canonical stream family.
- End-to-end tests and repository lint/type-check pass.

## Handoff

Record the preserved vertical graph, event/position matrix, exact fixture outputs, lock/retry/rollback traces, grant/RLS checks, and integrity-consumer IDs.
