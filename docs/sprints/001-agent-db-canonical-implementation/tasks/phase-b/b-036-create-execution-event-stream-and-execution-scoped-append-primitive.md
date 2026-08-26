---
id: B-036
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
  - A-CMD-024
  - A-DB-029
  - A-DB-046
  - B-031
  - B-087
  - B-DB-008
  - B-DB-032
unlocks:
  - B-037
  - B-077
  - B-083
  - B-091
  - B-API-003
  - B-CMD-029
  - B-CMD-030
  - B-CMD-031
  - B-CMD-032
  - B-CMD-033
  - B-CMD-041
  - B-DB-031
  - D-049
  - D-053
  - D-054
  - D-058
  - D-QA-003
  - D-QA-005
  - D-QA-006
  - D-QA-008
  - D-QA-009
  - E-033
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-036: Integrate execution and run stream consumption

**Phase:** B — Stage 2 executable publication/query vertical
**Track:** Work, execution, and queue slice
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked` until every required leaf is complete
**Dependencies:** `A-070`, `A-071`, `A-107`, `A-CMD-024`, `A-DB-029`, `A-DB-046`, `B-031`, `B-087`, `B-DB-008`, `B-DB-032`
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** `B-037`, `B-077`, `B-091`, `B-CMD-041`, `B-DB-031`, `D-049`, `D-053`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.3–10.6, 12.1, 21.2, 24.3, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Integrate Stage 2 execution producers with S-owned generic events, shared heads, and authoritative run/execution streams.

## Preserved Q semantics

- Stable external identity remains `(publisher_key, stable_key)` and the pinned publication route remains `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`.
- `accept_query` still creates accepted commitments, pinned versions, independent usage/occupancy reservations, object-backed run, initial grant, run-only work, preidentified dispatch, events/positions, and outbox—never an execution.
- `run_access_grants` remains the exclusive run ACL; reservations remain independent; every production execution still requires a current fenced attempt; pool workers never supply tenant/installation/deployment/principal context.
- Execution/model-call, claim/fencing, result/artifact, and restart semantics owned by Q remain unchanged.

## Event/stream patch

1. Producers request complete run and execution participation through `A-CMD-024`; they do not define an event envelope, encoding, hash formula, position, or allocator.
2. Runtime observations enter `run_event_stream` and `execution_event_stream` atomically, plus tenant audit when required.
3. Run cursor order is authoritative across executions/restarts; execution sequence remains local. Timestamp or queue-order merging is forbidden.
4. Consume exact `agentdb-event-v1` fixtures and shared `event_stream_heads`; replay returns existing positions and changed commitments conflict.

## Owned artifact

- `tests/stage2/execution-run-stream.integration.test.ts`

## Required tests

- Preserve the complete route, grant, reservation, no-execution-before-claim, and fencing invariants.
- Race run/execution producers and prove unique positions, complete sorted lock sets, rollback/retry, and no duplicate event.
- Reject timestamp merge, queue order, cross-run/execution disclosure, and locally authored event/schema/encoding/head state.

## Acceptance criteria

- Q-owned non-event semantics and artifacts are unchanged.
- All event assertions consume `A-070`, `A-071`/`A-107`, `A-DB-046`, `A-CMD-024`, `B-DB-032`, and `B-DB-008`.
- Focused integration tests and the owning package lint/type-check pass.

## Handoff

Record route/fence controls, run/execution position traces, fixture version, concurrency/replay/rollback results, and exact Q semantics preserved.
