# B-005: Integrate case streams with unified event append

**Phase:** B — Cases and shared work
**Track:** Cases and canonical events
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked` until every required leaf is complete
**Dependencies:** `A-CMD-024`, `B-002`, `B-DB-007`
**Unlocks:** `B-006`, `B-014`, `B-017`, `B-070`, `B-CMD-001`, `B-CMD-007`, `B-QA-005`, `B-QA-006`, `C-035`, `D-049`, `D-053`, `D-058`, `E-033`, `B-077`, `B-DB-031`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.3–10.5, 21.2–21.3, and 34 Stage 4
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Integrate `case_event_stream` as a constrained projection of shared `event_stream_heads` and the complete multi-stream append.

## Required integration

1. Require case commands to request semantic case participation through `A-CMD-024`; no command inserts a position or updates a head directly.
2. Derive every affected case plus tenant audit, run, or execution membership before locking and sort the complete head set globally.
3. Preserve case state/projection update, generic event, all stream positions/heads, policy evidence, and outbox/timer rows in one transaction.
4. Support legitimate multi-case facts and correction events without duplicate placement in any case.
5. Reject per-case sequence/hash columns, timestamp order, event-table-per-case, partial commit, and retry that authors a second fact.

## Required leaf

- `B-DB-007` — immutable case positions using the shared allocator.

## Required tests

- Race case transitions and overlapping multi-case appends; prove unique authoritative positions, no deadlock, and complete rollback/retry.
- Replay identical acceptance to existing positions and reject a changed commitment.
- Verify projection/state version and every event position remain atomic.

## Acceptance criteria

- Case ordering survives concurrency and restart without a per-case allocator.
- One accepted fact may enter multiple cases, but never twice in one case.
- Aggregate integration tests and the owning package lint/type-check pass.

## Handoff

Record leaf/append evidence, complete stream-set and lock traces, case state/position transaction assertions, replay results, and downstream case consumers.
