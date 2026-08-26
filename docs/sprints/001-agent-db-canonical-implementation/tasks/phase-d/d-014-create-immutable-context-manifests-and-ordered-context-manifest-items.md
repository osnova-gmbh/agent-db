---
id: D-014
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
  - D-008
  - D-009
  - D-010
  - D-011
  - D-012
  - D-013
unlocks:
  - D-015
  - D-017
  - D-022
  - D-056
  - D-064
  - D-API-001
  - D-CMD-001
  - D-DB-009
  - D-QA-024
  - D-QA-025
  - D-QA-026
  - D-QA-027
  - D-QA-028
  - D-QA-029
  - D-QA-030
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-014: Create immutable `context_manifests` and ordered `context_manifest_items`

**Phase:** D — Safe effects, context, and evidence  
**Track:** D.2 Context items, policy resolution, manifests, and compiled snapshots  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`D-008`](d-008-create-versioned-context-items-with-authority-class-artifact-reference-h.md), [`D-009`](d-009-create-typed-context-links-to-objects-cases-tasks-artifacts-principals-p.md), [`D-010`](d-010-create-stable-context-policies-and-immutable-context-policy-versions.md), [`D-011`](d-011-create-context-policy-bindings-with-exact-scope-rank-priority-validity-p.md), [`D-012`](d-012-implement-primary-binding-resolution-in-the-canonical-thirteen-rank-orde.md), [`D-013`](d-013-implement-mandatory-overlay-composition.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-015`](d-015-implement-create-context-manifest-with-authorization-selection-ranking-b.md), [`D-017`](d-017-create-immutable-compiled-context-snapshots-with-rendered-artifact-hash.md), [`D-022`](d-022-add-v1-context-items-manifest-compiled-snapshot-and-authorized-context-a.md), [`D-056`](d-056-test-context-access-classification-precedence-budget-binding-conflict-ov.md), [`D-API-001`](d-api-001-implement-http-resource-v1-context-items.md), [`D-CMD-001`](d-cmd-001-implement-database-command-create-context-manifest.md), [`D-DB-009`](d-db-009-implement-canonical-schema-object-compiled-context-snapshots-exact-rende.md), [`D-QA-024`](d-qa-024-verify-context-selection-respects-access-classification-precedence-and-b.md), [`D-QA-025`](d-qa-025-verify-equal-ranked-conflicting-primary-context-bindings-fail-closed-man.md), [`D-QA-026`](d-qa-026-verify-manifest-item-versions-and-compiled-input-hash-are-reproducible.md), [`D-QA-027`](d-qa-027-verify-historical-and-current-context-are-visibly-distinct.md), [`D-QA-028`](d-qa-028-verify-historical-compilation-pins-exact-resource-versions-and-fails-whe.md), [`D-QA-029`](d-qa-029-verify-summary-hypothesis-cannot-overwrite-canonical-state.md), [`D-QA-030`](d-qa-030-verify-large-data-is-passed-by-authorized-reference-not-bulk-prompt-embe.md)  
**Canonical source:** `§13.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Create immutable `context_manifests` and ordered `context_manifest_items`. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1382: ### 13.4 Context manifest
> L1383:
> L1384: A context manifest is an immutable authorized selection:
> L1385:
> L1386: - tenant, case, task, execution, and principal;
> L1387: - complete ordered context-policy/binding version set, resolution hash, and
> L1388: token/byte budget;
> L1389: - ordered item IDs and exact versions;
> L1390: - every referenced resource type/ID, exact version or as-of watermark,
> L1391: valid/recorded time, and content hash;
> L1392: - query/reference descriptors for bounded live retrieval, including required
> L1393: purpose and authorization predicate version;
> L1394: - exclusions and redactions;
> L1395: - manifest hash and creation time.
> L1396:
> L1397: The manifest records **what was authorized and selected**, not final
> L1398: model-specific rendering. It is immutable evidence, not a bearer capability.
> L1399: Every live reference is reauthorized immediately before compilation and again
> L1400: before provider/tool use when the operation crosses a trust boundary.
> L1401:

## Scope

### In scope

- Coordinate and verify: Create immutable `context_manifests` and ordered `context_manifest_items`.
- The focused validation needed to prove: Manifest records complete resolved policy set, exact versions/watermarks, hashes, redactions, exclusions, and budget.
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

1. Read `§13.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

- [ ] Manifest records complete resolved policy set, exact versions/watermarks, hashes, redactions, exclusions, and budget.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`D-DB-007`](d-db-007-implement-canonical-schema-object-context-manifests-immutable-authorized.md)
- [`D-DB-008`](d-db-008-implement-canonical-schema-object-context-manifest-items-ordered-exact-i.md)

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
