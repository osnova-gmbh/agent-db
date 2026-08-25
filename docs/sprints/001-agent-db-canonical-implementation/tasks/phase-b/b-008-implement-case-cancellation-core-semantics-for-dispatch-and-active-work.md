# B-008: Implement case cancellation core semantics for dispatch and active work, plus typed extension hooks for later wait/action cancellation handlers

**Phase:** B — Cases and shared work  
**Track:** B.1 Cases, participants, state, and completion  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-007`](b-007-implement-the-canonical-case-status-transition-matrix-with-expected-vers.md)  
**Unlocks:** [`B-018`](b-018-add-v1-cases-participant-transition-state-completion-reopen-and-timeline.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-API-001`](b-api-001-implement-http-resource-v1-cases.md), [`B-CMD-002`](b-cmd-002-implement-database-command-transition-case.md), [`B-CMD-005`](b-cmd-005-implement-database-command-add-case-participant.md), [`B-CMD-006`](b-cmd-006-implement-database-command-remove-case-participant.md), [`B-FR-009`](b-fr-009-trace-and-prove-fr-009-support-explicit-case-completion-cancellation-and.md), [`C-047`](../phase-c/c-047-register-wait-communication-decision-attention-and-checkpoint-completion.md), [`D-063`](../phase-d/d-063-register-action-artifact-evaluation-evidence-and-context-completion-canc.md)  
**Canonical source:** `§9.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Implement case cancellation core semantics for dispatch and active work, plus typed extension hooks for later wait/action cancellation handlers. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L695: ### 9.3 Lifecycle
> L696: 
> L697: ```mermaid
> L698: stateDiagram-v2
> L699:     [*] --> pending
> L700:     pending --> processing
> L701:     processing --> waiting_for_input
> L702:     processing --> waiting_for_approval
> L703:     processing --> retrying
> L704:     retrying --> processing
> L705:     waiting_for_input --> processing
> L706:     waiting_for_approval --> processing
> L707:     processing --> succeeded
> L708:     processing --> failed
> L709:     pending --> cancelled
> L710:     processing --> cancelled
> L711:     waiting_for_input --> cancelled
> L712:     waiting_for_approval --> cancelled
> L713:     retrying --> cancelled
> L714:     failed --> processing: authorized reopen
> L715:     succeeded --> processing: authorized reopen
> L716: ```
> L717: 
> L718: Rules:
> L719: 
> L720: - a case may have no active work while waiting;
> L721: - retrying one attempt does not require the case to be `retrying`;
> L722: - case-level `retrying` is used only when a versioned case policy pauses or
> L723:   reschedules the overall lifecycle for a recoverable systemic condition;
> L724:   ordinary task/work retries remain below the case;
> L725: - terminal tasks, attempts, or executions never imply a terminal case;
> L726: - completion requires an explicit authorized command and a successful
> L727:   deterministic completion-policy evaluation;
> L728: - reopening records actor, reason, prior outcome, and a new event;
> L729: - cancellation stops new dispatch and requests cancellation of active work but
> L730:   does not erase evidence; non-dispatched actions cancel/expire atomically,
> L731:   while possibly dispatched actions enter reconciliation rather than being
> L732:   falsely cancelled;
> L733: - users interact with the case, not with a permanently assigned agent identity.
> L734: 

## Scope

### In scope

- Implement case cancellation core semantics for dispatch and active work, plus typed extension hooks for later wait/action cancellation handlers.
- The focused validation needed to prove: Cancellation stops new dispatch/work, preserves evidence, and invokes only registered deterministic extension handlers.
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

1. Read `§9.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Cancellation stops new dispatch/work, preserves evidence, and invokes only registered deterministic extension handlers.
4. Implement only this behavior: Implement case cancellation core semantics for dispatch and active work, plus typed extension hooks for later wait/action cancellation handlers.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] Cancellation stops new dispatch/work, preserves evidence, and invokes only registered deterministic extension handlers.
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
