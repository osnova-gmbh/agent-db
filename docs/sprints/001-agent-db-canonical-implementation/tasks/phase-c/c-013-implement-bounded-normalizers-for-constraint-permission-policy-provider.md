---
id: C-013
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
  - C-011
unlocks:
  - C-042
  - C-047
  - C-048
  - C-QA-001
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-013: Implement bounded normalizers for constraint, permission, policy, provider, validation, deadline, schema, and webhook sources

**Phase:** C — Long-running coordination  
**Track:** C.1 Waits, schedules, signals, and collaboration  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`C-011`](c-011-create-signal-types-and-immutable-signal-type-versions.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md), [`C-047`](c-047-register-wait-communication-decision-attention-and-checkpoint-completion.md), [`C-QA-001`](c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md)  
**Canonical source:** `§14.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement bounded normalizers for constraint, permission, policy, provider, validation, deadline, schema, and webhook sources. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1503: ### 14.2 Signals
> L1504:
> L1505: A signal is structured deterministic feedback or an inbound condition. `signals`
> L1506: contains:
> L1507:
> L1508: - ID, tenant, source, immutable signal-type version, severity;
> L1509: - recoverability: `automatic_retry`, `agent_replan`, `requires_user_input`,
> L1510: `requires_operator`, or `nonrecoverable`;
> L1511: - related objects, case, task, attempt, execution, action, and event;
> L1512: - normalized code and schema-validated details;
> L1513: - source input hash, normalizer/version/configuration digest, and output hash;
> L1514: - status and resolution event;
> L1515: - optional superseded signal;
> L1516: - timestamps.
> L1517:
> L1518: `signal_types` and immutable `signal_type_versions` define namespaced identity,
> L1519: input/output schemas, default severity/recoverability, owning normalizer, and
> L1520: compatibility. Re-normalizing old source evidence creates a new superseding
> L1521: signal; it never reinterprets or mutates the historical signal.
> L1522:
> L1523: Signals do not replace events. The event records that a signal was observed;
> L1524: the signal projection supports routing and resolution.
> L1525:
> L1526: Sources include constraints, permission failures, policy evaluations, provider
> L1527: errors, validation results, deadlines, schema checks, and external webhooks.
> L1528:
> L1529: | Recoverability | Allowed controller response |
> L1530: | --- | --- |
> L1531: | `automatic_retry` | Retry under bounded attempt/backoff policy |
> L1532: | `agent_replan` | Create revised plan/work without repeating unsafe effects |
> L1533: | `requires_user_input` | Create input wait and attention request |
> L1534: | `requires_operator` | Escalate to authorized operator/supervisor |
> L1535: | `nonrecoverable` | Fail affected attempt/task or block case per policy |
> L1536:
> L1537: The controller uses this mapping; agents do not parse raw PostgreSQL/provider
> L1538: error strings to invent recovery behavior.
> L1539:

## Scope

### In scope

- Implement bounded normalizers for constraint, permission, policy, provider, validation, deadline, schema, and webhook sources.
- The focused validation needed to prove: Raw error strings are converted to stable schema-valid codes by pinned versions.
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

1. Read `§14.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Raw error strings are converted to stable schema-valid codes by pinned versions.
4. Implement only this behavior: Implement bounded normalizers for constraint, permission, policy, provider, validation, deadline, schema, and webhook sources.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] Raw error strings are converted to stable schema-valid codes by pinned versions.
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
