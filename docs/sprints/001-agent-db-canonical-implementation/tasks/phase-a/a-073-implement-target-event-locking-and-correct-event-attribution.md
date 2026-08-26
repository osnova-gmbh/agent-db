---
id: A-073
phase: A
stage: 1
executionPhase: A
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
  - A-072
  - A-CMD-023
unlocks:
  - A-106
  - D-052
  - D-QA-001
  - D-QA-002
  - D-QA-004
  - D-QA-007
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-073: Integrate attribution-correction locking and append

**Phase:** A — Executable foundation
**Track:** Immutable event foundation
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked` until every required leaf is complete
**Dependencies:** `A-072`, `A-CMD-023`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-093`, `D-052`, `D-FR-012`, `D-QA-001`, `D-QA-002`, `D-QA-003`, `D-QA-004`, `D-QA-007`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.2–10.5 and 33.4
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Integrate serialized correction of effective attribution through append-only events/assertions and the unified stream append.

## Required integration

1. Prove target-event advisory locking and exact current-head validation prevent branched assertion chains.
2. Prove correction event, authored assertions, complete affected stream positions, and effective-head updates commit atomically.
3. Verify `record_hash` includes every authored assertion in deterministic order.
4. Verify retries return existing positions only for an identical commitment and roll back every partial write on conflict/failure.
5. Detect deleted assertions, nonterminal/missing heads, rewritten originals, and omitted affected streams through integrity verification.

## Required leaf

- `A-CMD-023` — protected correction command.

## Acceptance criteria

- Concurrent corrections produce one canonical winner without history mutation or branching.
- Effective queries and historical audit queries remain consistent and independently verifiable.
- Aggregate concurrency/integrity tests and the owning package lint/type-check pass.

## Handoff

Record command evidence, target-lock race trace, assertion/head before/after state, stream positions, integrity detections, and exact `001U` QA requirements.
