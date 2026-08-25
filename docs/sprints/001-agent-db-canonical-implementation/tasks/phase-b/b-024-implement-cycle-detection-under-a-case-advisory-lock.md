# B-024: Implement cycle detection under a case advisory lock

**Phase:** B — Cases and shared work  
**Track:** B.2 Tasks, assignments, dependencies, work, and executions  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-023`](b-023-create-typed-task-dependencies-with-deterministic-conditions-and-creatio.md)  
**Unlocks:** [`B-026`](b-026-implement-create-task-add-task-dependency-and-transition-task.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-CMD-008`](b-cmd-008-implement-database-command-create-task.md), [`B-CMD-009`](b-cmd-009-implement-database-command-add-task-dependency.md), [`B-CMD-010`](b-cmd-010-implement-database-command-transition-task.md)  
**Canonical source:** `§§11.2, 21.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Implement cycle detection under a case advisory lock. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1044: ### 11.2 Dependencies
> L1045: 
> L1046: `task_dependencies` records:
> L1047: 
> L1048: - tenant;
> L1049: - task and predecessor task;
> L1050: - dependency type: `success`, `completion`, `artifact`, `approval`, `signal`, or
> L1051:   versioned extension;
> L1052: - optional deterministic condition;
> L1053: - creation event and timestamp.
> L1054: 
> L1055: Self-dependencies and cross-case dependencies are rejected by default. Adding an
> L1056: edge takes a case-scoped advisory lock and rejects cycles. Cross-case
> L1057: dependencies require an explicit relationship type and deadlock-safe policy.
> L1058: 
> L2441: ### 21.2 Optimistic and serialized updates
> L2442: 
> L2443: - Mutable resources use expected `version` compare-and-set.
> L2444: - Case event sequence, task graph changes, and multi-row case transitions take a
> L2445:   transaction-scoped advisory lock keyed by case.
> L2446: - Execution event sequence takes an execution-scoped transaction lock or stream
> L2447:   head compare-and-set.
> L2448: - Attempt settlement locks attempt and work item.
> L2449: - Action dispatch locks action and validates current status.
> L2450: - Organization and task graph updates detect cycles under an appropriate lock.
> L2451: - Schema migration uses tenant/module advisory locks and immutable checksums.
> L2452: 
> L2453: When concurrent commands target one version, one commits and the other receives
> L2454: a structured conflict with the new version. The losing caller rereads and
> L2455: rebases, withdraws, or raises attention. Arbitrary JSON patches are not
> L2456: automatically merged.
> L2457: 
> L2458: Long-running or multi-agent planning uses explicit proposal artifacts:
> L2459: 
> L2460: - `proposals` is the mutable lifecycle envelope with status `draft`,
> L2461:   `submitted`, `revision_requested`, `accepted`, `rejected`, `withdrawn`,
> L2462:   `expired`, or `superseded`, and a current-version pointer;
> L2463: - immutable `proposal_versions` record author, base object/case versions,
> L2464:   affected resources, evidence, expected result, expiry, content hash, and
> L2465:   superseded version;
> L2466: - ordered `proposal_operations` belong to one immutable version and use
> L2467:   cataloged typed command operations rather than arbitrary patches;
> L2468: - a reviewer/supervisor accepts, rejects, requests revision, or selects among
> L2469:   proposals through the same decision and command APIs;
> L2470: - acceptance revalidates every base version, policy, capability, and invariant
> L2471:   in one command and records the exact accepted proposal version;
> L2472: - module-defined branch/merge is permitted only for immutable proposal state,
> L2473:   never by merging live table snapshots or letting a supervisor write around
> L2474:   normal commands.
> L2475: 
> L2476: A revision request never edits a submitted version. The author creates a new
> L2477: version linked to the prior version and resubmits it; accepting/rejecting one
> L2478: version atomically closes competing versions according to the proposal's
> L2479: selection policy.
> L2480: 
> L2481: Supervisors are ordinary authorized principals or agents with explicit roles and
> L2482: capabilities. They have no hidden database authority. Escalation produces an
> L2483: attention item, decision, or handoff and remains fully attributable.
> L2484: 

## Scope

### In scope

- Implement cycle detection under a case advisory lock.
- The focused validation needed to prove: Concurrent edge insertion cannot commit a cycle.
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

1. Read `§§11.2, 21.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Concurrent edge insertion cannot commit a cycle.
4. Implement only this behavior: Implement cycle detection under a case advisory lock.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Concurrent writer or stale expected-version conflict.

## Acceptance criteria

- [ ] Concurrent edge insertion cannot commit a cycle.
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
