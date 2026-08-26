---
id: A-DB-053
phase: A
stage: 1
executionPhase: A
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
  - A-006
unlocks:
  - A-013
  - A-019
  - A-020
  - A-106
parent: A-012
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-DB-053: Implement canonical schema object `component_versions`

**Phase:** A — Executable foundation  
**Track:** Canonical logical schema: §§18.8, 20.3  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-006`](a-006-build-the-postgresql-17-image-without-a-prepopulated-mutable-data-direct.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-012`](a-012-create-schema-migrations-and-component-versions-ledgers.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§§6.3, 18.8, 20.3, 28.3, 29.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`A-012`](a-012-create-schema-migrations-and-component-versions-ledgers.md)

## Objective

Implement only `core.component_versions`, the compatibility authority for product, schema, API, queue, OpenAPI, SDK, and release surfaces. It must remain independent from immutable applied-migration history in `core.schema_migrations`.

## Scope

### In scope

- Store the compatible product, schema, API, queue, OpenAPI, SDK, and release identities required by the release manifest.
- Provide deterministic compatibility evaluation for startup, readiness, upgrade, release audit, and drift verification.
- Apply least-privilege ownership and grants and reject unsupported or internally inconsistent surface combinations.

### Out of scope

- Applied migration identity, ordering, application time, checksums, replay, or tamper detection; `A-DB-001` owns those contracts.
- Treating a component-version row as evidence that a migration ran, or deriving migration history by overwriting compatibility state.
- Runtime readiness orchestration, migrator locking, extensions, or unrelated schema objects.

## Expected artifacts

- One forward-only migration creating `core.component_versions` independently from `core.schema_migrations`.
- Focused schema, constraint, privilege, compatibility-matrix, and non-substitution tests.

## Implementation steps

1. Read the cited canonical sections and enumerate every compatible release surface and failure mode.
2. Inspect `A-006` and the manifest/contract boundary established by `A-001`.
3. Create only `core.component_versions`, with explicit product, schema, API, queue, OpenAPI, SDK, and release identities.
4. Implement deterministic compatibility checks without reading or mutating applied-migration rows.
5. Add least-privilege ownership and grants and focused catalog introspection tests.
6. Prove each incompatible surface fails independently and cannot be hidden by a complete migration ledger.

## Required test cases

- [ ] A manifest with mutually compatible product, schema, API, queue, OpenAPI, SDK, and release versions passes.
- [ ] Each surface fails compatibility independently when unsupported or inconsistent.
- [ ] A complete `schema_migrations` ledger cannot satisfy a missing or incompatible component-version requirement.
- [ ] Compatibility writes cannot create, substitute for, or overwrite `schema_migrations` rows.

## Acceptance criteria

- [ ] `core.component_versions` is the sole compatibility authority for all seven named release surfaces.
- [ ] Focused tests cover every incompatible surface and prove independence from `core.schema_migrations`.
- [ ] The owning package's lint and type-check pass with no competing source of compatibility truth.

## Parallelization and file ownership

- This ticket may run in parallel with `A-DB-001` after `A-006`; the two leaves must claim different migration and test files.
- Do not combine the leaves into one migration slot, table, or acceptance contract.

## Validation and handoff

Record exact files and migration identifiers, focused tests, lint/type-check results, all seven compatibility cases, privileges, and the non-substitution result.
