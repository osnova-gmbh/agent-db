# B-021: Enforce singular accountable assignment unless the task-kind contract enables plural accountability

**Phase:** B — Cases and shared work  
**Track:** B.2 Tasks, assignments, dependencies, work, and executions  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-020`](b-020-create-temporal-task-assignments-for-principal-agent-team-and-capability.md)  
**Unlocks:** [`B-022`](b-022-implement-assign-accept-release-and-atomic-accountable-transfer-commands.md), [`B-072`](b-072-test-singular-plural-owner-and-accountable-overlap-policies.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-QA-008`](b-qa-008-verify-owner-accountable-overlap-is-rejected-when-the-active-case-task-c.md)  
**Canonical source:** `§11.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Enforce singular accountable assignment unless the task-kind contract enables plural accountability. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1020: ### 11.1 Task
> L1021: 
> L1022: A task is a durable objective or obligation inside a case. `tasks` contains:
> L1023: 
> L1024: - `id`, registered as a control object;
> L1025: - `tenant_id`, `case_id`;
> L1026: - optional parent task;
> L1027: - `kind`, `title`, `description`;
> L1028: - status: `planned`, `blocked`, `ready`, `in_progress`, `waiting`, `succeeded`,
> L1029:   `failed`, `cancelled`;
> L1030: - priority and due time;
> L1031: - input/output contract references;
> L1032: - state-machine version;
> L1033: - mutable-row version and timestamps.
> L1034: 
> L1035: `task_assignments` records one or more accountable, responsible, reviewer, or
> L1036: observer assignments to principals, agents, teams, or capability selectors,
> L1037: with validity, assignment event, acceptance, and release. A task may retain a
> L1038: single current accountable assignment in a read view, but `tasks` contains no
> L1039: independently writable assignment duplicate. The assignment rows are
> L1040: authoritative. Exactly one non-overlapping active `accountable` assignment is
> L1041: allowed unless the task-kind contract explicitly declares plural
> L1042: accountability; transfer occurs atomically under the case lock.
> L1043: 

## Scope

### In scope

- Enforce singular accountable assignment unless the task-kind contract enables plural accountability.
- The focused validation needed to prove: Overlap fails in singular mode and singular projection disappears in plural mode.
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

1. Read `§11.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Overlap fails in singular mode and singular projection disappears in plural mode.
4. Implement only this behavior: Enforce singular accountable assignment unless the task-kind contract enables plural accountability.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Overlap fails in singular mode and singular projection disappears in plural mode.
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
