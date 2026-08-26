---
id: C-031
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
  - C-030
unlocks:
  - C-032
  - C-034
  - C-042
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

# C-031: Implement policy publication, checksum, test-vector validation, and signed evaluator registration

**Phase:** C — Long-running coordination  
**Track:** C.2 Proposals, preferences, policies, and state machines  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`C-030`](c-030-spike-and-select-the-bounded-deterministic-policy-guard-expression-engin.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-032`](c-032-implement-deterministic-policy-binding-collection-and-conflict-resolutio.md), [`C-034`](c-034-implement-state-machine-publication-and-deterministic-validation.md), [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md), [`C-QA-001`](c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md)  
**Canonical source:** `§15.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement policy publication, checksum, test-vector validation, and signed evaluator registration. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1606: ### 15.3 Policies and requirements
> L1607:
> L1608: `policy_versions` is immutable and contains:
> L1609:
> L1610: - namespaced policy ID and version;
> L1611: - rule kind and enforcement point;
> L1612: - deterministic expression or signed evaluator reference;
> L1613: - input/output schema;
> L1614: - effect: `allow`, `deny`, `require_approval`, `require_evidence`,
> L1615: `require_compensation`, or `signal`;
> L1616: - tests, checksum, publisher, validity, and status.
> L1617:
> L1618: `policy_bindings` scopes policy versions to tenants, organizations, workspaces,
> L1619: object types, case types, tools, actions, queues, or state machines.
> L1620:
> L1621: `policy_evaluations` records input hashes, result, reasons/codes, evaluator
> L1622: version, related objects/events, and time. Sensitive raw inputs remain artifact
> L1623: references.
> L1624:
> L1625: Policies must use a bounded expression language or signed evaluator. Runtime
> L1626: clients cannot submit arbitrary SQL for privileged execution.
> L1627:

## Scope

### In scope

- Implement policy publication, checksum, test-vector validation, and signed evaluator registration.
- The focused validation needed to prove: Invalid tests/checksum/signature block publication.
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

1. Read `§15.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Invalid tests/checksum/signature block publication.
4. Implement only this behavior: Implement policy publication, checksum, test-vector validation, and signed evaluator registration.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.

## Acceptance criteria

- [ ] Invalid tests/checksum/signature block publication.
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
