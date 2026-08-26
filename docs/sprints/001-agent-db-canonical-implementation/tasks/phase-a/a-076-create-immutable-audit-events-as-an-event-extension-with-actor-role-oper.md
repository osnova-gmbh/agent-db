---
id: A-076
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
  - A-075
  - A-CMD-022
  - A-DB-030
unlocks:
  - A-106
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-076: Integrate immutable `audit_events` as event extensions

**Phase:** A — Executable foundation
**Track:** Immutable event foundation
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked` until every required leaf is complete
**Dependencies:** `A-070`, `A-075`, `A-CMD-022`, `A-DB-030`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-093`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.1, 10.3–10.5, and 20.5
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Integrate `audit_events` as immutable extensions of the generic event envelope, never as a second fact or stream allocator.

## Required integration

1. Require the extension primary key to reference `events.id` and carry effective/authenticated principal, service/database role, operation, target resources, outcome, request/correlation/client metadata, policy evaluation, allowed before/after commitments, and extension hash.
2. Emit through typed `emit_event` and the unified append; choose platform or tenant audit scope from trusted authority.
3. Include the immutable typed-extension commitment in `agentdb-event-v1`.
4. Redact prohibited values and externalize sensitive payload before hashing; never replace hashed fields in place.
5. Reject direct runtime DML, duplicate fact authoring, fabricated tenant scope, untyped platform resources, and an audit-local sequence/head.

## Required leaf

- `A-DB-030` — audit extension schema (owned outside 001S and not edited here).

## Acceptance criteria

- Every security/administration action is attributable, immutable, scope-correct, and participates in the applicable shared audit stream.
- The extension cannot diverge from or duplicate the generic event.
- Aggregate audit/redaction tests and the owning package lint/type-check pass.

## Handoff

Record extension/event IDs, scope and typed-link fixtures, redaction cases, immutable-guard results, stream positions, and external anchor consumers.
