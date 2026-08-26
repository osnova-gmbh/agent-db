---
id: D-QA-019
phase: D
stage: 5
executionPhase: D
kind: acceptance-test
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - D-028
  - D-029
  - D-030
  - D-031
  - D-032
  - D-033
  - D-034
  - D-035
  - D-036
  - D-037
  - D-038
  - D-039
  - D-040
  - D-041
  - D-042
  - D-043
unlocks:
  - D-064
  - G-070
parent: D-055
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-QA-019: Verify: A delayed provider callback racing a current reconciliation attempt converges under the action/provider-operation lock without losing evidence or accepting two outcomes

**Phase:** D — Safe effects, context, and evidence  
**Track:** Canonical acceptance: 33.6 Action tests  
**Kind:** `acceptance-test`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`D-028`](d-028-implement-prepare-action-with-capability-risk-policy-state-input-intent.md), [`D-029`](d-029-implement-approval-rejection-with-separation-of-duty-and-expiry.md), [`D-030`](d-030-implement-begin-action-attempt-with-full-revalidation-fenced-token-curre.md), [`D-031`](d-031-implement-provider-dispatch-through-exact-tool-account-binding-and-artif.md), [`D-032`](d-032-implement-record-action-result-for-success-and-proved-failure.md), [`D-033`](d-033-implement-mark-action-unknown-after-possible-dispatch.md), [`D-034`](d-034-implement-begin-action-reconciliation-with-its-own-fenced-attempt.md), [`D-035`](d-035-implement-reconcile-action-for-applied-success-applied-failure-not-appli.md), [`D-036`](d-036-implement-retry-after-proved-not-applied-using-a-new-attempt-and-the-sam.md), [`D-037`](d-037-implement-signed-provider-callback-ingestion-through-inbox-and-unique-pr.md), [`D-038`](d-038-implement-deterministic-callback-versus-reconciliation-precedence.md), [`D-039`](d-039-implement-cancel-action-for-pre-dispatch-states-only.md), [`D-040`](d-040-implement-prepare-compensation-as-a-separately-authorized-new-action.md), [`D-041`](d-041-implement-compensation-supersession-and-original-action-projection-trans.md), [`D-042`](d-042-add-v1-actions-prepare-approve-reject-attempt-result-unknown-reconcile-c.md), [`D-043`](d-043-implement-opaque-credential-account-handles-and-secret-manager-integrati.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-055`](d-055-test-every-action-safety-scenario-intent-first-duplicate-effect-approval.md)  
**Canonical source:** `§33.6`; canonical lines 3554–3556  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`D-055`](d-055-test-every-action-safety-scenario-intent-first-duplicate-effect-approval.md)

## Objective

Verify: A delayed provider callback racing a current reconciliation attempt converges under the action/provider-operation lock without losing evidence or accepting two outcomes. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3554: - A delayed provider callback racing a current reconciliation attempt converges
> L3555: under the action/provider-operation lock without losing evidence or accepting
> L3556: two outcomes.

## Scope

### In scope

- Verify: A delayed provider callback racing a current reconciliation attempt converges under the action/provider-operation lock without losing evidence or accepting two outcomes.
- The focused validation needed to prove: A delayed provider callback racing a current reconciliation attempt converges under the action/provider-operation lock without losing evidence or accepting two outcomes.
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

1. Read `§33.6` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Translate this exact statement into one focused test: A delayed provider callback racing a current reconciliation attempt converges under the action/provider-operation lock without losing evidence or accepting two outcomes.
4. Create the smallest valid fixture that proves the positive control before exercising the failure or edge case.
5. Run the behavior through the public command/query/adapter boundary and the least-privileged role named by the specification.
6. Assert durable database state, immutable events/evidence, returned error/result, and absence of forbidden side effects.
7. Where the statement concerns concurrency, crash, retry, fencing, or restart, inject the boundary explicitly and repeat the test deterministically.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Exact canonical assertion: A delayed provider callback racing a current reconciliation attempt converges under the action/provider-operation lock without losing evidence or accepting two outcomes.
- [ ] A control fixture proving the test harness can observe the relevant state, error, event, or side effect.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Concurrent writer or stale expected-version conflict.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] A delayed provider callback racing a current reconciliation attempt converges under the action/provider-operation lock without losing evidence or accepting two outcomes.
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
