---
id: E-033
phase: E
stage: 6
executionPhase: E
kind: implementation
optional: true
profile: ingestion-analytics
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - B-005
  - B-036
  - E-032
  - E-053
unlocks:
  - E-043
  - E-049
  - F-034
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# E-033: Implement rebuildable process-mining projections from canonical events and streams

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `ingestion-analytics`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** E — Domain platform  
**Track:** E.3 Ingestion, derived analytics, evaluations, and learnings  
**Kind:** `implementation`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`E-032`](e-032-create-dataset-builds-with-watermark-lineage-status-freshness-error-and.md), [`B-005`](../phase-b/b-005-create-case-event-stream-and-per-case-sequence-hash-head-append-primitiv.md), [`B-036`](../phase-b/b-036-create-execution-event-stream-and-execution-scoped-append-primitive.md), [`E-053`](../phase-e/e-053-implement-capability-profile-acceptance-workflow.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`E-043`](e-043-add-optional-graph-projection-for-relationship-exploration-process-minin.md), [`E-049`](e-049-test-derived-data-rebuild-stale-marking-lineage-policy-and-no-write-isol.md)  
**Canonical source:** `§19.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Capability-profile boundary

This is optional `ingestion-analytics` profile work. It MUST add no baseline DDL, command, route, OpenAPI, or SDK surface. Positive installation and execution begin only after acceptance of a signed, checksummed capability-profile manifest; before acceptance the capability is absent and commands/routes return `capability_not_installed`. 001W owns the final profile flags, acceptance workflow, and absence semantics.

## Objective

Implement rebuildable process-mining projections from canonical events and streams. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2118: ### 19.2 Derived analytics
> L2119:
> L2120: Transactional schemas remain normalized and authoritative. Derived schemas may
> L2121: contain:
> L2122:
> L2123: - process-mining projections;
> L2124: - case, task, agent, action, and evaluation metrics;
> L2125: - materialized views and feature datasets;
> L2126: - full-text or vector indexes;
> L2127: - quality and anomaly summaries.
> L2128:
> L2129: Derived data:
> L2130:
> L2131: - carries source version/watermark and build lineage;
> L2132: - is rebuildable from canonical data and evidence;
> L2133: - cannot write transactional truth;
> L2134: - is clearly marked stale when refresh fails;
> L2135: - follows tenant, classification, retention, and export policy.
> L2136:
> L2137: Graph or search systems are optional projections. PostgreSQL remains the
> L2138: canonical identity and integrity system.
> L2139:

## Scope

### In scope

- Implement rebuildable process-mining projections from canonical events and streams.
- The focused validation needed to prove: Rebuild reproduces projection and cannot mutate source truth.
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

1. Read `§19.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Rebuild reproduces projection and cannot mutate source truth.
4. Implement only this behavior: Implement rebuildable process-mining projections from canonical events and streams.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.

## Acceptance criteria

- [ ] Rebuild reproduces projection and cannot mutate source truth.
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

This is positive optional work for the signed `ingestion-analytics` profile. E-053 must verify and durably record the manifest signature, profile version, selected capabilities, and artifact checksums before any migration, command, route, OpenAPI surface, or SDK contract in this ticket activates. Baseline migrations and schema snapshots create no DDL for the `ingestion-analytics` physical family; before acceptance, affected commands and HTTP routes return exactly `capability_not_installed`. Accepted-profile verification installs only declared families and requires migrations, the semantic catalog, schema snapshots, OpenAPI, SDK artifacts, and tests to agree. This ticket is excluded from mandatory baseline gate closure.
