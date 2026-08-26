---
id: A-DB-043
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
  - A-095
  - A-097
  - A-102
unlocks:
  - A-106
parent: A-103
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - A-106
resources:
  - migration-sequence:core
  - migration-slot:core/000038
migrationSlot: core/000038
---

# A-DB-043: Implement canonical schema object `column_catalog`: Agent-facing field semantics

**Phase:** A — Executable foundation  
**Track:** Canonical logical schema: §20.10  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-095`](a-095-create-immutable-classification-profile-versions-with-handling-residency.md), [`A-097`](a-097-create-immutable-retention-profile-versions-with-min-max-retention-legal.md), [`A-102`](a-102-create-tenant-bound-schema-catalog-roots-with-exact-module-and-schema-ve.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-103`](a-103-create-column-catalog-entries-and-schema-catalog-table-view-function-ent.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§§18.1, 20.10; §20.10`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`A-103`](a-103-create-column-catalog-entries-and-schema-catalog-table-view-function-ent.md)

## Objective

Implement canonical schema object `column_catalog`: Agent-facing field semantics. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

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

- Implement canonical schema object `column_catalog`: Agent-facing field semantics.
- The focused validation needed to prove: `column_catalog` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- One forward-only, checksummed migration in the owning database component.
- Focused schema/constraint/RLS/grant tests for the created or changed objects.
- Catalog or schema-inventory updates only when the task explicitly requires them.

## Implementation steps

1. Read `§§18.1, 20.10; §20.10` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `column_catalog`: Agent-facing field semantics.
4. Define primary keys, tenant-preserving foreign keys, natural-key uniqueness, status/check constraints, versions, and UTC timestamps required by the cited source.
5. For tenant-scoped rows, add direct `tenant_id`, forced RLS with `USING` and `WITH CHECK`, policy indexes, no-login ownership, and least-privilege grants.
6. Add immutability, compare-and-set, or protected trigger behavior only where the canonical source assigns it to the database.
7. Add migration introspection tests that fail when a required column, key, policy, index, owner, or grant is missing.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] `column_catalog` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
