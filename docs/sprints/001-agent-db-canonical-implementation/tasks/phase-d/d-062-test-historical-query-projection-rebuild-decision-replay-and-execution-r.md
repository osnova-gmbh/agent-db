---
id: D-062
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
  - C-040
  - D-058
  - D-059
  - D-060
  - D-061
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

# D-062: Test historical query, projection rebuild, decision replay, and execution resume as four distinct operations

**Phase:** D — Safe effects, context, and evidence
**Track:** D.4 Evaluation, integrity, retention, and Phase D verification
**Kind:** `test`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** [`C-040`](../phase-c/c-040-implement-safe-resume-orchestration-from-checkpoint-and-current-canonica.md), [`D-058`](d-058-implement-authorized-historical-queries-by-event-sequence-or-time-withou.md), [`D-059`](d-059-implement-a-versioned-deterministic-case-projection-reducer-that-writes.md), [`D-060`](d-060-implement-controlled-candidate-versus-live-comparison-and-coordinator-on.md), [`D-061`](d-061-implement-decision-replay-against-recorded-inputs-as-a-new-experiment-ev.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** Required member of [`D-064`](d-064-run-and-record-the-phase-d-gate.md).
**Canonical source:** `§26`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Test historical query, projection rebuild, decision replay, and execution resume as four distinct operations. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3005: ## 26. Replay, projection rebuild, and historical analysis
> L3006:
> L3007: There are four different operations:
> L3008:
> L3009: 1. **Historical query:** read events/evidence as of a sequence or time.
> L3010: 2. **Projection rebuild:** deterministically recompute a current read model.
> L3011: 3. **Decision replay:** reevaluate logic against recorded inputs without
> L3012: committing external effects.
> L3013: 4. **Execution resume:** create new work from a checkpoint and current truth.
> L3014:
> L3015: They must not be conflated.
> L3016:
> L3017: Case projection rebuild:
> L3018:
> L3019: - reads immutable case stream positions in sequence;
> L3020: - applies a versioned deterministic reducer;
> L3021: - verifies snapshot and stream hashes;
> L3022: - writes to an isolated candidate projection;
> L3023: - compares with the live projection;
> L3024: - replaces only through a controlled coordinator command;
> L3025: - never dispatches historical work or actions.
> L3026:
> L3027: Historical model experimentation writes a new experiment/evaluation record. It
> L3028: does not rewrite historical events, decisions, or outcomes.
> L3029:

## Scope

### In scope

- Test historical query, projection rebuild, decision replay, and execution resume as four distinct operations.
- The focused validation needed to prove: None of the four paths replays a historical queue dispatch or external action.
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

1. Read `§26` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Translate this exact statement into one focused test: None of the four paths replays a historical queue dispatch or external action.
4. Create the smallest valid fixture that proves the positive control before exercising the failure or edge case.
5. Run the behavior through the public command/query/adapter boundary and the least-privileged role named by the specification.
6. Assert durable database state, immutable events/evidence, returned error/result, and absence of forbidden side effects.
7. Where the statement concerns concurrency, crash, retry, fencing, or restart, inject the boundary explicitly and repeat the test deterministically.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] None of the four paths replays a historical queue dispatch or external action.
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
