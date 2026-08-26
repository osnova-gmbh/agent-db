---
id: D-060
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
  - A-080
  - D-059
unlocks:
  - D-062
  - D-064
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-060: Implement controlled candidate-versus-live comparison and coordinator-only projection replacement

**Phase:** D — Safe effects, context, and evidence
**Track:** D.4 Evaluation, integrity, retention, and Phase D verification
**Kind:** `implementation`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** [`D-059`](d-059-implement-a-versioned-deterministic-case-projection-reducer-that-writes.md), [`A-080`](../phase-a/a-080-implement-the-generic-fenced-maintenance-claims-protocol-with-one-time-t.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-062`](d-062-test-historical-query-projection-rebuild-decision-replay-and-execution-r.md), and is a required member of [`D-064`](d-064-run-and-record-the-phase-d-gate.md).
**Canonical source:** `§26`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement controlled candidate-versus-live comparison and coordinator-only projection replacement. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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

- Implement controlled candidate-versus-live comparison and coordinator-only projection replacement.
- The focused validation needed to prove: Replacement requires a successful comparison, fenced coordinator claim, authorization, and audit event.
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

1. Read `§26` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Replacement requires a successful comparison, fenced coordinator claim, authorization, and audit event.
4. Implement only this behavior: Implement controlled candidate-versus-live comparison and coordinator-only projection replacement.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Stale-token/generation and replacement-worker race.

## Acceptance criteria

- [ ] Replacement requires a successful comparison, fenced coordinator claim, authorization, and audit event.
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
