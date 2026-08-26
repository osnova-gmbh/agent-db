---
id: E-039
phase: E
stage: 6
executionPhase: E
kind: integration
optional: true
profile: learning
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - A-082
  - D-045
  - E-036
  - E-037
  - E-038
  - E-053
unlocks:
  - E-046
  - E-API-005
  - F-034
  - G-001
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# E-039: Add `/v1/evals`, `/v1/learnings`, and installed-module routes

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `learning`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** E — Domain platform  
**Track:** E.3 Ingestion, derived analytics, evaluations, and learnings  
**Kind:** `integration`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-082`](../phase-a/a-082-create-the-api-command-query-transaction-wrapper-around-authentication-b.md), [`D-045`](../phase-d/d-045-implement-record-evaluation-at-component-task-workflow-and-complete-case.md), [`E-036`](e-036-implement-propose-review-accept-reject-and-supersede-learning-commands.md), [`E-037`](e-037-implement-experiment-start-completion-failure-transitions.md), [`E-038`](e-038-implement-rollout-start-pause-resume-failure-and-completion-transitions.md), [`E-053`](e-053-implement-capability-profile-acceptance-workflow.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`E-046`](e-046-add-optional-knowledge-learning-module-capability-negotiation.md), [`E-API-005`](e-api-005-implement-http-resource-v1-knowledge-query.md), [`E-DEC-007`](e-dec-007-guard-resolved-decision-7-typed-tenant-tables-own-business-state-the-obj.md), [`E-DEC-017`](e-dec-017-guard-resolved-decision-17-the-semantic-catalog-is-required.md), [`E-DEC-020`](e-dec-020-guard-resolved-decision-20-factory-is-a-specialized-module-or-api-peer-n.md), [`E-DEC-021`](e-dec-021-guard-resolved-decision-21-tenant-isolation-profiles-are-shared-cluster.md), [`E-FR-040`](e-fr-040-trace-and-prove-fr-040-evaluate-complete-cases-and-preserve-versioned-ev.md), [`E-PRO-018`](e-pro-018-enforce-prohibition-18-agentdb-must-not-silently-apply-learnings-or-sche.md), [`G-001`](../phase-g/g-001-complete-v1-resources-for-all-canonical-command-query-families-not-deliv.md)  
**Canonical source:** `§24.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Capability-profile boundary

This ticket is limited to mandatory baseline evaluation behavior. Learning and installed-module administration are separate profile-gated capabilities; their commands and routes MUST remain absent and return `capability_not_installed` until the corresponding signed profile is accepted. 001W owns the final profile flags and absence semantics.

## Objective

Coordinate and verify the required leaf artifacts for: Add `/v1/evals`, `/v1/learnings`, and installed-module routes. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2845: ### 24.2 Required `/v1` resources
> L2846:
> L2847: - `/v1/tenants` for standalone administration;
> L2848: - `/v1/organizations`;
> L2849: - `/v1/workspaces`;
> L2850: - `/v1/objects` and relationships;
> L2851: - `/v1/cases`, participants, transitions, state, completion, and timeline;
> L2852: - `/v1/tasks`, dependencies, work, attempts, waits, signals, and decisions;
> L2853: - `/v1/events`;
> L2854: - `/v1/executions`, steps, calls, checkpoints, and trace;
> L2855: - `/v1/context/items`, manifests, and compiled snapshots;
> L2856: - `/v1/artifacts`;
> L2857: - `/v1/communications`;
> L2858: - `/v1/actions`;
> L2859: - `/v1/queue/items`, claim, heartbeat, park, settlement, and watermarks;
> L2860: - `/v1/evals` and `/v1/learnings`;
> L2861: - `/v1/catalog`, `/v1/catalog/bundle`, modules, and schema-change requests;
> L2862: - `/v1/agents`, tools, capabilities, policies, and state machines;
> L2863: - `/v1/access-requests` and temporary grants;
> L2864: - `/v1/knowledge/query` and `/v1/experiments` when installed.
> L2865:

## Scope

### In scope

- Coordinate and verify: Add `/v1/evals`, `/v1/learnings`, and installed-module routes.
- The focused validation needed to prove: Generated contract covers complete lifecycle and stable missing-capability errors.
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

1. Read `§24.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Generated contract covers complete lifecycle and stable missing-capability errors.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`E-API-001`](e-api-001-implement-http-resource-v1-evals.md)
- [`E-API-002`](e-api-002-implement-http-resource-v1-learnings.md)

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

This is positive optional work for the signed `learning` profile. E-053 must verify and durably record the manifest signature, profile version, selected capabilities, and artifact checksums before any migration, command, route, OpenAPI surface, or SDK contract in this ticket activates. Baseline migrations and schema snapshots create no DDL for the `learning` physical family; before acceptance, affected commands and HTTP routes return exactly `capability_not_installed`. Accepted-profile verification installs only declared families and requires migrations, the semantic catalog, schema snapshots, OpenAPI, SDK artifacts, and tests to agree. This ticket is excluded from mandatory baseline gate closure.
