---
id: E-040
phase: E
stage: 6
executionPhase: E
kind: implementation
optional: true
profile: advanced-context
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - D-009
  - E-031
  - E-053
unlocks:
  - F-034
  - G-035
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# E-040: Add optional authorized hybrid full-text/vector retrieval as a rebuildable projection

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `advanced-context`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** E — Domain platform  
**Track:** E.4 Optional projections and Phase E verification  
**Kind:** `implementation`  
**Status:** `ready when selected` and dependencies are complete  
**Dependencies:** [`E-031`](e-031-create-derived-datasets-with-definition-tenant-classification-retention.md), [`D-009`](../phase-d/d-009-create-typed-context-links-to-objects-cases-tasks-artifacts-principals-p.md), [`E-053`](../phase-e/e-053-implement-capability-profile-acceptance-workflow.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`G-035`](../phase-g/g-035-add-optional-derived-factory-repository-retrieval-and-process-mining-pro.md)  
**Canonical source:** `§30`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Add optional authorized hybrid full-text/vector retrieval as a rebuildable projection. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3310: ## 30. Advanced optional capabilities
> L3311:
> L3312: These capabilities extend the canonical model without changing its authority:
> L3313:
> L3314: - hybrid full-text/vector context retrieval over authorized context and
> L3315: artifacts;
> L3316: - safe text-to-SQL through read-only, tenant-bound, cost-limited query plans;
> L3317: - dynamic interface descriptors generated from semantic catalog and policy;
> L3318: - graph projections for relationship exploration and process mining;
> L3319: - automated derived-dataset design under analytics-only permissions;
> L3320: - experiments comparing agent/model/tool/policy/schema versions;
> L3321: - knowledge and learning modules behind stable capability errors when absent.
> L3322:
> L3323: Text-to-SQL never receives write authority or unbounded query execution.
> L3324: Generated interfaces do not define authorization. Vector and graph indexes are
> L3325: rebuildable projections and never become canonical truth.
> L3326:

## Scope

### In scope

- Add optional authorized hybrid full-text/vector retrieval as a rebuildable projection.
- The focused validation needed to prove: Projection obeys effective access and never becomes canonical context truth.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.
- Implementation starts only after the release profile explicitly selects this optional ticket.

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

1. Read `§30` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Projection obeys effective access and never becomes canonical context truth.
4. Implement only this behavior: Add optional authorized hybrid full-text/vector retrieval as a rebuildable projection.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] Projection obeys effective access and never becomes canonical context truth.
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

This is positive optional work for the signed `advanced-context` profile. E-053 must verify and durably record the manifest signature, profile version, selected capabilities, and artifact checksums before any migration, command, route, OpenAPI surface, or SDK contract in this ticket activates. Baseline migrations and schema snapshots create no DDL for the `advanced-context` physical family; before acceptance, affected commands and HTTP routes return exactly `capability_not_installed`. Accepted-profile verification installs only declared families and requires migrations, the semantic catalog, schema snapshots, OpenAPI, SDK artifacts, and tests to agree. This ticket is excluded from mandatory baseline gate closure.
