---
id: A-081
phase: A
stage: 1
executionPhase: A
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
  - A-078
  - A-080
unlocks:
  - A-106
  - B-044
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-081: Implement bounded outbox claim, publish, acknowledge, fail, and retry operations

**Phase:** A — Executable foundation  
**Track:** A.5 Immutable event, audit, inbox, outbox, and idempotency foundation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-078`](a-078-create-outbox-messages-with-stable-message-id-destination-payload-artifa.md), [`A-080`](a-080-implement-the-generic-fenced-maintenance-claims-protocol-with-one-time-t.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`B-006`](../phase-b/b-006-implement-atomic-create-case-including-object-projection-initial-state-c.md), [`B-044`](../phase-b/b-044-implement-deterministic-dispatch-creation-plus-outbox-publication-before.md), [`B-CMD-001`](../phase-b/b-cmd-001-implement-database-command-create-case.md)  
**Canonical source:** `§21.6`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement bounded outbox claim, publish, acknowledge, fail, and retry operations. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2527: ### 21.6 Coordinator claim fencing
> L2528:
> L2529: Outbox messages, due timers/waits, stale-action reconciliation, retention work,
> L2530: catalog refresh, and other coordinator batches use the same fenced claim
> L2531: protocol.
> L2532:
> L2533: Claimable rows contain:
> L2534:
> L2535: - claimant service instance;
> L2536: - hashed claim token;
> L2537: - monotonically increasing fencing generation;
> L2538: - claim and lease-expiry timestamps;
> L2539: - attempt count, next retry time, and last error;
> L2540: - current status and mutable version.
> L2541:
> L2542: Bounded claim functions select with `FOR UPDATE SKIP LOCKED`, increment the
> L2543: generation, store the token hash, and return the plaintext token once.
> L2544: `acknowledge`, `fail`, `extend`, and reconciliation commands require the current
> L2545: unexpired token and generation. A delayed coordinator cannot acknowledge,
> L2546: delete, or overwrite work claimed by its replacement.
> L2547:
> L2548: Outbox publication uses a stable message ID/idempotency key. Publication success
> L2549: is acknowledged only after the destination confirms that identity. This protocol
> L2550: also governs timer release, retention deletion, action reconciliation, and
> L2551: projection rebuild batches.
> L2552:

## Scope

### In scope

- Implement bounded outbox claim, publish, acknowledge, fail, and retry operations.
- The focused validation needed to prove: Publication is acknowledged only after destination confirmation of the stable identity.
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

1. Read `§21.6` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Publication is acknowledged only after destination confirmation of the stable identity.
4. Implement only this behavior: Implement bounded outbox claim, publish, acknowledge, fail, and retry operations.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Same-key replay and different-payload conflict.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.

## Acceptance criteria

- [ ] Publication is acknowledged only after destination confirmation of the stable identity.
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
