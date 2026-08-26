---
id: D-DB-001
phase: D
stage: 5
executionPhase: D
kind: schema-leaf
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
  - A-DB-029
  - A-DB-046
  - A-DB-047
  - B-DB-007
  - B-DB-008
  - B-DB-032
  - D-002
unlocks:
  - D-048
  - D-050
  - D-064
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-DB-001: Implement trusted `integrity_anchors`

**Phase:** D — Safe effects, context, and evidence
**Track:** Canonical integrity schema
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-071`, `A-075`, `A-DB-029`, `A-DB-046`, `A-DB-047`, `B-DB-007`, `B-DB-008`, `B-DB-032`, `D-002`
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** `D-048`, `D-050`, `G-INV-001`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.4, 20.5, 33.4, and 34
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement immutable evidence that binds an exact canonical stream range to a trusted signature and write-once external object.

## Required implementation

1. Define immutable `integrity_anchors` with anchor ID, optional tenant ID, canonical stream kind (`platform`, `tenant`, `case`, `run`, `execution`), complete typed stream identity, range kind plus an inclusive sequence or time range, encoding/hash algorithm and version, root hash, signer, external key version, signature, write-once locator/version, anchor time, and creation metadata. Canonical stream anchors use sequence ranges.
2. Require exactly one valid stream identity shape per kind and tenant-preserving foreign keys where scoped.
3. Prevent overlapping/conflicting anchor identities while allowing a later contiguous anchor range. Never derive identity from a mutable display name.
4. Keep signing keys and trust policy outside the database; no key material, self-signed database hash, mutable locator, or database-only witness satisfies trust.
5. Make anchor evidence immutable with non-runtime ownership, mutation triggers, forced RLS, and least-privilege append/read grants.
6. Store each verification attempt as an append-only `integrity_anchor_verifications` observation with verifier version, external-object version/commitment, external key version, result, verified range/time, failure detail commitment, and audit event ID.
7. Expose any “latest verification” only as a deterministic projection over immutable observations; never overwrite anchor evidence or prior failures.

## Required tests

- Validate every stream kind, both legal range forms, and exact typed identity/range; reject ambiguous, mixed, missing, cross-tenant, overlapping, reversed, or unknown-version rows.
- Reject runtime update/delete, locator/signature/root mutation, key material, and a verification observation without independently fetched external evidence.
- Verify repeated attempts remain independently inspectable and latest-state projection is deterministic.
- Verify forward-only migration, constraints, indexes, RLS, ownership/grants, repeat application, and checksum drift.

## Acceptance criteria

- A database hash or row alone can never be reported as trusted.
- Every anchor and verification attempt is independently attributable to an external object and key version.
- Focused schema/security tests and the owning package lint/type-check pass.

## Handoff

Record migration checksum, table/constraint/index inventory, role/grant results, valid fixtures for all stream kinds, denied mutation probes, and external-adapter contract.
