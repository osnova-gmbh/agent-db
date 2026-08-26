---
id: D-047
phase: D
stage: 5
executionPhase: D
kind: decision
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - D-046
unlocks:
  - D-057
  - D-064
  - E-023
  - E-035
  - E-DB-001
  - F-015
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources:
  - seed:golden-case
migrationSlot: null
---

# D-047: Select and record the first production domain module, then seed its golden-case set

**Phase:** D — Safe effects, context, and evidence  
**Track:** D.4 Evaluation, integrity, retention, and Phase D verification  
**Kind:** `decision`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`D-046`](d-046-define-the-golden-case-dataset-format-for-state-inputs-documents-tasks-d.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-057`](d-057-test-complete-case-evaluation-using-the-golden-case-including-required-e.md), [`E-023`](../phase-e/e-023-build-one-complete-procurement-or-service-operations-case-module.md), [`E-035`](../phase-e/e-035-create-object-backed-learnings-with-evidence-hypothesis-scope-proposal-p.md), [`E-DB-001`](../phase-e/e-db-001-implement-canonical-schema-object-learnings-governed-improvement-proposa.md), [`F-015`](../phase-f/f-015-run-module-representative-data-and-golden-case-tests-in-validation.md), [`G-066`](../phase-g/g-066-audit-all-implementation-spike-results-and-update-canonical-implementati.md)  
**Canonical source:** `§36.8`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Select and record the first production domain module, then seed its golden-case set. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3769: 8. Select the first production domain module and golden case set.
> L3770:
> L3771: Results update this document's implementation defaults; they do not create
> L3772: parallel specifications.

## Scope

### In scope

- Select and record the first production domain module, then seed its golden-case set.
- The focused validation needed to prove: A decision record names the selected module and criteria; at least one full representative case has reviewable expected intermediate and final outcomes.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- A version-controlled decision record naming the selected production domain module, criteria, evidence, constraints, and rejected candidates.
- A versioned golden-case fixture for that module with expected intermediate states, decisions, actions, evidence, and final outcome.
- A deterministic validation test proving the fixture is complete and machine-readable.

## Implementation steps

1. Read `§36.8` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. State the bounded selection and fixture objective: Select and record the first production domain module, then seed its golden-case set.
4. Define explicit selection criteria covering production value, representative AgentDb behavior, data availability, security/classification, external effects, and testability.
5. Evaluate the available candidate modules against those criteria and record evidence, constraints, and rejected alternatives.
6. Commit a decision record naming one selected module; do not build the full module implementation in this ticket.
7. Seed at least one representative full-case fixture for the selected module with inputs, expected intermediate states, tasks, decisions, actions, evidence, and final outcome.
8. Add deterministic fixture validation and hand off the selected module identity to the dependent module-build ticket.
9. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
10. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] A decision record names the selected module and criteria; at least one full representative case has reviewable expected intermediate and final outcomes.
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
