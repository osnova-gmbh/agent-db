---
id: B-065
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
  - A-080
  - B-028
  - B-047
unlocks:
  - B-076
  - B-111
  - B-API-004
  - B-CMD-014
  - B-CMD-022
  - B-CMD-023
  - B-QA-015
  - B-QA-019
  - B-QA-021
  - B-QA-022
  - G-050
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-111
resources: []
migrationSlot: null
---

# B-065: Implement missing/duplicate vendor-job reconciliation from semantic dispatch state

**Phase:** B — Cases and shared work  
**Track:** B.3 Pinned queue adapter and shared-work protocol  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-047`](b-047-implement-exact-job-touch-complete-fail-lookup-and-redrive-adapter-opera.md), [`B-028`](b-028-create-queue-dispatches-with-deterministic-transport-uuid-dispatch-numbe.md), [`A-080`](../phase-a/a-080-implement-the-generic-fenced-maintenance-claims-protocol-with-one-time-t.md)
**requiredLeaves:** []
**gateMemberships:** ["B-111"]
**Unlocks:** [`B-066`](b-066-add-v1-tasks-dependencies-work-attempts-and-queue-claim-heartbeat-park-s.md), [`B-076`](b-076-test-expired-coordinator-claim-missing-duplicate-job-reconciliation-dead.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-API-002`](b-api-002-implement-http-resource-v1-tasks.md), [`B-API-004`](b-api-004-implement-http-resource-v1-queue-items.md), [`B-CMD-011`](b-cmd-011-implement-database-command-assign-task.md), [`B-CMD-012`](b-cmd-012-implement-database-command-accept-task-assignment.md), [`B-CMD-013`](b-cmd-013-implement-database-command-release-task-assignment.md), [`B-CMD-014`](b-cmd-014-implement-database-command-create-work-item.md), [`B-CMD-022`](b-cmd-022-implement-database-command-inspect-dead-letters.md), [`B-CMD-023`](b-cmd-023-implement-database-command-authorize-redrive.md), [`B-CMD-024`](b-cmd-024-implement-database-command-create-schedule.md), [`B-CMD-025`](b-cmd-025-implement-database-command-revise-schedule.md), [`B-CMD-026`](b-cmd-026-implement-database-command-disable-schedule.md), [`B-CMD-027`](b-cmd-027-implement-database-command-create-timer.md), [`B-CMD-028`](b-cmd-028-implement-database-command-cancel-timer.md), [`B-QA-015`](b-qa-015-verify-an-expired-worker-is-fenced-from-every-command-not-only-settlemen.md), [`B-QA-019`](b-qa-019-verify-an-expired-coordinator-claim-cannot-acknowledge-a-newer-outbox-ti.md), [`B-QA-020`](b-qa-020-verify-crash-at-every-dispatch-outbox-action-boundary-preserves-durable.md), [`B-QA-021`](b-qa-021-verify-missing-duplicate-vendor-jobs-reconcile-to-semantic-dispatch-stat.md), [`B-QA-022`](b-qa-022-verify-dead-letter-creates-attention-and-does-not-silently-fail-a-case.md), [`B-QA-023`](b-qa-023-verify-restart-of-every-service-reconstructs-the-complete-timeline.md), [`G-050`](../phase-g/g-050-reconcile-in-flight-actions-queue-dispatch-inbox-outbox-object-store-has.md)  
**Canonical source:** `§25.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement missing/duplicate vendor-job reconciliation from semantic dispatch state. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2989: ### 25.3 Recovery matrix
> L2990:
> L2991: | Failure | Required behavior |
> L2992: | --- | --- |
> L2993: | Crash before intent commit | No external action or queue send occurred |
> L2994: | Crash after outbox commit | Coordinator publishes idempotently |
> L2995: | Crash after queue fetch before attempt | Reconcile/expire dispatch; no false active attempt |
> L2996: | Worker loses lease | Replacement may claim; old token is fenced |
> L2997: | External timeout after dispatch | Action becomes `unknown`; reconcile before retry |
> L2998: | Provider callback repeated | Inbox/source ID deduplicates |
> L2999: | Queue job missing | Reconcile from semantic dispatch and redrive safely |
> L3000: | Agent version retired | Case/tasks remain; compatible version resumes |
> L3001: | No runnable work | Explicit wait/attention or invariant signal |
> L3002: | Poison work exhausted | Dead letter plus attention; case policy decides outcome |
> L3003: | Database restart | Recover from durable projections, streams, attempts, and outbox |
> L3004:

## Scope

### In scope

- Implement missing/duplicate vendor-job reconciliation from semantic dispatch state.
- The focused validation needed to prove: Reconciliation safely recreates or completes transport without changing semantic identity.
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

1. Read `§25.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Reconciliation safely recreates or completes transport without changing semantic identity.
4. Implement only this behavior: Implement missing/duplicate vendor-job reconciliation from semantic dispatch state.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Same-key replay and different-payload conflict.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] Reconciliation safely recreates or completes transport without changing semantic identity.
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
