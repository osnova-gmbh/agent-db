# B-020: Create temporal `task_assignments` for principal, agent, team, and capability selectors

**Phase:** B — Cases and shared work  
**Track:** B.2 Tasks, assignments, dependencies, work, and executions  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`B-019`](b-019-create-object-backed-tasks-with-parent-status-contract-state-machine-pri.md), [`A-048`](../phase-a/a-048-create-teams-and-team-memberships-with-tenant-preserving-constraints.md), [`A-053`](../phase-a/a-053-create-stable-capabilities-and-scoped-capability-grants.md)  
**Unlocks:** [`B-021`](b-021-enforce-singular-accountable-assignment-unless-the-task-kind-contract-en.md), [`B-022`](b-022-implement-assign-accept-release-and-atomic-accountable-transfer-commands.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-FR-016`](b-fr-016-trace-and-prove-fr-016-create-tasks-and-cycle-free-dependencies.md), [`G-018`](../phase-g/g-018-map-justified-processed-agents-to-participants-task-assignments.md)  
**Canonical source:** `§11.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Create temporal `task_assignments` for principal, agent, team, and capability selectors. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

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

- Coordinate and verify: Create temporal `task_assignments` for principal, agent, team, and capability selectors.
- The focused validation needed to prove: Assignment type, validity, acceptance, release, and attribution are preserved.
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

1. Read `§11.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

## Acceptance criteria

- [ ] Assignment type, validity, acceptance, release, and attribution are preserved.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`B-DB-013`](b-db-013-implement-canonical-schema-object-task-assignments-normalized-multi-acto.md)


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
