---
id: E-052
phase: E
stage: 6
executionPhase: E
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
  - D-064
unlocks:
  - E-053
  - F-034
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# E-052: Publish the signed baseline capability-profile manifest

**Phase:** E — storage grouping only  
**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `baseline`  
**Optional:** `no`  
**Owning Stage gate:** `F-034`  
**Kind:** `implementation`  
**Status:** `ready` when Stage 5 is complete  
**Dependencies:** [`D-064`](../phase-d/d-064-run-and-record-the-phase-d-gate.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Canonical source:** AgentDb Canonical Specification 1.1 §§18.8, 20.10–20.11, 30, 33.7, 34 Stage 6

## Objective

Publish the mandatory signed, versioned, checksummed baseline capability manifest used by every release. It advertises the accepted baseline semantic catalog and physical families and declares optional selections without installing them.

## Acceptance criteria

- [ ] The manifest has one canonical version, selected-capability list, artifact checksums, signer identity, signature algorithm, signature, and deterministic manifest checksum.
- [ ] Signature and checksum verification fail closed; runtime identities cannot sign, alter, or accept a manifest.
- [ ] Baseline migrations and snapshots omit ingestion/analytics, learning, optional modules, graph, vector/advanced context, text-to-SQL, dynamic interfaces, experiments, knowledge, and the six governance families: `schema_change_requests`, `schema_change_revisions`, `schema_change_operations`, `schema_validation_runs`, `schema_migration_runs`, and `scratch_environments`.
- [ ] Catalog, migration, snapshot, OpenAPI, SDK, and test generation consume the same checksum.
