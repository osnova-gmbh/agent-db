---
id: E-031
phase: E
stage: 6
executionPhase: E
kind: integration
optional: true
profile: ingestion-analytics
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - E-001
  - E-053
unlocks:
  - E-032
  - E-040
  - E-044
  - E-049
  - E-DB-008
  - F-034
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# E-031: Create `derived_datasets` with definition, tenant/classification/retention/export policy, source contract, and lifecycle

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `ingestion-analytics`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** E — Domain platform  
**Track:** E.3 Ingestion, derived analytics, evaluations, and learnings  
**Kind:** `integration`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`E-001`](e-001-populate-and-govern-semantic-schema-metadata-over-the-phase-a-catalog-fo.md), [`E-053`](../phase-e/e-053-implement-capability-profile-acceptance-workflow.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`E-032`](e-032-create-dataset-builds-with-watermark-lineage-status-freshness-error-and.md), [`E-040`](e-040-add-optional-authorized-hybrid-full-text-vector-retrieval-as-a-rebuildab.md), [`E-044`](e-044-add-optional-analytics-only-automated-derived-dataset-design.md), [`E-049`](e-049-test-derived-data-rebuild-stale-marking-lineage-policy-and-no-write-isol.md), [`E-DB-008`](e-db-008-implement-canonical-schema-object-dataset-builds-watermark-lineage-and-r.md)  
**Canonical source:** `§19.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Capability-profile boundary

This is optional `ingestion-analytics` profile work. It MUST add no baseline DDL, command, route, OpenAPI, or SDK surface. Positive installation and execution begin only after acceptance of a signed, checksummed capability-profile manifest; before acceptance the capability is absent and commands/routes return `capability_not_installed`. 001W owns the final profile flags, acceptance workflow, and absence semantics.

## Objective

Coordinate and verify the required leaf artifacts for: Create `derived_datasets` with definition, tenant/classification/retention/export policy, source contract, and lifecycle. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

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

- Coordinate and verify: Create `derived_datasets` with definition, tenant/classification/retention/export policy, source contract, and lifecycle.
- The focused validation needed to prove: Derived builder has no canonical write authority.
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

1. Read `§19.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Derived builder has no canonical write authority.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`E-DB-007`](e-db-007-implement-canonical-schema-object-derived-datasets-versioned-analytical.md)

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

This is positive optional work for the signed `ingestion-analytics` profile. E-053 must verify and durably record the manifest signature, profile version, selected capabilities, and artifact checksums before any migration, command, route, OpenAPI surface, or SDK contract in this ticket activates. Baseline migrations and schema snapshots create no DDL for the `ingestion-analytics` physical family; before acceptance, affected commands and HTTP routes return exactly `capability_not_installed`. Accepted-profile verification installs only declared families and requires migrations, the semantic catalog, schema snapshots, OpenAPI, SDK artifacts, and tests to agree. This ticket is excluded from mandatory baseline gate closure.
