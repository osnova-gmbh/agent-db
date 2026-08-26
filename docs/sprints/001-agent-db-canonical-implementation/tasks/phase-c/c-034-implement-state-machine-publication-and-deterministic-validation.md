---
id: C-034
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
  - C-031
  - C-033
unlocks:
  - C-035
  - C-042
  - C-045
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

# C-034: Implement state-machine publication and deterministic validation

**Phase:** C — Long-running coordination  
**Track:** C.2 Proposals, preferences, policies, and state machines  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`C-033`](c-033-create-state-machines-immutable-state-machine-versions-state-machine-sta.md), [`C-031`](c-031-implement-policy-publication-checksum-test-vector-validation-and-signed.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-035`](c-035-implement-the-generic-atomic-transition-command.md), [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md), [`C-045`](c-045-test-policy-conflict-precedence-and-all-state-machine-transition-require.md), [`C-QA-001`](c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md)  
**Canonical source:** `§16.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement state-machine publication and deterministic validation. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1667: ### 16.2 Schema
> L1668:
> L1669: `state_machines` and immutable `state_machine_versions` define:
> L1670:
> L1671: - namespaced identity and version;
> L1672: - subject object types;
> L1673: - initial and terminal states;
> L1674: - state definitions;
> L1675: - allowed transitions;
> L1676: - capability and policy requirements;
> L1677: - deterministic transition guards;
> L1678: - timeout and escalation behavior;
> L1679: - event type emitted for each accepted transition;
> L1680: - checksum, status, and compatibility.
> L1681:
> L1682: `state_machine_bindings` associates a version with a case type, task kind, work
> L1683: kind, action type, schema-change workflow, or tenant-domain object type.
> L1684:
> L1685: Typed rows retain their current state. `state_machine_instances` is used only
> L1686: for module-defined objects that do not already have a dedicated projection
> L1687: table.
> L1688:

## Scope

### In scope

- Implement state-machine publication and deterministic validation.
- The focused validation needed to prove: Unreachable/duplicate states, invalid guards, and missing event types fail publication.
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

1. Read `§16.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Unreachable/duplicate states, invalid guards, and missing event types fail publication.
4. Implement only this behavior: Implement state-machine publication and deterministic validation.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Same-key replay and different-payload conflict.

## Acceptance criteria

- [ ] Unreachable/duplicate states, invalid guards, and missing event types fail publication.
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
