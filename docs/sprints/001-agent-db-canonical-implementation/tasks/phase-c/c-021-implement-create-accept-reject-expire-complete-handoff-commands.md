---
id: C-021
phase: C
stage: 4
executionPhase: C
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
  - C-020
unlocks:
  - C-041
  - C-042
  - C-048
  - C-API-006
  - C-CMD-009
  - C-CMD-010
  - C-CMD-011
  - C-CMD-020
  - C-CMD-021
  - C-QA-001
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-021: Implement create/accept/reject/expire/complete handoff commands

**Phase:** C — Long-running coordination  
**Track:** C.1 Waits, schedules, signals, and collaboration  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`C-020`](c-020-create-object-backed-handoffs-with-source-destination-scope-evidence-man.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-041`](c-041-apply-the-fencing-validator-to-every-case-task-evidence-execution-wait-h.md), [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md), [`C-QA-001`](c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md)  
**Canonical source:** `§§14.4, 23.6`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement create/accept/reject/expire/complete handoff commands. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1559: ### 14.4 Handoffs
> L1560:
> L1561: A handoff records transfer or delegation of responsibility:
> L1562:
> L1563: - source and destination principal/agent/team/capability;
> L1564: - case, task, work, and object scope;
> L1565: - reason and expected result;
> L1566: - evidence/context manifest;
> L1567: - acceptance, rejection, expiry, and completion events.
> L1568:
> L1569: Direct agent chat may exist as communication history, but durable objects,
> L1570: handoffs, tasks, events, and evidence remain the coordination authority.
> L1571:
> L2782: ### 23.6 Waits and collaboration
> L2783:
> L2784: - `create_wait`, `satisfy_wait`, `cancel_wait`;
> L2785: - `request_attention`, `resolve_attention`;
> L2786: - `record_decision`;
> L2787: - `create_handoff`, `accept_handoff`, `reject_handoff`;
> L2788: - `create_proposal`, `revise_proposal`, `submit_proposal`,
> L2789: `request_proposal_revision`, `accept_proposal`, `reject_proposal`,
> L2790: `withdraw_proposal`;
> L2791: - `record_communication`.
> L2792:

## Scope

### In scope

- Implement create/accept/reject/expire/complete handoff commands.
- The focused validation needed to prove: Every edge validates destination authority and emits an attributed event.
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

1. Read `§§14.4, 23.6` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Every edge validates destination authority and emits an attributed event.
4. Implement only this behavior: Implement create/accept/reject/expire/complete handoff commands.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.

## Acceptance criteria

- [ ] Every edge validates destination authority and emits an attributed event.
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
