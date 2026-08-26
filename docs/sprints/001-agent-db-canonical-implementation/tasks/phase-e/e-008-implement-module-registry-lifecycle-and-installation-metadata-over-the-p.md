---
id: E-008
phase: E
stage: 6
executionPhase: E
kind: module
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-099
  - A-100
  - A-101
  - E-001
unlocks:
  - E-009
  - E-013
  - E-014
  - E-015
  - E-046
  - E-API-005
  - F-034
  - G-031
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# E-008: Implement module registry lifecycle and installation metadata over the Phase A module tables

**Phase:** E — Domain platform  
**Track:** E.1 Semantic catalog, reference data, and signed modules  
**Kind:** `module`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-099`](../phase-a/a-099-create-the-modules-registry-with-stable-identity-signing-authority-statu.md), [`A-100`](../phase-a/a-100-create-immutable-module-versions-with-manifest-signature-checksum-compat.md), [`A-101`](../phase-a/a-101-create-tenant-modules-with-exact-installed-version-status-configuration.md), [`E-001`](e-001-populate-and-govern-semantic-schema-metadata-over-the-phase-a-catalog-fo.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`E-009`](e-009-implement-module-signature-and-dependency-verification.md), [`E-013`](e-013-add-module-lint-rules-for-typed-columns-pks-natural-keys-fks-tenant-keys.md), [`E-014`](e-014-add-read-contract-lint-rules-for-authorization-scope-keyset-pagination-b.md), [`E-015`](e-015-add-historical-version-strategy-validation-for-every-context-addressable.md), [`E-046`](e-046-add-optional-knowledge-learning-module-capability-negotiation.md), [`E-API-005`](e-api-005-implement-http-resource-v1-knowledge-query.md), [`G-031`](../phase-g/g-031-define-the-factory-module-api-mapping-to-generic-agentdb-object-case-tas.md)  
**Canonical source:** `§§18.2, 20.10`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement module registry lifecycle and installation metadata over the Phase A module tables. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1928: ### 18.2 Reusable tenant modules
> L1929:
> L1930: A tenant module is a signed, immutable, versioned bundle containing:
> L1931:
> L1932: - SQL migrations and checksums;
> L1933: - object, table, column, relationship, event, signal, state-machine, and policy
> L1934: catalog entries;
> L1935: - command/query functions and OpenAPI adapters;
> L1936: - seed/reference data;
> L1937: - validation and migration tests;
> L1938: - compatibility and retention metadata;
> L1939: - optional context and UI descriptors.
> L1940:
> L1941: The maintained starter library should include:
> L1942:
> L1943: - shared identity, organization, party, contact, and address foundations;
> L1944: - optional product/catalog, order, invoicing/payment, project/deliverable, and
> L1945: shipment/fulfilment modules;
> L1946: - at least one complete case domain such as procurement or service operations.
> L1947:
> L1948: These are reusable installable modules, not one mandatory universal CRM schema.
> L1949: No tenant receives a module it did not explicitly install.
> L1950:
> L2400: ### 20.10 Catalog and schema-governance tables
> L2401:
> L2402: | Table | Purpose |
> L2403: | --- | --- |
> L2404: | `modules`, `module_versions`, `tenant_modules` | Installed signed modules |
> L2405: | `reference_sets`, `reference_values` | Versioned controlled vocabularies |
> L2406: | `schema_catalog` | Agent-facing schema semantics |
> L2407: | `column_catalog` | Agent-facing field semantics |
> L2408: | `relationship_catalog` | Typed relational semantics |
> L2409: | `schema_change_requests` | Business need and lifecycle |
> L2410: | `schema_change_revisions` | Immutable proposed designs |
> L2411: | `schema_change_operations` | Ordered typed operations |
> L2412: | `schema_validation_runs` | Judge/test results |
> L2413: | `schema_migration_runs` | Restricted executor history |
> L2414: | `scratch_environments` | Isolated temporary experiments |
> L2415:

## Scope

### In scope

- Implement module registry lifecycle and installation metadata over the Phase A module tables.
- The focused validation needed to prove: Bundle signature, SQL checksums, dependencies, compatibility, retention, commands, catalogs, seeds, and tests are represented.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- Signed/versioned module manifest, migrations, catalog entries, commands/queries, and seeds in the module package.
- Installation, upgrade/disable where applicable, tenant-isolation, and contract tests.
- No objects outside the tenant's governed domain schema.

## Implementation steps

1. Read `§§18.2, 20.10` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the module-owned typed entities and contracts required by: Implement module registry lifecycle and installation metadata over the Phase A module tables.
4. Create signed manifest, forward migrations, exact checksums, catalog entries, commands/queries, seed/reference data, and compatibility metadata.
5. Enforce typed state, tenant-preserving keys, natural keys, lifecycle, historical strategy, bounded JSONB, classification, and retention.
6. Install through the canonical module workflow; never create an agent schema or a competing generic core.
7. Test clean install, repeated install, tenant isolation, catalog agreement, upgrade/disable behavior where applicable, and restore.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] Bundle signature, SQL checksums, dependencies, compatibility, retention, commands, catalogs, seeds, and tests are represented.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Parallelization and file ownership

- This ticket may run in parallel once its dependencies are complete.
- Before editing, claim the smallest owning migration/module/route/test files in the coordination system.
- Do not run in parallel with another ticket editing the same migration, generated contract source, state-machine definition, or golden fixture.
- Prefer adding a new focused migration/test file over editing a broad shared file.

## Validation and handoff

The implementing agent must leave:

1. exact files changed;
2. migration or contract identifiers added;
3. focused test commands and results;
4. lint/type-check commands and results;
5. generated-artifact drift result when applicable;
6. security/concurrency/idempotency cases exercised;
7. any remaining risk or explicitly blocked dependent ticket.

A handoff without executable evidence is incomplete.
