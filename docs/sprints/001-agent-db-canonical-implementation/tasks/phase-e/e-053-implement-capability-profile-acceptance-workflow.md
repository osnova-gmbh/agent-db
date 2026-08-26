# E-053: Implement signed capability-profile acceptance

**Phase:** E — storage grouping only  
**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `baseline`  
**Optional:** `no`  
**Owning Stage gate:** `F-034`  
**Kind:** `implementation`  
**Status:** `ready` when E-052 is complete  
**Dependencies:** [`E-052`](e-052-define-the-signed-capability-profile-manifest.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Canonical source:** AgentDb Canonical Specification 1.1 §§18.8, 20.10–20.11, 30, 33.7, 34 Stage 6

## Objective

Authenticate, verify, and durably record a signed capability-profile acceptance before the migrator activates any selected optional physical contract.

## Required workflow

1. Load the immutable E-052 manifest and verify its signature, signer authority, canonical version, named selected capabilities, manifest checksum, and every artifact checksum.
2. Reject unknown, expired, downgraded, altered, partially verified, or tenant-mismatched profiles without DDL or catalog change.
3. Durably record the accepted tenant/profile/version/checksum and audit evidence before dispatching the migrator under separate migration authority.
4. Install only families declared by that accepted profile; preserve physical absence and exact `capability_not_installed` behavior for every unselected family.
5. Mark installed/active only after migrations, catalog, schema snapshot, OpenAPI, SDK artifacts, and tests agree; rollback or partial DDL never reports acceptance or installation.

## Acceptance criteria

- [ ] Acceptance is authenticated, idempotent, monotonic, tenant-bound, signature-verified, version-verified, selection-verified, and checksum-verified.
- [ ] No optional migration starts before the durable acceptance record commits.
- [ ] Tamper, replay, version drift, checksum drift, and partial-migration fixtures fail closed.
- [ ] A selected-profile test installs only its declared family and proves all generated artifacts agree.
