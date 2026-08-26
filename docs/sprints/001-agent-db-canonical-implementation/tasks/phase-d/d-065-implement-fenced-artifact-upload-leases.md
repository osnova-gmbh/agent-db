---
id: D-065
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
  - D-002
  - D-003
  - D-005
unlocks:
  - D-064
  - D-066
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-065: Implement fenced artifact upload leases

**Phase:** D — Safe effects, context, and evidence
**Track:** Artifact storage coordination
**Kind:** `implementation`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `D-002`, `D-003`, `D-005`
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** `D-066`, `D-064`
**Canonical source:** AgentDb Canonical Specification 1.1, §§13.7, 21, 23.7, and 34 Stage 5

## Objective

Implement `artifact_upload_leases` as mutable, fenced coordination for bounded object-store uploads.
Lease state is staging, consumption, and orphan-cleanup coordination only; canonical artifact truth
remains the immutable finalized `artifacts` row and its verified object version, size, hash, signature,
and URI.

## Required behavior

1. Allocate a lease only after tenant, purpose, capability, object target, expected bounds, and
   caller authorization are validated. Return an opaque lease token and monotonically increasing
   fencing generation.
2. Extend only the current, unexpired generation, with a bounded expiry. A stale token or generation
   cannot extend, finalize, abort, consume, or otherwise mutate the upload.
3. Finalize only after independently verifying the staged object version, exact size, content hash,
   signature/encryption metadata, and tenant/purpose binding. Atomically create the immutable
   canonical artifact version and mark the current lease finalized.
4. Abort only the current generation and leave no canonical artifact row. Retried abort is
   idempotent.
5. Consume a finalized lease at most once through an authorized reference/link command; consumption
   never changes the canonical artifact bytes or metadata.
6. Clean expired or abandoned staging objects with a fenced claim. Cleanup must lose safely to
   extension, finalization, abortion, or consumption and must never delete a finalized canonical
   object.
7. Record immutable audit events for allocation, extension, finalization, abortion, consumption, and
   orphan cleanup without treating the mutable lease table as history or artifact truth.

## Acceptance criteria

- Every lease mutation compares tenant, lease ID, opaque-token hash, fencing generation, status, and
  expiry in one transaction.
- Finalization is idempotent for the same verified object and rejects conflicting object identity or
  hashes.
- Runtime readers derive artifact truth exclusively from canonical artifact records, never leases.
- Focused migration, command, authorization, retry, and cleanup tests pass.

## Handoff

Record the migration and command identifiers, fencing traces, object verification fixtures, cleanup
race results, and proof that no lease field is exposed as canonical artifact truth.
