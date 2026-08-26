---
id: D-056
phase: D
stage: 5
executionPhase: D
kind: coordination
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - D-008
  - D-009
  - D-010
  - D-011
  - D-012
  - D-013
  - D-014
  - D-015
  - D-016
  - D-017
  - D-018
  - D-019
  - D-020
  - D-021
  - D-022
unlocks:
  - D-064
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-056: Test context access, classification, precedence, budget, binding conflict, overlays, reproducibility, and historical failure

**Phase:** D — Safe effects, context, and evidence  
**Track:** D.4 Evaluation, integrity, retention, and Phase D verification  
**Kind:** `coordination`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`D-008`](d-008-create-versioned-context-items-with-authority-class-artifact-reference-h.md), [`D-009`](d-009-create-typed-context-links-to-objects-cases-tasks-artifacts-principals-p.md), [`D-010`](d-010-create-stable-context-policies-and-immutable-context-policy-versions.md), [`D-011`](d-011-create-context-policy-bindings-with-exact-scope-rank-priority-validity-p.md), [`D-012`](d-012-implement-primary-binding-resolution-in-the-canonical-thirteen-rank-orde.md), [`D-013`](d-013-implement-mandatory-overlay-composition.md), [`D-014`](d-014-create-immutable-context-manifests-and-ordered-context-manifest-items.md), [`D-015`](d-015-implement-create-context-manifest-with-authorization-selection-ranking-b.md), [`D-016`](d-016-implement-live-reference-reauthorization-before-compilation-and-trust-bo.md), [`D-017`](d-017-create-immutable-compiled-context-snapshots-with-rendered-artifact-hash.md), [`D-018`](d-018-implement-record-compiled-context.md), [`D-019`](d-019-implement-canonical-context-precedence-for-current-mode.md), [`D-020`](d-020-implement-historical-and-hybrid-context-modes-with-explicit-labels.md), [`D-021`](d-021-add-module-historical-strategy-registration-and-historical-version-unava.md), [`D-022`](d-022-add-v1-context-items-manifest-compiled-snapshot-and-authorized-context-a.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-064`](d-064-run-and-record-the-phase-d-gate.md)  
**Canonical source:** `§33.7`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Test context access, classification, precedence, budget, binding conflict, overlays, reproducibility, and historical failure. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3563: ### 33.7 Context tests
> L3564:
> L3565: - Context selection respects access, classification, precedence, and budget.
> L3566: - Equal-ranked conflicting primary context bindings fail closed; mandatory
> L3567: overlays compose to the most restrictive result and the complete resolved set
> L3568: is present in the manifest.
> L3569: - Manifest item versions and compiled input hash are reproducible.
> L3570: - Historical and current context are visibly distinct.
> L3571: - Historical compilation pins exact resource versions and fails when a module
> L3572: cannot prove them.
> L3573: - Summary/hypothesis cannot overwrite canonical state.
> L3574: - Large data is passed by authorized reference, not bulk prompt embedding.
> L3575:

## Scope

### In scope

- Coordinate and verify: Test context access, classification, precedence, budget, binding conflict, overlays, reproducibility, and historical failure.
- The focused validation needed to prove: Every bullet in §33.7 passes with positive and negative fixtures.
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

1. Read `§33.7` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

## Acceptance criteria

- [ ] Every bullet in §33.7 passes with positive and negative fixtures.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`D-QA-024`](d-qa-024-verify-context-selection-respects-access-classification-precedence-and-b.md)
- [`D-QA-025`](d-qa-025-verify-equal-ranked-conflicting-primary-context-bindings-fail-closed-man.md)
- [`D-QA-026`](d-qa-026-verify-manifest-item-versions-and-compiled-input-hash-are-reproducible.md)
- [`D-QA-027`](d-qa-027-verify-historical-and-current-context-are-visibly-distinct.md)
- [`D-QA-028`](d-qa-028-verify-historical-compilation-pins-exact-resource-versions-and-fails-whe.md)
- [`D-QA-029`](d-qa-029-verify-summary-hypothesis-cannot-overwrite-canonical-state.md)
- [`D-QA-030`](d-qa-030-verify-large-data-is-passed-by-authorized-reference-not-bulk-prompt-embe.md)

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
