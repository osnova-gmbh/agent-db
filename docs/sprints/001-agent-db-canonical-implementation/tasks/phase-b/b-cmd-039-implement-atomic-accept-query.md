---
id: B-CMD-039
phase: B
stage: 2
executionPhase: B
kind: command-leaf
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
  - A-CMD-024
  - A-DB-029
  - A-DB-046
  - B-030
  - B-077
  - B-087
  - B-DB-028
  - B-DB-032
unlocks:
  - B-083
  - B-089
  - B-092
  - B-107
  - B-API-008
  - B-API-010
  - B-DB-031
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-CMD-039: Implement atomic `accept_query`

**Phase:** B — Stage 2 executable publication/query vertical
**Track:** Deterministic routing and atomic query acceptance
**Kind:** `command-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-070`, `A-071`, `A-107`, `A-CMD-024`, `A-DB-029`, `A-DB-046`, `B-030`, `B-077`, `B-087`, `B-DB-028`, `B-DB-032`
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** `B-089`, `B-092`, `B-107`, `B-API-008`, `B-DB-031`
**Canonical source:** AgentDb Canonical Specification 1.1, §§7.5–7.7, 10.3–10.5, 21.2, 21.4, 21.6, 23.5, 24.3, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement the one atomic security-definer transaction that accepts a Stage 2 query and authors its immutable accepted commitment.

## Preserved Q transaction

1. Establish trusted tenant/caller context, derive only server-owned request context, and lock the existing idempotency row before route resolution.
2. Return an existing authorized result without rerunning routing or evaluating current installation/deployment/pool/policy state; a changed raw request commitment conflicts.
3. On first acceptance, resolve exactly one installed publication route, validate current eligible installation/principal/deployment/pool and pinned policy/entitlement/quota/pricing/exchange-rate inputs, then create independent usage and occupancy reservations.
4. Create the object-backed run, submitter `run_access_grant`, run-only work item, preidentified dispatch assignment, immutable accepted result, and outbox rows.
5. Create no execution; dispatch is advisory only. Preserve revoked-authorization non-disclosure, ambiguous/ineligible route failure, rollback, and retry behavior.

## Event/stream patch

6. Call `A-CMD-024` with the complete semantic stream set: mandatory run plus tenant audit when the accepted fact is tenant-auditable.
7. Generic event, exact `agentdb-event-v1` commitment, all run/audit positions and shared heads commit in the same transaction as every Q-owned row above.
8. The idempotency result records committed event/position identities; replay returns them unchanged and must not append again.
9. The command must not define or locally emulate an event envelope, type/version identity, encoding, stream hash, allocator, or append lock order.

## Owned artifact

- `packages/db-core/src/commands/accept_query.sql`

## Required tests

- Preserve the complete Q command suite for success, route failures, reservation failures, revocation, replay, mismatch, concurrency, failure injection, no-execution, outbox, RLS, and restart.
- Add exact encoding fixture verification, mandatory run/audit positions, globally sorted head locks, all-or-nothing rollback, and no duplicate append on replay.

## Acceptance criteria

- Query acceptance remains one atomic Q-defined graph with no execution.
- Event production consumes the S-owned generic append and shared stream model exactly once.
- Focused SQL command tests and the owning package lint/type-check pass.

## Handoff

Record routine checksum, route and lock traces, accepted graph, event/position identities, encoding fixture version, rollback/replay results, and denied direct-write probes.
