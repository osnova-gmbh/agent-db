---
id: F-032
phase: F
stage: 6
executionPhase: F
kind: coordination
optional: true
profile: governance
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - E-053
  - F-016
  - F-017
  - F-018
  - F-019
  - F-020
unlocks:
  - F-034
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# F-032: Test immutable revisions/operations, rebase-on-drift, and concurrent revision serialization

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `governance`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** F — Governed evolution  
**Track:** F.2 Approval, restricted execution, catalog activation, and Phase F verification  
**Kind:** `coordination`  
**Capability profile:** `governance` — physical contracts and positive behavior require signed profile acceptance by the `001W`-supplied profile-acceptance ticket; baseline migrations must omit them.<br>
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`E-053`](../phase-e/e-053-implement-capability-profile-acceptance-workflow.md), [`F-016`](f-016-implement-revision-rebase-after-schema-catalog-module-drift.md), [`F-017`](f-017-implement-submit-schema-change-and-submit-schema-revision.md), [`F-018`](f-018-implement-record-schema-validation-for-judge-only-authority.md), [`F-019`](f-019-implement-risk-based-approval-policy-and-approve-schema-revision.md), [`F-020`](f-020-revalidate-exact-base-schema-catalog-module-versions-immediately-before.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`F-034`](f-034-run-and-record-the-phase-f-gate.md)  
**Canonical source:** AgentDb Canonical Specification 1.1, `§33.8`<br>
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Test immutable revisions/operations, rebase-on-drift, and concurrent revision serialization. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3576: ### 33.8 Schema-governance tests
> L3577:
> L3578: - Runtime DDL fails.
> L3579: - Execution-mode grants cannot propose schema changes; schema-planning grants
> L3580: cannot perform business actions or production DDL, and checkpoints cannot
> L3581: switch modes.
> L3582: - Scratch changes cannot reach production directly.
> L3583: - Unsafe protected/RLS/destructive operations are rejected by the judge.
> L3584: - Approved immutable revisions alone can be executed.
> L3585: - Submitted proposal versions and operations are immutable; revision creates a
> L3586: superseding version, and acceptance revalidates its exact base versions.
> L3587: - Every learning command follows the specified state/event matrix, including
> L3588: failed experiment, rollout pause/resume, and failed rollout paths.
> L3589: - Base schema/catalog drift invalidates validation and approval before execute.
> L3590: - Concurrent revisions serialize safely.
> L3591: - Physical schema and semantic catalog agree before activation.
> L3592: - A failed migration cannot report installed status.
> L3593:

## Scope

### In scope

- Coordinate and verify: Test immutable revisions/operations, rebase-on-drift, and concurrent revision serialization.
- The focused validation needed to prove: Old approval is invalid after drift and concurrent writers produce one valid base.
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

1. Read `§33.8` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Concurrent writer or stale expected-version conflict.

## Acceptance criteria

- [ ] Old approval is invalid after drift and concurrent writers produce one valid base.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`F-QA-005`](f-qa-005-verify-approved-immutable-revisions-alone-can-be-executed.md)
- [`F-QA-006`](f-qa-006-verify-base-schema-catalog-drift-invalidates-validation-and-approval-bef.md)
- [`F-QA-007`](f-qa-007-verify-concurrent-revisions-serialize-safely.md)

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
