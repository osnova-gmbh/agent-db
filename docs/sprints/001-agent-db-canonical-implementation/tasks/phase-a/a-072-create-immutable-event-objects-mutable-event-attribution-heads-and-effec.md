---
id: A-072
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
  - A-070
  - A-DB-026
  - A-DB-027
unlocks:
  - A-073
  - A-106
  - A-API-005
  - A-CMD-023
  - A-CMD-024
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

# A-072: Integrate immutable event attribution and effective heads

**Phase:** A — Executable foundation
**Track:** Immutable event foundation
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked` until every required leaf is complete
**Dependencies:** `A-070`, `A-DB-026`, `A-DB-027`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-073`, `A-API-005`, `A-CMD-023`, `A-CMD-024`, `D-052`, `D-FR-011`, `D-QA-001`, `D-QA-002`, `D-QA-004`, `D-QA-007`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.2, 10.4–10.5, and 33.4
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Integrate immutable tenant attribution chains, their protected head projection, and effective-attribution queries.

## Required integration

1. Prove the complete initial `add` set is preallocated, sorted into `record_hash`, and committed with the event.
2. Prove one root and linear successor chain per tenant/event/object/role tuple.
3. Verify corrections append authored `add`/`retract` assertions and only advance the protected head.
4. Verify `effective_event_objects` exposes only current adds while history remains queryable.
5. Reject platform object attribution, cross-tenant links, direct mutation, nonterminal heads, and authorization against historical retracted links.

## Required leaves

- `A-DB-026` — immutable assertions.
- `A-DB-027` — terminal-head projection and effective view.

## Acceptance criteria

- Initial attribution, event envelope, and required streams commit atomically.
- Corrections change only effective projection and append new canonical history.
- Aggregate attribution/integrity tests and the owning package lint/type-check pass.

## Handoff

Record leaf evidence, tuple/chain fixtures, correction transitions, effective/historical query outputs, and the exact QA behaviors handed to `001U`.
