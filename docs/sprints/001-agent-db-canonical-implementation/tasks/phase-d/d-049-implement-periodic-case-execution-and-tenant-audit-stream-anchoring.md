---
id: D-049
phase: D
stage: 5
executionPhase: D
kind: implementation
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-071
  - A-075
  - A-107
  - A-CMD-024
  - A-DB-029
  - A-DB-046
  - A-DB-047
  - B-005
  - B-036
  - B-077
  - B-DB-007
  - B-DB-008
  - B-DB-032
  - D-048
unlocks:
  - D-050
  - D-064
  - G-046
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-049: Implement periodic canonical-stream anchoring

**Phase:** D — Safe effects, context, and evidence
**Track:** Integrity anchors and verification
**Kind:** `implementation`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-071`, `A-075`, `A-107`, `A-CMD-024`, `A-DB-029`, `A-DB-046`, `A-DB-047`, `B-005`, `B-036`, `B-077`, `B-DB-007`, `B-DB-008`, `B-DB-032`, `D-048`
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** `D-050`, `G-046`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.4, 20.5, 33.4, and 34
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement cadence- and request-driven anchoring for the canonical platform, tenant, case, run, and execution stream family.

## Required implementation

1. Select exact closed sequence ranges from committed stream positions and shared heads; never anchor an uncommitted/reserved next position.
2. Compute range roots with the same stored encoding/hash versions and bytes proven by `A-107`; reject mixed or unsupported versions.
3. Use `D-048` to sign and retain each manifest externally, then persist immutable anchor and verification observations.
4. Make work idempotent by typed stream identity and range; retries return the same external object/anchor or conflict on changed commitment.
5. Fence periodic workers and sort selected stream identities consistently; partial external/database failure must reconcile without claiming trust.
6. Every production profile must require current platform-audit, tenant-audit, case, run, and execution anchors at its configured cadence; profile tuning may change cadence, never remove one of the five required stream kinds.
7. Local/test profiles may disable external anchoring only while health and verification explicitly report reduced assurance.
8. Emit anchoring outcomes through the canonical audit-event append; do not create an integrity-only event envelope.

## Required tests

- Anchor all five stream kinds, sparse ranges, concurrent append, cadence boundaries, retries, restart, and external-success/database-failure reconciliation.
- Reject head snapshots that advance during selection from altering the closed range, mixed versions, unsupported profiles, and production full-assurance without required current anchors.
- Verify no append lock is held while calling the external signer/object store.

## Acceptance criteria

- Anchoring is exact, repeatable, externally trusted, and independent of mutable database claims.
- Production cannot report full assurance when any profile-required stream/range is stale, missing, or unverifiable.
- Focused worker/integration tests and the owning package lint/type-check pass.

## Handoff

Record cadence/profile matrix, selected ranges/roots, external object and key versions, fencing/idempotency traces, reconciliation cases, and verification-command inputs.
