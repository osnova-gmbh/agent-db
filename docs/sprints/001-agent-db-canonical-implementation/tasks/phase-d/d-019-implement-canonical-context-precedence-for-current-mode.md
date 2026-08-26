---
id: D-019
phase: D
stage: 5
executionPhase: D
kind: implementation
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - D-015
unlocks:
  - D-022
  - D-056
  - D-064
  - D-API-001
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

# D-019: Implement canonical context precedence for current mode

**Phase:** D — Safe effects, context, and evidence  
**Track:** D.2 Context items, policy resolution, manifests, and compiled snapshots  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`D-015`](d-015-implement-create-context-manifest-with-authorization-selection-ranking-b.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-022`](d-022-add-v1-context-items-manifest-compiled-snapshot-and-authorized-context-a.md), [`D-056`](d-056-test-context-access-classification-precedence-budget-binding-conflict-ov.md), [`D-API-001`](d-api-001-implement-http-resource-v1-context-items.md), [`D-FR-025`](d-fr-025-trace-and-prove-fr-025-record-the-exact-rendered-input-and-hash.md), [`D-QA-024`](d-qa-024-verify-context-selection-respects-access-classification-precedence-and-b.md), [`D-QA-025`](d-qa-025-verify-equal-ranked-conflicting-primary-context-bindings-fail-closed-man.md), [`D-QA-026`](d-qa-026-verify-manifest-item-versions-and-compiled-input-hash-are-reproducible.md), [`D-QA-027`](d-qa-027-verify-historical-and-current-context-are-visibly-distinct.md), [`D-QA-028`](d-qa-028-verify-historical-compilation-pins-exact-resource-versions-and-fails-whe.md), [`D-QA-029`](d-qa-029-verify-summary-hypothesis-cannot-overwrite-canonical-state.md), [`D-QA-030`](d-qa-030-verify-large-data-is-passed-by-authorized-reference-not-bulk-prompt-embe.md)  
**Canonical source:** `§13.6`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement canonical context precedence for current mode. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1416: ### 13.6 Context precedence
> L1417:
> L1418: Default precedence is:
> L1419:
> L1420: 1. current typed domain state and case projection;
> L1421: 2. effective deterministic policies and requirements;
> L1422: 3. current accepted decisions;
> L1423: 4. current authenticated user request or instruction;
> L1424: 5. immutable source evidence;
> L1425: 6. versioned operating instructions;
> L1426: 7. preferences;
> L1427: 8. summaries and conversations;
> L1428: 9. hypotheses.
> L1429:
> L1430: A current user request may ask to change state or supersede a decision, but it is
> L1431: not itself canonical truth and cannot bypass policy. The corresponding command
> L1432: or new decision must be accepted before the projection changes.
> L1433:
> L1434: Historical context mode reconstructs versions valid at a requested time or event
> L1435: sequence. Hybrid mode includes historical evidence plus clearly labeled current
> L1436: policy. The two must never be silently mixed.
> L1437:
> L1438: Every tenant module declares whether and how each resource supports historical
> L1439: versions: immutable row versions, bitemporal rows, event reducer, or snapshot
> L1440: artifacts. Historical reconstruction fails explicitly with
> L1441: `historical_version_unavailable` when an exact requested version cannot be
> L1442: proved; it never substitutes a current mutable row.
> L1443:

## Scope

### In scope

- Implement canonical context precedence for current mode.
- The focused validation needed to prove: Typed state, hard rules, decisions, request, evidence, instructions, preferences, summaries, and hypotheses order exactly as specified.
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

1. Read `§13.6` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Typed state, hard rules, decisions, request, evidence, instructions, preferences, summaries, and hypotheses order exactly as specified.
4. Implement only this behavior: Implement canonical context precedence for current mode.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] Typed state, hard rules, decisions, request, evidence, instructions, preferences, summaries, and hypotheses order exactly as specified.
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
