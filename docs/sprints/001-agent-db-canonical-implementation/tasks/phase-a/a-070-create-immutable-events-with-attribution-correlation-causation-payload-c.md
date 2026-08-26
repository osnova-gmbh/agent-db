---
id: A-070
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
  - A-069
  - A-DB-025
  - A-DB-048
  - A-DB-049
  - A-DB-050
  - A-DB-051
  - A-DB-052
unlocks:
  - A-071
  - A-072
  - A-074
  - A-076
  - A-086
  - A-106
  - A-API-001
  - A-API-002
  - A-API-003
  - A-API-004
  - A-API-005
  - A-CMD-022
  - A-CMD-024
  - A-DB-030
  - B-036
  - B-077
  - B-089
  - B-092
  - B-105
  - B-107
  - B-110
  - B-API-008
  - B-CMD-039
  - B-CMD-042
  - B-DB-028
  - B-DB-031
  - D-051
  - D-052
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-070: Integrate the scoped immutable generic event envelope

**Phase:** A — Executable foundation
**Track:** Immutable event foundation
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked` until every required leaf is complete
**Dependencies:** `A-069`, `A-DB-025`, `A-DB-048`, `A-DB-049`, `A-DB-050`, `A-DB-051`, `A-DB-052`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-071`, `A-072`, `A-074`, `A-076`, `A-API-005`, `A-CMD-022`, `A-CMD-024`, `A-API-001`, `A-API-002`, `A-API-003`, `A-API-004`, `A-API-006`, `A-DB-030`, `A-086`, `B-036`, `B-077`, `B-089`, `B-092`, `B-105`, `B-107`, `B-110`, `B-API-008`, `B-CMD-039`, `B-CMD-042`, `B-DB-028`, `B-DB-031`, `D-051`, `D-052`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.1–10.5, 20.5, 21.3, and 34 Stage 1
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Integrate one scoped immutable event model, including typed platform-resource attribution, without creating stream-specific event tables.

## Required integration

1. Compose stable/immutable type identities with the `events` envelope and all five typed links: `event_publishers`, `event_agent_definitions`, `event_agent_versions`, `event_deployment_pools`, and `event_pool_workers`.
2. Prove platform events have `tenant_id = NULL`, use typed links, enter platform audit, and cannot link tenant objects.
3. Prove tenant events require a tenant and may atomically enter tenant audit plus zero or more case/run/execution streams.
4. Preserve authenticated/effective attribution, correlation/causation, payload commitment, classification/retention pins, and immutable typed-extension commitment.
5. Reject duplicate event authorship, mutable originals, polymorphic platform IDs, fabricated tenant scope, and event-table-per-stream designs.

## Required leaves

- `A-069` and `A-DB-025` for type/version and envelope identity.
- `A-DB-048`–`A-DB-052` for typed platform links.

## Acceptance criteria

- Every event pins one published immutable type version and exactly one valid scope.
- Platform and tenant attribution paths cannot be confused or substituted.
- Aggregate schema/integration tests and the owning package lint/type-check pass.

## Handoff

Record leaf evidence, platform/tenant fixtures, typed-link constraints, immutable guard results, and consumers of the generic event contract.
