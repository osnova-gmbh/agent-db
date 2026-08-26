---
id: F-DB-002
phase: F
stage: 6
executionPhase: F
kind: schema-leaf
optional: true
profile: governance
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-027
  - E-053
  - F-003
unlocks:
  - F-034
parent: F-004
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - F-034
resources:
  - migration-sequence:core
  - migration-slot:core/000099
migrationSlot: core/000099
---

# F-DB-002: Implement canonical schema object `schema_change_revisions`: Immutable proposed designs

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `governance`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** F — Governed evolution  
**Track:** Canonical logical schema: §20.10  
**Kind:** `schema-leaf`  
**Capability profile:** `governance` — physical contracts and positive behavior require signed profile acceptance by the `001W`-supplied profile-acceptance ticket; baseline migrations must omit them.<br>
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`F-003`](f-003-create-schema-change-requests-with-business-need-tenant-module-scope-req.md), [`A-027`](../phase-a/a-027-implement-reusable-immutable-row-mutation-guards-owned-by-a-non-runtime.md), [`E-053`](../phase-e/e-053-implement-capability-profile-acceptance-workflow.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`F-004`](f-004-create-immutable-schema-change-revisions-with-base-versions-checksums-de.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** AgentDb Canonical Specification 1.1, `§18.6; §20.10`<br>
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`F-004`](f-004-create-immutable-schema-change-revisions-with-base-versions-checksums-de.md)

## Objective

Implement canonical schema object `schema_change_revisions`: Immutable proposed designs. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2008: ### 18.6 Governed schema-change workflow
> L2009:
> L2010: AgentDb supports agent-proposed schema evolution without granting runtime DDL.
> L2011:
> L2012: An agent is always in one explicit mode:
> L2013:
> L2014: - **execution mode** may read cataloged data and invoke approved commands but
> L2015: cannot propose or run DDL;
> L2016: - **schema-planning mode** may create proposal artifacts and validation
> L2017: requests but has no production DDL or business-action capability.
> L2018:
> L2019: Mode changes require a new execution/grant and are recorded as events.
> L2020:
> L2021: Core records:
> L2022:
> L2023: - `schema_change_requests`;
> L2024: - immutable `schema_change_revisions`;
> L2025: - ordered `schema_change_operations`;
> L2026: - `schema_validation_runs` and findings;
> L2027: - approvals/decisions;
> L2028: - `schema_migration_runs`;
> L2029: - rollback/recovery plans;
> L2030: - catalog refresh and verification results.
> L2031:
> L2032: Every immutable revision is bound to:
> L2033:
> L2034: - `base_schema_version_id`;
> L2035: - physical schema and semantic-catalog checksums;
> L2036: - installed module/dependency versions;
> L2037: - representative data/statistics snapshot;
> L2038: - compatibility target set.
> L2039:
> L2040: Approval is valid only for that base. The executor compare-and-sets the base
> L2041: version immediately before applying. Any drift invalidates validation and
> L2042: approval and requires a rebased revision.
> L2043:
> L2044: Workflow:
> L2045:
> L2046: 1. A principal or agent creates a request describing the business need.
> L2047: 2. A revision provides typed operations, forward plan, data migration,
> L2048: validation, compatibility, retention, and recovery plan.
> L2049: 3. A scratch or isolated validation environment is provisioned.
> L2050: 4. The database judge performs deterministic safety, semantic compatibility,
> L2051: and operational-impact checks.
> L2052: 5. Tests run against representative and golden cases.
> L2053: 6. Required human/policy approvals are recorded.
> L2054: 7. A restricted migration executor applies the immutable approved revision.
> L2055: 8. The semantic catalog refreshes and is compared with physical schema.
> L2056: 9. Post-migration validation runs.
> L2057: 10. Success or recovery is recorded as immutable governance events.
> L2058:
> L2059: The runtime agent, database designer, judge, approver, and migration executor are
> L2060: separate capabilities. No requester can grant itself migration authority.
> L2061:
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

- Implement canonical schema object `schema_change_revisions`: Immutable proposed designs.
- The focused validation needed to prove: `schema_change_revisions` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§18.6; §20.10` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `schema_change_revisions`: Immutable proposed designs.
4. Define primary keys, tenant-preserving foreign keys, natural-key uniqueness, status/check constraints, versions, and UTC timestamps required by the cited source.
5. For tenant-scoped rows, add direct `tenant_id`, forced RLS with `USING` and `WITH CHECK`, policy indexes, no-login ownership, and least-privilege grants.
6. Add immutability, compare-and-set, or protected trigger behavior only where the canonical source assigns it to the database.
7. Add migration introspection tests that fail when a required column, key, policy, index, owner, or grant is missing.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] `schema_change_revisions` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

This is positive optional work for the signed `governance` profile. E-053 must verify and durably record the manifest signature, profile version, selected capabilities, and artifact checksums before any migration, command, route, OpenAPI surface, or SDK contract in this ticket activates. Baseline migrations and schema snapshots create no DDL for the six governed-evolution table families (`schema_change_requests`, `schema_change_revisions`, `schema_change_operations`, `schema_validation_runs`, `schema_migration_runs`, and `scratch_environments`); before acceptance, affected commands and HTTP routes return exactly `capability_not_installed`. Accepted-profile verification installs only declared families and requires migrations, the semantic catalog, schema snapshots, OpenAPI, SDK artifacts, and tests to agree. This ticket is excluded from mandatory baseline gate closure.
