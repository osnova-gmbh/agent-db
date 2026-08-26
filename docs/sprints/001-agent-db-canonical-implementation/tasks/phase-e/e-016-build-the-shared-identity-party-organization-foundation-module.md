---
id: E-016
phase: E
stage: 6
executionPhase: E
kind: module
optional: true
profile: reference-modules
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - E-010
  - E-013
  - E-053
unlocks:
  - E-017
  - E-018
  - E-020
  - E-021
  - E-023
  - E-047
  - F-034
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# E-016: Build the shared identity/party/organization foundation module

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `reference-modules`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** E — Domain platform  
**Track:** E.2 Starter domain modules  
**Kind:** `module`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`E-010`](e-010-implement-idempotent-install-module.md), [`E-013`](e-013-add-module-lint-rules-for-typed-columns-pks-natural-keys-fks-tenant-keys.md), [`E-053`](../phase-e/e-053-implement-capability-profile-acceptance-workflow.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`E-017`](e-017-build-the-contact-and-address-module-on-the-shared-foundation.md), [`E-018`](e-018-build-the-optional-product-catalog-module.md), [`E-020`](e-020-build-the-optional-invoicing-payment-module.md), [`E-021`](e-021-build-the-optional-project-deliverable-module.md), [`E-023`](e-023-build-one-complete-procurement-or-service-operations-case-module.md), [`E-047`](e-047-test-typed-module-installation-catalog-physical-consistency-and-tenant-o.md)  
**Canonical source:** `§18.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Capability-profile boundary

This is optional `reference-modules` profile work. It MUST add no baseline DDL, command, route, OpenAPI, or SDK surface. Positive installation and execution begin only after acceptance of a signed, checksummed capability-profile manifest; before acceptance the capability is absent and commands/routes return `capability_not_installed`. 001W owns the final profile flags, acceptance workflow, and absence semantics.

## Objective

Build the shared identity/party/organization foundation module. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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

## Scope

### In scope

- Build the shared identity/party/organization foundation module.
- The focused validation needed to prove: Typed entities, object registrations, commands, catalog, migration, and tests install in one tenant schema.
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

1. Read `§18.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the module-owned typed entities and contracts required by: Build the shared identity/party/organization foundation module.
4. Create signed manifest, forward migrations, exact checksums, catalog entries, commands/queries, seed/reference data, and compatibility metadata.
5. Enforce typed state, tenant-preserving keys, natural keys, lifecycle, historical strategy, bounded JSONB, classification, and retention.
6. Install through the canonical module workflow; never create an agent schema or a competing generic core.
7. Test clean install, repeated install, tenant isolation, catalog agreement, upgrade/disable behavior where applicable, and restore.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] Typed entities, object registrations, commands, catalog, migration, and tests install in one tenant schema.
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

## Capability-profile contract

This is positive optional work for the signed `reference-modules` profile. E-053 must verify and durably record the manifest signature, profile version, selected capabilities, and artifact checksums before any migration, command, route, OpenAPI surface, or SDK contract in this ticket activates. Baseline migrations and schema snapshots create no DDL for the `reference-modules` physical family; before acceptance, affected commands and HTTP routes return exactly `capability_not_installed`. Accepted-profile verification installs only declared families and requires migrations, the semantic catalog, schema snapshots, OpenAPI, SDK artifacts, and tests to agree. This ticket is excluded from mandatory baseline gate closure.
