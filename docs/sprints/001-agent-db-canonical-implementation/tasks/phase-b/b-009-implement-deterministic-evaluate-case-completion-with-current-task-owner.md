# B-009: Implement deterministic `evaluate_case_completion` with current task/owner checks and a typed unmet-requirement registry for later phase checks

**Phase:** B — Cases and shared work  
**Track:** B.1 Cases, participants, state, and completion  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`B-006`](b-006-implement-atomic-create-case-including-object-projection-initial-state-c.md)  
**Unlocks:** [`B-010`](b-010-implement-explicit-case-completion-through-the-completion-policy.md), [`B-018`](b-018-add-v1-cases-participant-transition-state-completion-reopen-and-timeline.md), [`B-071`](b-071-test-task-execution-success-completion-requirements-cancellation-and-reo.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-API-001`](b-api-001-implement-http-resource-v1-cases.md), [`B-CMD-002`](b-cmd-002-implement-database-command-transition-case.md), [`B-CMD-005`](b-cmd-005-implement-database-command-add-case-participant.md), [`B-CMD-006`](b-cmd-006-implement-database-command-remove-case-participant.md), [`B-FR-009`](b-fr-009-trace-and-prove-fr-009-support-explicit-case-completion-cancellation-and.md), [`B-QA-007`](b-qa-007-verify-task-or-execution-success-does-not-close-a-case.md), [`B-QA-009`](b-qa-009-verify-completion-fails-until-every-deterministic-requirement-passes.md), [`B-QA-010`](b-qa-010-verify-reopen-preserves-and-supersedes-prior-outcome.md), [`C-047`](../phase-c/c-047-register-wait-communication-decision-attention-and-checkpoint-completion.md), [`D-057`](../phase-d/d-057-test-complete-case-evaluation-using-the-golden-case-including-required-e.md), [`D-063`](../phase-d/d-063-register-action-artifact-evaluation-evidence-and-context-completion-canc.md)  
**Canonical source:** `§9.6`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Implement deterministic `evaluate_case_completion` with current task/owner checks and a typed unmet-requirement registry for later phase checks. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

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

## Scope

### In scope

- Coordinate and verify: Implement deterministic `evaluate_case_completion` with current task/owner checks and a typed unmet-requirement registry for later phase checks.
- The focused validation needed to prove: The result deterministically enumerates current unmet requirements and stable extension IDs without querying nonexistent future-phase tables.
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

1. Read `§9.6` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] The result deterministically enumerates current unmet requirements and stable extension IDs without querying nonexistent future-phase tables.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`B-CMD-004`](b-cmd-004-implement-database-command-evaluate-case-completion.md)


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
