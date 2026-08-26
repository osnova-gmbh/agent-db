---
id: A-058
phase: A
stage: 1
executionPhase: A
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
  - A-031
unlocks:
  - A-059
  - A-060
  - A-064
  - A-106
  - A-DB-020
  - A-DB-021
  - A-DB-024
  - C-028
  - C-DB-013
  - C-DB-014
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-058: Create stable `object_types` and immutable `object_type_versions`

**Phase:** A — Executable foundation  
**Track:** A.4 Selective object registry and relationships  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-031`](a-031-create-the-tenants-table-statuses-isolation-profiles-lifecycle-version-s.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-059`](a-059-seed-the-canonical-always-object-backed-platform-object-types.md), [`A-060`](a-060-create-objects-as-identity-governance-metadata-with-composite-tenant-typ.md), [`A-064`](a-064-create-object-relationship-types-with-direction-inverse-label-allowed-ty.md), [`A-069`](a-069-create-event-types-with-namespace-schema-version-payload-schema-owner-ca.md), [`A-DB-020`](a-db-020-implement-canonical-schema-object-objects-common-identity-and-governance.md), [`A-DB-021`](a-db-021-implement-canonical-schema-object-object-relationship-types-allowed-rela.md), [`A-DB-024`](a-db-024-implement-canonical-schema-object-event-types-namespaced-event-schemas.md), [`B-001`](../phase-b/b-001-create-versioned-case-types-with-object-type-state-schema-state-machine.md), [`B-DB-001`](../phase-b/b-db-001-implement-canonical-schema-object-case-types-case-state-lifecycle-comple.md), [`C-028`](../phase-c/c-028-create-preferences-and-preference-bindings-with-version-scope-priority-v.md), [`C-DB-013`](../phase-c/c-db-013-implement-canonical-schema-object-preferences-soft-versioned-guidance.md), [`C-DB-014`](../phase-c/c-db-014-implement-canonical-schema-object-preference-bindings-preference-scope.md)  
**Canonical source:** `§§8.2, 20.4`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify stable `object_types` identities and immutable published `object_type_versions`. Versioned class, module, storage, natural-key, policy, schema, semantic-description, example, and checksum fields belong to the immutable version row. Every operational `objects` row pins an `object_type_version_id`; it must not resolve through a mutable current-version pointer.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L526: ### 8.2 `object_types`
> L527:
> L528: `object_types` defines versioned semantic types:
> L529:
> L530: - `id uuid`;
> L531: - `tenant_id uuid null` for platform-global types;
> L532: - `namespace`, `name`, `version`;
> L533: - `object_class`: `business`, `control`, `runtime`, or `evidence`;
> L534: - owning module and typed storage reference;
> L535: - natural-key definition;
> L536: - event, relationship, retention, and classification policies;
> L537: - optional JSON Schema for bounded extension envelopes;
> L538: - semantic description and examples;
> L539: - `status`, timestamps, checksum.
> L540:
> L541: Unique: `(tenant_id, namespace, name, version)` with a corresponding uniqueness
> L542: rule for global types.
> L543:

## Scope

### In scope

- Coordinate and verify stable `object_types`, immutable `object_type_versions`, and version-pinned operational objects.
- The focused validation needed to prove: Tenant/global uniqueness rules and allowed object classes are enforced.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.
- Work assigned to a required child ticket listed below.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- Only the integration/orchestration code and aggregate tests not owned by the required leaf tickets.
- A completed leaf-ticket checklist with links to each child artifact and its test evidence.
- No duplicate migration, command, route, focused verification, or canonical state.

## Implementation steps

1. Read `§8.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Treat every required leaf ticket listed below as a hard dependency. Do not reimplement or edit a child-owned schema object, command, HTTP resource, focused test, or evidence record in this ticket.
4. Compare the completed child artifacts with this parent acceptance statement and identify only residual integration/orchestration behavior not already owned by a child.
5. Implement that residual wiring through the established public boundaries without creating duplicate state, direct DML, hand-written contract shapes, or a second scheduler/writer.
6. Add one aggregate test that composes the child artifacts and proves the parent acceptance behavior end to end.
7. If no residual code exists, make this an evidence-only coordination closeout; do not create a redundant implementation change.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] Stable tenant/global type identity uniqueness, immutable version uniqueness/checksums, allowed object classes, and operational object version pinning are enforced.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-DB-019`](a-db-019-implement-canonical-schema-object-object-types-versioned-first-class-obj.md)

## Parallelization and file ownership

- Do not start residual integration edits until all required leaf tickets are complete; the leaf tickets themselves may run in parallel according to their dependencies.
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
