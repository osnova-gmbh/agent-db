---
id: B-064
phase: B
stage: 3
executionPhase: B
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
  - B-044
  - B-063
unlocks:
  - B-111
  - B-API-004
  - B-CMD-014
  - B-CMD-022
  - B-CMD-023
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-111
resources: []
migrationSlot: null
---

# B-064: Implement policy-authorized redrive using a new semantic dispatch and stable work identity

**Phase:** B — Cases and shared work  
**Track:** B.3 Pinned queue adapter and shared-work protocol  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-063`](b-063-implement-dead-letter-inspection-and-attention-creation.md), [`B-044`](b-044-implement-deterministic-dispatch-creation-plus-outbox-publication-before.md)
**requiredLeaves:** []
**gateMemberships:** ["B-111"]
**Unlocks:** [`B-066`](b-066-add-v1-tasks-dependencies-work-attempts-and-queue-claim-heartbeat-park-s.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-API-002`](b-api-002-implement-http-resource-v1-tasks.md), [`B-API-004`](b-api-004-implement-http-resource-v1-queue-items.md), [`B-CMD-011`](b-cmd-011-implement-database-command-assign-task.md), [`B-CMD-012`](b-cmd-012-implement-database-command-accept-task-assignment.md), [`B-CMD-013`](b-cmd-013-implement-database-command-release-task-assignment.md), [`B-CMD-014`](b-cmd-014-implement-database-command-create-work-item.md), [`B-CMD-022`](b-cmd-022-implement-database-command-inspect-dead-letters.md), [`B-CMD-023`](b-cmd-023-implement-database-command-authorize-redrive.md), [`B-CMD-024`](b-cmd-024-implement-database-command-create-schedule.md), [`B-CMD-025`](b-cmd-025-implement-database-command-revise-schedule.md), [`B-CMD-026`](b-cmd-026-implement-database-command-disable-schedule.md), [`B-CMD-027`](b-cmd-027-implement-database-command-create-timer.md), [`B-CMD-028`](b-cmd-028-implement-database-command-cancel-timer.md)  
**Canonical source:** `§23.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement policy-authorized redrive using a new semantic dispatch and stable work identity. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2763: ### 23.4 Tasks and work
> L2764:
> L2765: - `create_task`, `add_task_dependency`, `transition_task`;
> L2766: - `assign_task`, `accept_task_assignment`, `release_task_assignment`;
> L2767: - `create_work_item`, `dispatch_work`;
> L2768: - `claim_work`, `heartbeat_attempt`, `park_attempt`;
> L2769: - `complete_attempt`, `fail_attempt`, `cancel_work`;
> L2770: - `inspect_dead_letters`, `authorize_redrive`;
> L2771: - `create_schedule`, `revise_schedule`, `disable_schedule`;
> L2772: - `create_timer`, `cancel_timer`.
> L2773:

## Scope

### In scope

- Implement policy-authorized redrive using a new semantic dispatch and stable work identity.
- The focused validation needed to prove: Redrive cannot exceed semantic attempt policy or create a second action intent.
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

1. Read `§23.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Redrive cannot exceed semantic attempt policy or create a second action intent.
4. Implement only this behavior: Implement policy-authorized redrive using a new semantic dispatch and stable work identity.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] Redrive cannot exceed semantic attempt policy or create a second action intent.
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
