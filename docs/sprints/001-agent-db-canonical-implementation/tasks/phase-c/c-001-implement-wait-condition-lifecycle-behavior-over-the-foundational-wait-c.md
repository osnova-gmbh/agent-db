---
id: C-001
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
  - B-080
unlocks:
  - C-002
  - C-010
  - C-047
  - C-048
  - C-CMD-003
  - C-CMD-004
  - C-CMD-005
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-001: Implement wait-condition lifecycle behavior over the foundational `wait_conditions` schema, including kind, predicate, correlation, idempotency, status, and version rules

**Phase:** C — Long-running coordination  
**Track:** C.1 Waits, schedules, signals, and collaboration  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-080`](../phase-b/b-080-create-the-foundational-wait-conditions-schema-required-for-atomic-park.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-002`](c-002-implement-create-wait-satisfy-wait-and-cancel-wait.md), [`C-010`](c-010-prove-parked-waiting-work-retains-no-active-queue-lease-process-model-ca.md), [`C-047`](c-047-register-wait-communication-decision-attention-and-checkpoint-completion.md), [`C-CMD-003`](c-cmd-003-implement-database-command-create-wait.md), [`C-CMD-004`](c-cmd-004-implement-database-command-satisfy-wait.md), [`C-CMD-005`](c-cmd-005-implement-database-command-cancel-wait.md)  
**Canonical source:** `§14.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement wait-condition lifecycle behavior over the foundational `wait_conditions` schema, including kind, predicate, correlation, idempotency, status, and version rules. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1477: ### 14.1 Wait conditions
> L1478:
> L1479: `wait_conditions` contains:
> L1480:
> L1481: - ID, tenant, case, optional task/work;
> L1482: - kind: `time`, `event`, `human`, `external_status`;
> L1483: - status: `pending`, `satisfied`, `expired`, `cancelled`;
> L1484: - due time or schema-validated match predicate;
> L1485: - expected event/signal type and correlation keys;
> L1486: - satisfaction event/decision;
> L1487: - continuation work template and idempotency key;
> L1488: - version and timestamps.
> L1489:
> L1490: No active queue lease, process, or model invocation remains alive during a long
> L1491: wait.
> L1492:
> L1493: Expiry of a human approval wait never means approval. It produces an explicit
> L1494: expired/escalated state and signal/attention item according to policy. Only an
> L1495: authorized decision can satisfy an approval wait.
> L1496:
> L1497: `schedules` defines versioned recurring wakeup policy, timezone, misfire
> L1498: behavior, target template, validity, and deduplication key. `timers` represents
> L1499: one durable due occurrence. The coordinator converts a due timer into one
> L1500: idempotent continuation dispatch; vendor schedules are transport optimization,
> L1501: not the canonical schedule.
> L1502:

## Scope

### In scope

- Implement wait-condition lifecycle behavior over the foundational `wait_conditions` schema, including kind, predicate, correlation, idempotency, status, and version rules.
- The focused validation needed to prove: Predicate data is schema-validated and wait identity is tenant-preserving.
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

1. Read `§14.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Predicate data is schema-validated and wait identity is tenant-preserving.
4. Implement only this behavior: Implement wait-condition lifecycle behavior over the foundational `wait_conditions` schema, including kind, predicate, correlation, idempotency, status, and version rules.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Same-key replay and different-payload conflict.
- [ ] Concurrent writer or stale expected-version conflict.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] Predicate data is schema-validated and wait identity is tenant-preserving.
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
