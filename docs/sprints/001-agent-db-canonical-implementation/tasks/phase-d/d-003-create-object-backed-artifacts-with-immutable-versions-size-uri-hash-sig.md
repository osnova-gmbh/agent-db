---
id: D-003
phase: D
stage: 5
executionPhase: D
kind: integration
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - A-060
  - D-002
unlocks:
  - D-004
  - D-005
  - D-006
  - D-007
  - D-008
  - D-017
  - D-024
  - D-044
  - D-046
  - D-063
  - D-064
  - D-065
  - D-API-002
  - D-DB-002
  - D-DB-009
  - D-DB-011
  - D-DB-012
  - D-DB-014
  - E-005
  - E-026
  - E-DB-006
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-003: Create object-backed `artifacts` with immutable versions, size, URI, hash, signature, creator, source, classification, retention, legal hold, and publication state

**Phase:** D — Safe effects, context, and evidence  
**Track:** D.1 Artifact storage and immutable evidence  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-060`](../phase-a/a-060-create-objects-as-identity-governance-metadata-with-composite-tenant-typ.md), [`D-002`](d-002-implement-an-object-store-adapter-with-tenant-purpose-classification-awa.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-004`](d-004-create-artifact-links-to-all-canonical-target-types.md), [`D-005`](d-005-implement-bounded-artifact-upload-finalize-download-commands.md), [`D-006`](d-006-implement-legal-hold-and-retention-overlays-without-rewriting-hashed-eve.md), [`D-007`](d-007-add-artifact-object-store-version-hash-reconciliation.md), [`D-008`](d-008-create-versioned-context-items-with-authority-class-artifact-reference-h.md), [`D-017`](d-017-create-immutable-compiled-context-snapshots-with-rendered-artifact-hash.md), [`D-024`](d-024-create-immutable-one-per-action-action-intents.md), [`D-044`](d-044-create-object-backed-evaluations-with-exact-target-version-evaluator-cri.md), [`D-046`](d-046-define-the-golden-case-dataset-format-for-state-inputs-documents-tasks-d.md), [`D-063`](d-063-register-action-artifact-evaluation-evidence-and-context-completion-canc.md), [`D-API-002`](d-api-002-implement-http-resource-v1-artifacts.md), [`D-DB-002`](d-db-002-implement-canonical-schema-object-context-items-durable-versioned-contex.md), [`D-DB-009`](d-db-009-implement-canonical-schema-object-compiled-context-snapshots-exact-rende.md), [`D-DB-011`](d-db-011-implement-canonical-schema-object-artifact-links-evidence-relationships.md), [`D-DB-012`](d-db-012-implement-canonical-schema-object-evaluations-versioned-evidence-based-a.md), [`D-DB-014`](d-db-014-implement-canonical-schema-object-action-intents-immutable-provider-tool.md), [`E-005`](../phase-e/e-005-implement-one-bounded-versioned-catalog-bundle-artifact-for-tenant-works.md), [`E-026`](../phase-e/e-026-create-import-records-with-raw-artifact-payload-natural-key-source-event.md), [`E-DB-006`](../phase-e/e-db-006-implement-canonical-schema-object-import-records-raw-to-canonical-reconc.md)  
**Canonical source:** `§13.7`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Create object-backed `artifacts` with immutable versions, size, URI, hash, signature, creator, source, classification, retention, legal hold, and publication state. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1444: ### 13.7 Artifacts
> L1445:
> L1446: `artifacts` is an evidence object containing:
> L1447:
> L1448: - ID and tenant;
> L1449: - media/type, immutable version, size, URI;
> L1450: - content hash and optional signature;
> L1451: - creator, source event, exact classification/retention profile versions, legal
> L1452: hold;
> L1453: - publication/finalization state and timestamps.
> L1454:
> L1455: Artifact bodies live in object storage. A new version receives a new immutable
> L1456: artifact record. `artifact_links` associates versions with objects, cases,
> L1457: tasks, executions, events, decisions, actions, evaluations, and context items.
> L1458:

## Scope

### In scope

- Coordinate and verify: Create object-backed `artifacts` with immutable versions, size, URI, hash, signature, creator, source, classification, retention, legal hold, and publication state.
- The focused validation needed to prove: New content creates a new row; published versions cannot mutate.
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

1. Read `§13.7` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] New content creates a new row; published versions cannot mutate.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`D-DB-010`](d-db-010-implement-canonical-schema-object-artifacts-immutable-external-content-m.md)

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
