---
id: A-103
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
  - A-095
  - A-097
  - A-102
unlocks:
  - A-104
  - A-106
  - A-DB-044
  - E-001
  - E-002
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-103: Create `column_catalog` entries and schema-catalog table/view/function entries with physical identity, semantics, mutability, classification, retention, and checksum metadata

**Phase:** A — Executable foundation  
**Track:** A.6 API and contract baseline  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-095`](a-095-create-immutable-classification-profile-versions-with-handling-residency.md), [`A-097`](a-097-create-immutable-retention-profile-versions-with-min-max-retention-legal.md), [`A-102`](a-102-create-tenant-bound-schema-catalog-roots-with-exact-module-and-schema-ve.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-104`](a-104-create-the-read-only-relationship-catalog-view-over-authoritative-govern.md), [`A-DB-044`](a-db-044-implement-canonical-schema-object-relationship-catalog-typed-relational.md), [`E-001`](../phase-e/e-001-populate-and-govern-semantic-schema-metadata-over-the-phase-a-catalog-fo.md), [`E-002`](../phase-e/e-002-populate-and-govern-column-semantic-metadata-over-the-phase-a-catalog-fo.md)  
**Canonical source:** `§§18.1, 20.10`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Create `column_catalog` entries and schema-catalog table/view/function entries with physical identity, semantics, mutability, classification, retention, and checksum metadata. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1885: ### 18.1 Semantic catalog
> L1886:
> L1887: Agents must not discover an entire database by repeatedly querying raw
> L1888: `information_schema`. AgentDb maintains a versioned, agent-readable semantic
> L1889: catalog synchronized with installed schemas.
> L1890:
> L1891: `schema_catalog` records approved schemas, tables, views, materialized views,
> L1892: functions, and object types:
> L1893:
> L1894: - physical qualified name and stable semantic ID;
> L1895: - owning tenant/module and version;
> L1896: - business purpose and authoritative/derived classification;
> L1897: - mutability class;
> L1898: - object-registration policy;
> L1899: - access and retention classification;
> L1900: - expected row scale and query guidance;
> L1901: - status, checksum, and timestamps.
> L1902:
> L1903: `column_catalog` records:
> L1904:
> L1905: - stable column semantic ID;
> L1906: - data type, nullability, units, format, and sensitivity;
> L1907: - business meaning, examples, and quality rules;
> L1908: - natural-key and relationship semantics;
> L1909: - whether safe for context, search, export, or aggregation;
> L1910: - deprecation and replacement metadata.
> L1911:
> L1912: `relationship_catalog`, `event_type_catalog`, `signal_type_catalog`,
> L1913: `policy_catalog`, and `module_catalog` expose corresponding versioned semantics.
> L1914: These names are catalog views over the authoritative relationship, event type,
> L1915: signal type, policy, and module tables; they are not duplicate writable stores.
> L1916:
> L1917: Catalog records combine introspected facts with reviewed semantic annotations.
> L1918: They are refreshed and validated in the same migration workflow that changes the
> L1919: schema. An upgrade is not complete while physical schema and semantic catalog
> L1920: disagree.
> L1921:
> L1922: The catalog service exposes one bounded, versioned **catalog bundle** for a
> L1923: tenant/workspace/module scope. It returns the relevant objects, tables, columns,
> L1924: relationships, event/signal types, commands, policies, examples, checksums, and
> L1925: compatibility versions in one artifact/reference. Agents must not require
> L1926: hundreds of metadata round trips to understand an authorized domain.
> L1927:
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

- Coordinate and verify: Create `column_catalog` entries and schema-catalog table/view/function entries with physical identity, semantics, mutability, classification, retention, and checksum metadata.
- The focused validation needed to prove: Catalog entries resolve to real governed objects and reject missing required semantics without inventing a separate table catalog.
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

1. Read `§§18.1, 20.10` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] Catalog entries resolve to real governed objects and reject missing required semantics without inventing a separate table catalog.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-DB-043`](a-db-043-implement-canonical-schema-object-column-catalog-agent-facing-field-sema.md)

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
