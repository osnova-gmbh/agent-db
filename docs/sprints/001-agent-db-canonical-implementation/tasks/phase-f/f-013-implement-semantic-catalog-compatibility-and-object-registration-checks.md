---
id: F-013
phase: F
stage: 6
executionPhase: F
kind: implementation
optional: true
profile: governance
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - E-004
  - E-053
  - F-006
  - F-011
unlocks:
  - F-016
  - F-018
  - F-031
  - F-034
  - F-CMD-003
  - F-QA-003
  - F-QA-004
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# F-013: Implement semantic catalog compatibility and object-registration checks

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `governance`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** F — Governed evolution  
**Track:** F.1 Execution modes, scratch, proposals, and deterministic judge  
**Kind:** `implementation`  
**Capability profile:** `governance` — physical contracts and positive behavior require signed profile acceptance by the `001W`-supplied profile-acceptance ticket; baseline migrations must omit them.<br>
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`F-006`](f-006-create-schema-validation-runs-and-immutable-findings.md), [`E-004`](../phase-e/e-004-implement-schema-introspection-plus-reviewed-semantic-annotation-refresh.md), [`F-011`](f-011-implement-schema-change-risk-classification-for-classes-1-4.md), [`E-053`](../phase-e/e-053-implement-capability-profile-acceptance-workflow.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`F-016`](f-016-implement-revision-rebase-after-schema-catalog-module-drift.md), [`F-018`](f-018-implement-record-schema-validation-for-judge-only-authority.md), [`F-031`](f-031-test-scratch-isolation-and-unsafe-protected-rls-destructive-judge-reject.md), [`F-CMD-003`](f-cmd-003-implement-database-command-record-schema-validation.md), [`F-QA-003`](f-qa-003-verify-scratch-changes-cannot-reach-production-directly.md), [`F-QA-004`](f-qa-004-verify-unsafe-protected-rls-destructive-operations-are-rejected-by-the-j.md)  
**Canonical source:** AgentDb Canonical Specification 1.1, `§§18.6, 18.7`<br>
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement semantic catalog compatibility and object-registration checks. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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

## Scope

### In scope

- Implement semantic catalog compatibility and object-registration checks.
- The focused validation needed to prove: Physical/catalog/object contract divergence fails.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- The smallest implementation change that fulfills the objective in the package established by A-001.
- Focused positive, negative, and relevant concurrency/idempotency tests.
- Generated artifacts or documentation only when directly affected.

## Implementation steps

1. Read `§§18.6, 18.7` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Physical/catalog/object contract divergence fails.
4. Implement only this behavior: Implement semantic catalog compatibility and object-registration checks.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Physical/catalog/object contract divergence fails.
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
