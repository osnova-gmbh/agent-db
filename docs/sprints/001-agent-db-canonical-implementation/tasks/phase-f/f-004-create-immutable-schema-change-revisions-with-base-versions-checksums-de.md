---
id: F-004
phase: F
stage: 6
executionPhase: F
kind: integration
optional: true
profile: governance
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - A-027
  - E-053
  - F-003
unlocks:
  - F-005
  - F-006
  - F-007
  - F-016
  - F-017
  - F-034
  - F-CMD-001
  - F-CMD-002
  - F-DB-003
  - F-DB-004
  - F-DB-005
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# F-004: Create immutable `schema_change_revisions` with base versions/checksums, dependencies, data snapshot, targets, plans, and content hash

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `governance`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** F — Governed evolution  
**Track:** F.1 Execution modes, scratch, proposals, and deterministic judge  
**Kind:** `integration`  
**Capability profile:** `governance` — physical contracts and positive behavior require signed profile acceptance by the `001W`-supplied profile-acceptance ticket; baseline migrations must omit them.<br>
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`F-003`](f-003-create-schema-change-requests-with-business-need-tenant-module-scope-req.md), [`A-027`](../phase-a/a-027-implement-reusable-immutable-row-mutation-guards-owned-by-a-non-runtime.md), [`E-053`](../phase-e/e-053-implement-capability-profile-acceptance-workflow.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`F-005`](f-005-create-ordered-typed-schema-change-operations.md), [`F-006`](f-006-create-schema-validation-runs-and-immutable-findings.md), [`F-007`](f-007-create-schema-migration-runs-with-executor-approved-revision-base-cas-st.md), [`F-016`](f-016-implement-revision-rebase-after-schema-catalog-module-drift.md), [`F-017`](f-017-implement-submit-schema-change-and-submit-schema-revision.md), [`F-CMD-001`](f-cmd-001-implement-database-command-submit-schema-change.md), [`F-CMD-002`](f-cmd-002-implement-database-command-submit-schema-revision.md), [`F-DB-003`](f-db-003-implement-canonical-schema-object-schema-change-operations-ordered-typed.md), [`F-DB-004`](f-db-004-implement-canonical-schema-object-schema-validation-runs-judge-test-resu.md), [`F-DB-005`](f-db-005-implement-canonical-schema-object-schema-migration-runs-restricted-execu.md)  
**Canonical source:** AgentDb Canonical Specification 1.1, `§18.6`<br>
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Create immutable `schema_change_revisions` with base versions/checksums, dependencies, data snapshot, targets, plans, and content hash. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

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

## Scope

### In scope

- Coordinate and verify: Create immutable `schema_change_revisions` with base versions/checksums, dependencies, data snapshot, targets, plans, and content hash.
- The focused validation needed to prove: Submitted revision cannot mutate.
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

1. Read `§18.6` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.

## Acceptance criteria

- [ ] Submitted revision cannot mutate.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`F-DB-002`](f-db-002-implement-canonical-schema-object-schema-change-revisions-immutable-prop.md)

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

## Capability-profile contract

This is positive optional work for the signed `governance` profile. E-053 must verify and durably record the manifest signature, profile version, selected capabilities, and artifact checksums before any migration, command, route, OpenAPI surface, or SDK contract in this ticket activates. Baseline migrations and schema snapshots create no DDL for the six governed-evolution table families (`schema_change_requests`, `schema_change_revisions`, `schema_change_operations`, `schema_validation_runs`, `schema_migration_runs`, and `scratch_environments`); before acceptance, affected commands and HTTP routes return exactly `capability_not_installed`. Accepted-profile verification installs only declared families and requires migrations, the semantic catalog, schema snapshots, OpenAPI, SDK artifacts, and tests to agree. This ticket is excluded from mandatory baseline gate closure.
