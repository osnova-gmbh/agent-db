---
id: A-108
phase: A
stage: 1
executionPhase: A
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
  - A-107
  - A-CMD-024
  - A-DB-029
  - A-DB-046
  - A-DB-047
  - B-DB-007
  - B-DB-008
  - B-DB-032
unlocks:
  - A-106
  - B-077
  - B-089
  - B-107
  - D-050
  - D-052
  - D-053
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-108: Test canonical multi-stream event append

**Phase:** A — Executable foundation
**Track:** Canonical event append
**Kind:** `implementation-test`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-107`, `A-CMD-024`, `A-DB-029`, `A-DB-046`, `A-DB-047`, `B-DB-007`, `B-DB-008`, `B-DB-032`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `B-077`, `B-089`, `B-107`, `D-050`, `D-052`, `D-053`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.3–10.5, 21.2–21.3, and 33.4
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Prove the unified append implementation is complete, deterministic, race-safe, and atomic across every canonical stream kind.

## Required test matrix

1. Append a platform event to `platform_audit_stream` with typed links and no tenant/object attribution.
2. Append tenant events to tenant audit alone and to tenant audit plus multiple cases, one run, and one execution in a single transaction.
3. Verify complete stream-set derivation and lexicographic lock order `(scope_kind, tenant_id NULLS FIRST, stream_kind, stream_id)` from captured lock traces.
4. Race first platform-head creation, same-stream writers, overlapping multi-stream writers, and serialization retries; require one head identity, unique positions, no deadlock, and deterministic retry.
5. Delay/fail upload before locks; race fenced cleanup with lease consumption; require no visible canonical rows on failure and no deletion of committed content.
6. Replay the same source/idempotency commitment and return the same event/positions; change any committed input and require `idempotency_conflict`.
7. Inject failure after every staged insert/update and prove event, typed links, assertions, positions, heads, evidence, outbox/timer, artifact identity, and lease state all roll back.
8. Recompute every hash with the exact `agentdb-event-v1` corpus and prove stream positions are excluded from `record_hash`.

## Mutation sensitivity

The suite must fail when assertion sorting, a required stream, a head lock, null-safe platform uniqueness, domain separation, lease fencing, conflict comparison, rollback, or serialization retry is removed or reordered.

## Acceptance criteria

- One append either commits the complete event and complete sorted stream set or commits nothing.
- Concurrent first platform append cannot create distinct heads or duplicate sequences.
- Gaps are reported as permitted committed-history behavior, but positions are never reused or renumbered.
- Focused concurrency/mutation tests and the owning package lint/type-check pass.

## Handoff

Record test/fixture paths, lock and transaction traces, injected boundaries, race counts, replay identities, hash outputs, and any producer still awaiting dependency patching.
