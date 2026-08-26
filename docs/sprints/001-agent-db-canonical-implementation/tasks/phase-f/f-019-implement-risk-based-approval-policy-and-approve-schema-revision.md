---
id: F-019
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
  - C-019
  - E-053
  - F-018
unlocks:
  - F-020
  - F-029
  - F-032
  - F-034
  - F-QA-005
  - F-QA-006
  - F-QA-007
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# F-019: Implement risk-based approval policy and `approve_schema_revision`

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `governance`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** F — Governed evolution  
**Track:** F.2 Approval, restricted execution, catalog activation, and Phase F verification  
**Kind:** `integration`  
**Capability profile:** `governance` — physical contracts and positive behavior require signed profile acceptance by the `001W`-supplied profile-acceptance ticket; baseline migrations must omit them.<br>
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`F-018`](f-018-implement-record-schema-validation-for-judge-only-authority.md), [`C-019`](../phase-c/c-019-implement-record-decision-and-supersession.md), [`E-053`](../phase-e/e-053-implement-capability-profile-acceptance-workflow.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`F-020`](f-020-revalidate-exact-base-schema-catalog-module-versions-immediately-before.md), [`F-029`](f-029-add-schema-change-request-revision-validation-approval-routes.md), [`F-032`](f-032-test-immutable-revisions-operations-rebase-on-drift-and-concurrent-revis.md), [`F-QA-005`](f-qa-005-verify-approved-immutable-revisions-alone-can-be-executed.md), [`F-QA-006`](f-qa-006-verify-base-schema-catalog-drift-invalidates-validation-and-approval-bef.md), [`F-QA-007`](f-qa-007-verify-concurrent-revisions-serialize-safely.md)  
**Canonical source:** AgentDb Canonical Specification 1.1, `§§18.7, 23.8`<br>
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Implement risk-based approval policy and `approve_schema_revision`. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2062: ### 18.7 Change risk
> L2063:
> L2064: - **Class 1 — semantically safe additive:** nullable column or new isolated
> L2065: table; operational impact is scored separately.
> L2066: - **Class 2 — constrained additive:** non-null data with backfill, new invariant,
> L2067: new object registration.
> L2068: - **Class 3 — breaking:** rename, type change, contract removal, destructive
> L2069: backfill.
> L2070: - **Class 4 — restricted:** security/RLS/ownership change, protected schema,
> L2071: unbounded dynamic SQL, extension, or destructive data operation.
> L2072:
> L2073: Class 1 may receive policy approval after complete automated validation.
> L2074: Classes 2–4 require progressively stronger review. Class 4 platform changes
> L2075: remain signed release migrations rather than tenant agent changes.
> L2076:
> L2077: An index is not automatically low risk merely because it is semantically
> L2078: additive. Validation estimates lock duration, scan/runtime, disk and WAL growth,
> L2079: replication lag, and cancellation behavior. Large changes require an online
> L2080: strategy, explicit resource thresholds, observation, and recovery plan.
> L2081:
> L2082: Production migrations use expand/backfill/validate/contract. Forward fix or
> L2083: restore is the recovery model; a nominal down migration is not proof of safe
> L2084: rollback.
> L2085:
> L2810: ### 23.8 Governance
> L2811:
> L2812: - `submit_schema_change`, `submit_schema_revision`;
> L2813: - `record_schema_validation`;
> L2814: - `approve_schema_revision`;
> L2815: - coordinator/executor-only migration and catalog-refresh commands;
> L2816: - `record_evaluation`, `propose_learning`, `request_learning_review`,
> L2817: `accept_learning`, `reject_learning`, `supersede_learning`,
> L2818: `start_learning_experiment`, `complete_learning_experiment`,
> L2819: `start_learning_rollout`,
> L2820: `pause_learning_rollout`, `resume_learning_rollout`,
> L2821: `complete_learning_rollout`;
> L2822: - `request_access`, `approve_access`, `issue_temporary_grant`,
> L2823: `revoke_temporary_grant`;
> L2824: - `install_module`, `upgrade_module`, `disable_module`.
> L2825:
> L2826: Every lifecycle command requires expected version where applicable, idempotency,
> L2827: authorization/policy evaluation, immutable event emission, and atomic
> L2828: outbox/timer writes. Corresponding queries apply the same effective-access
> L2829: policy as commands.
> L2830:

## Scope

### In scope

- Coordinate and verify: Implement risk-based approval policy and `approve_schema_revision`.
- The focused validation needed to prove: Class 1 may follow policy automation; Classes 2–4 require configured stronger review.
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

1. Read `§§18.7, 23.8` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

## Acceptance criteria

- [ ] Class 1 may follow policy automation; Classes 2–4 require configured stronger review.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`F-CMD-004`](f-cmd-004-implement-database-command-approve-schema-revision.md)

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
