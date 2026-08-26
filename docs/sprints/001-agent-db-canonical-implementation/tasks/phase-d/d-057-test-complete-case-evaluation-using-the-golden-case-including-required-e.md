---
id: D-057
phase: D
stage: 5
executionPhase: D
kind: test
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - B-009
  - C-047
  - D-045
  - D-046
  - D-047
unlocks:
  - D-064
  - F-FR-040
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-057: Test complete-case evaluation using the golden case, including required evidence and unresolved action/attention failures

**Phase:** D — Safe effects, context, and evidence
**Track:** D.4 Evaluation, integrity, retention, and Phase D verification
**Kind:** `test`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** [`B-009`](../phase-c/b-009-implement-deterministic-evaluate-case-completion-with-current-task-owner.md), [`C-047`](../phase-c/c-047-register-wait-communication-decision-attention-and-checkpoint-completion.md), [`D-045`](d-045-implement-record-evaluation-at-component-task-workflow-and-complete-case.md), [`D-046`](d-046-define-the-golden-case-dataset-format-for-state-inputs-documents-tasks-d.md), [`D-047`](d-047-select-and-record-the-first-production-domain-module-then-seed-its-golde.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-064`](d-064-run-and-record-the-phase-d-gate.md)
**Canonical source:** `§§9.6, 19.3`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Test complete-case evaluation using the golden case, including required evidence and unresolved action/attention failures. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L796: ### 9.6 Tasks and completion
> L797:
> L798: A case contains zero or more tasks and may span many agents and systems. Task
> L799: completion contributes evidence to the case completion policy but never closes
> L800: the case automatically.
> L801:
> L802: Completion policy may require:
> L803:
> L804: - required tasks and dependency outcomes;
> L805: - approvals and separation-of-duty checks;
> L806: - required artifacts and validations;
> L807: - evaluations meeting thresholds;
> L808: - no unresolved high-severity attention item;
> L809: - every external action terminal or explicitly reconciled;
> L810: - mandatory communications completed;
> L811: - typed domain invariants satisfied.
> L812:
> L2140: ### 19.3 Evaluations
> L2141:
> L2142: `evaluations` is an evidence object containing:
> L2143:
> L2144: - target object/case/task/execution/action/artifact and exact version;
> L2145: - evaluation type and versioned evaluator;
> L2146: - deterministic and/or model-based method;
> L2147: - criteria, scores, verdict, and confidence;
> L2148: - evidence artifact links;
> L2149: - evaluator agent/model/policy versions;
> L2150: - status, finalization, supersession, and timestamps.
> L2151:
> L2152: Evaluation levels include component, task, workflow, and complete case. Case
> L2153: evaluation is the production outcome measure; a correct model response does not
> L2154: prove that the complete case succeeded.
> L2155:
> L2156: Finalized evaluations are immutable. A reevaluation creates a new record and
> L2157: links the prior version.
> L2158:

## Scope

### In scope

- Test complete-case evaluation using the golden case, including required evidence and unresolved action/attention failures.
- The focused validation needed to prove: Completion and evaluation agree on the full case outcome.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- One focused automated test file or one narrowly scoped case in the owning suite.
- Minimal fixtures that expose the exact positive and negative behavior.
- Recorded test command and result in the task handoff.

## Implementation steps

1. Read `§§9.6, 19.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Translate this exact statement into one focused test: Completion and evaluation agree on the full case outcome.
4. Create the smallest valid fixture that proves the positive control before exercising the failure or edge case.
5. Run the behavior through the public command/query/adapter boundary and the least-privileged role named by the specification.
6. Assert durable database state, immutable events/evidence, returned error/result, and absence of forbidden side effects.
7. Where the statement concerns concurrency, crash, retry, fencing, or restart, inject the boundary explicitly and repeat the test deterministically.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] Completion and evaluation agree on the full case outcome.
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
