---
id: D-048
phase: D
stage: 5
executionPhase: D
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
  - A-071
  - A-075
  - A-107
  - A-DB-046
  - D-002
  - D-DB-001
unlocks:
  - D-049
  - D-050
  - D-051
  - D-064
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-048: Integrate trusted immutable integrity anchors

**Phase:** D — Safe effects, context, and evidence
**Track:** Integrity anchors and verification
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked` until every required leaf is complete
**Dependencies:** `A-071`, `A-075`, `A-107`, `A-DB-046`, `D-002`, `D-DB-001`
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** `D-049`, `D-050`, `D-051`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.4, 20.5, 33.4, and 34
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Integrate canonical range/root computation, external signing/write-once storage, and immutable anchor evidence without confusing a database hash with a trusted witness.

## Required integration

1. Compute a deterministic anchor manifest from an exact typed scope identity, one inclusive sequence or time range (sequence for canonical streams), canonical encoding/hash versions, root, prior anchor identity when applicable, and profile/cadence identity.
2. Send only the commitment to the external signer/object-store adapter; signing keys remain external.
3. Require a durable write-once locator/object version and signature before committing the immutable `integrity_anchors` row.
4. Fetch the object independently and verify its commitment/signature before reporting the newly written anchor as trusted.
5. Record every verification as a new observation and append the corresponding audit event through the canonical event pipeline.
6. Treat an unanchored chain, unavailable external object/key, stale required range, or unsupported algorithm/version as reduced or failed assurance—not as full verification.

## Required leaf

- `D-DB-001` — trusted anchor and append-only verification-observation schema.

## Required tests

- Anchor one fixture for each platform, tenant, case, run, and execution stream kind.
- Inject signer failure, object-store failure, transaction rollback, locator substitution, wrong key version, duplicate/conflicting range, and database-only witness.
- Re-fetch and independently verify each committed anchor after restart.

## Acceptance criteria

- Every stored anchor is independently verifiable against a retained external trust source.
- No database-only hash, mutable latest state, or locally held signing key can satisfy full assurance.
- Aggregate integration tests and the owning package lint/type-check pass.

## Handoff

Record leaf evidence, exact manifest bytes/hash, external locator/version and key version fixtures, rollback/restart results, and verifier consumers.
