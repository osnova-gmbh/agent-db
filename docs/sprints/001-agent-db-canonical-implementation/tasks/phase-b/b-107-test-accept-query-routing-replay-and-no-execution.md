---
id: B-107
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
  - A-070
  - A-071
  - A-107
  - A-108
  - A-CMD-024
  - A-DB-029
  - A-DB-046
  - B-032
  - B-038
  - B-084
  - B-085
  - B-086
  - B-087
  - B-088
  - B-089
  - B-090
  - B-091
  - B-098
  - B-CMD-039
  - B-DB-028
  - B-DB-032
unlocks:
  - B-083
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

# B-107: Test `accept_query` routing, replay, and no-execution invariants

**Phase:** B — Stage 2 executable publication/query vertical
**Track:** Deterministic routing and atomic query acceptance
**Kind:** `implementation-test`
**Optional:** `no`
**Status:** `blocked` until dependencies are complete
**Dependencies:** `A-070`, `A-071`, `A-107`, `A-108`, `A-CMD-024`, `A-DB-029`, `A-DB-046`, `B-032`, `B-038`, `B-084`, `B-085`, `B-086`, `B-087`, `B-088`, `B-089`, `B-090`, `B-091`, `B-098`, `B-CMD-039`, `B-DB-028`, `B-DB-032`
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** `B-092`, `B-099`, `B-110`, `B-QA-021`, `B-QA-023`
**Canonical source:** AgentDb Canonical Specification 1.1, §§7.5–7.7, 10.3–10.5, 21.2, 21.4, 21.6, 23.5, 24.3, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Provide the focused executable proof that deterministic route resolution and atomic query acceptance preserve every Q invariant while consuming the S-owned event model.

## Preserved Q test matrix

- Success creates the exact pinned route, independent reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, accepted result, and outbox, with zero executions.
- No route, ineligible/ambiguous route, revoked principal/installation/deployment/pool, entitlement/quota/pricing/exchange-rate failure, reservation failure, and cross-tenant inputs produce no partial row.
- Identical replay returns the original authorized result before current-state rerouting; changed raw request conflicts; concurrent identical requests converge.
- Failure injection at every write boundary rolls back; restart preserves replay and no-execution invariants.
- Internal/public observability and Q-owned artifact paths remain unchanged.

## Event/stream patch

- Assert generic immutable event IDs, exact `agentdb-event-v1` bytes/hash fixtures, and required run plus tenant-audit positions.
- Assert shared-head complete sorted locks and one transaction spanning every Q row, event, position, head, and outbox record.
- Assert replay reuses event/position identities and no local event schema, encoding, allocator, or append routine exists.

## Owned artifact

- `tests/stage2/query-acceptance.integration.test.ts`

## Acceptance criteria

- Every preserved Q case remains executable and unchanged in meaning.
- Event assertions reference `A-070`, `A-071`/`A-107`, `A-DB-046`, `A-CMD-024`, `A-DB-029`, and `B-DB-032`.
- Focused tests and the owning package lint/type-check pass.

## Handoff

Record fixture identities, preserved Q case matrix, exact encoding outputs, position/lock traces, rollback/replay evidence, and downstream gate consumers.
