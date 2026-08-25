# B-QA-020: Verify: Crash at every dispatch/outbox/action boundary preserves durable recovery evidence and never blindly redispatches a non-idempotent effect. Where the provider offers neither idempotency nor status lookup, the action remains `unknown`/requires attention rather than claiming automatic convergence

**Phase:** B — Cases and shared work  
**Track:** Canonical acceptance: 33.5 Queue and recovery tests  
**Kind:** `acceptance-test`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-080`](../phase-a/a-080-implement-the-generic-fenced-maintenance-claims-protocol-with-one-time-t.md), [`B-063`](b-063-implement-dead-letter-inspection-and-attention-creation.md), [`B-065`](b-065-implement-missing-duplicate-vendor-job-reconciliation-from-semantic-disp.md)  
**Unlocks:** [`B-076`](b-076-test-expired-coordinator-claim-missing-duplicate-job-reconciliation-dead.md)  
**Canonical source:** `§33.5`; canonical lines 3531–3534  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`B-076`](b-076-test-expired-coordinator-claim-missing-duplicate-job-reconciliation-dead.md)  

## Objective

Verify: Crash at every dispatch/outbox/action boundary preserves durable recovery evidence and never blindly redispatches a non-idempotent effect. Where the provider offers neither idempotency nor status lookup, the action remains `unknown`/requires attention rather than claiming automatic convergence. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3531: - Crash at every dispatch/outbox/action boundary preserves durable recovery
> L3532:   evidence and never blindly redispatches a non-idempotent effect. Where the
> L3533:   provider offers neither idempotency nor status lookup, the action remains
> L3534:   `unknown`/requires attention rather than claiming automatic convergence.

## Scope

### In scope

- Verify: Crash at every dispatch/outbox/action boundary preserves durable recovery evidence and never blindly redispatches a non-idempotent effect. Where the provider offers neither idempotency nor status lookup, the action remains `unknown`/requires attention rather than claiming automatic convergence.
- The focused validation needed to prove: Crash at every dispatch/outbox/action boundary preserves durable recovery evidence and never blindly redispatches a non-idempotent effect. Where the provider offers neither idempotency nor status lookup, the action remains `unknown`/requires attention rather than claiming automatic convergence.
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

1. Read `§33.5` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Translate this exact statement into one focused test: Crash at every dispatch/outbox/action boundary preserves durable recovery evidence and never blindly redispatches a non-idempotent effect. Where the provider offers neither idempotency nor status lookup, the action remains `unknown`/requires attention rather than claiming automatic convergence.
4. Create the smallest valid fixture that proves the positive control before exercising the failure or edge case.
5. Run the behavior through the public command/query/adapter boundary and the least-privileged role named by the specification.
6. Assert durable database state, immutable events/evidence, returned error/result, and absence of forbidden side effects.
7. Where the statement concerns concurrency, crash, retry, fencing, or restart, inject the boundary explicitly and repeat the test deterministically.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Exact canonical assertion: Crash at every dispatch/outbox/action boundary preserves durable recovery evidence and never blindly redispatches a non-idempotent effect. Where the provider offers neither idempotency nor status lookup, the action remains `unknown`/requires attention rather than claiming automatic convergence.
- [ ] A control fixture proving the test harness can observe the relevant state, error, event, or side effect.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Same-key replay and different-payload conflict.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] Crash at every dispatch/outbox/action boundary preserves durable recovery evidence and never blindly redispatches a non-idempotent effect. Where the provider offers neither idempotency nor status lookup, the action remains `unknown`/requires attention rather than claiming automatic convergence.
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
