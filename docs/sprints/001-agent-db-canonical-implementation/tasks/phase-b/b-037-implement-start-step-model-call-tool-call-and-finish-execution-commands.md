# B-037: Implement start, step, model-call, tool-call, and finish execution commands

**Phase:** B — Cases and shared work  
**Track:** B.2 Tasks, assignments, dependencies, work, and executions  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`B-030`](b-030-implement-a-reusable-current-attempt-fencing-validator-for-every-worker.md)–[`B-031`](b-031-create-object-backed-executions-with-exact-agent-runtime-model-policy-mo.md), [`B-033`](b-033-create-ordered-execution-steps.md)–[`B-036`](b-036-create-execution-event-stream-and-execution-scoped-append-primitive.md)  
**Unlocks:** [`B-067`](b-067-implement-the-python-runtime-adapter-for-claim-execution-recording-heart.md), [`B-071`](b-071-test-task-execution-success-completion-requirements-cancellation-and-reo.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-QA-007`](b-qa-007-verify-task-or-execution-success-does-not-close-a-case.md), [`B-QA-009`](b-qa-009-verify-completion-fails-until-every-deterministic-requirement-passes.md), [`B-QA-010`](b-qa-010-verify-reopen-preserves-and-supersedes-prior-outcome.md), [`D-054`](../phase-d/d-054-test-trace-retrieval-for-exact-agent-model-tool-policy-context-evidence.md), [`D-FR-013`](../phase-d/d-fr-013-trace-and-prove-fr-013-preserve-immutable-model-tool-action-context-evid.md), [`D-QA-009`](../phase-d/d-qa-009-verify-trace-retrieval-identifies-exact-agent-model-tool-policy-context.md)  
**Canonical source:** `§23.5`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Implement start, step, model-call, tool-call, and finish execution commands. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2774: ### 23.5 Execution and context
> L2775: 
> L2776: - `start_execution`, `record_execution_step`, `finish_execution`;
> L2777: - `record_model_call`, `record_tool_call`;
> L2778: - `create_checkpoint`;
> L2779: - `create_context_manifest`, `record_compiled_context`;
> L2780: - authorized artifact/context queries.
> L2781: 

## Scope

### In scope

- Coordinate and verify: Implement start, step, model-call, tool-call, and finish execution commands.
- The focused validation needed to prove: Every worker write is fenced and projection transitions are explained by immutable events.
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

1. Read `§23.5` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Stale-token/generation and replacement-worker race.

## Acceptance criteria

- [ ] Every worker write is fenced and projection transitions are explained by immutable events.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`B-CMD-029`](b-cmd-029-implement-database-command-start-execution.md)
- [`B-CMD-030`](b-cmd-030-implement-database-command-record-execution-step.md)
- [`B-CMD-031`](b-cmd-031-implement-database-command-finish-execution.md)
- [`B-CMD-032`](b-cmd-032-implement-database-command-record-model-call.md)
- [`B-CMD-033`](b-cmd-033-implement-database-command-record-tool-call.md)
- [`B-API-003`](b-api-003-implement-http-resource-v1-executions.md)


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
