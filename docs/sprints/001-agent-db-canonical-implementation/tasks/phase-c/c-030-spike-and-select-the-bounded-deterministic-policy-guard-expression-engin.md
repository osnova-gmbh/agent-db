---
id: C-030
phase: C
stage: 4
executionPhase: C
kind: spike
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - C-029
unlocks:
  - C-031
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

# C-030: Spike and select the bounded deterministic policy/guard expression engine

**Phase:** C — Long-running coordination  
**Track:** C.2 Proposals, preferences, policies, and state machines  
**Kind:** `spike`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`C-029`](c-029-create-stable-policies-immutable-policy-versions-policy-bindings-and-pol.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-031`](c-031-implement-policy-publication-checksum-test-vector-validation-and-signed.md), [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md), [`C-QA-001`](c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md), [`G-066`](../phase-g/g-066-audit-all-implementation-spike-results-and-update-canonical-implementati.md)  
**Canonical source:** `§§15.3, 36.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Spike and select the bounded deterministic policy/guard expression engine. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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
> L3764: 3. Choose the bounded deterministic policy/guard expression engine.

## Scope

### In scope

- Spike and select the bounded deterministic policy/guard expression engine.
- The focused validation needed to prove: Security review proves no arbitrary SQL/code execution and records compatibility/versioning behavior.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- A small executable probe or benchmark using production-representative versions.
- Raw results and a concise decision record with constraints and rejected alternatives.
- Pinned versions/defaults or an explicit blocking result.

## Implementation steps

1. Read `§§15.3, 36.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. State the exact decision question and pass/fail criteria for: Spike and select the bounded deterministic policy/guard expression engine.
4. Build the smallest executable probe using the exact candidate versions and production-relevant permissions/load.
5. Exercise happy path, unsupported behavior, failure/recovery, privilege, and version-drift cases.
6. Capture reproducible commands, environment, raw measurements, and limitations.
7. Record the selected default or a blocking result; update no normative identity or invariant without canonical change control.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.

## Acceptance criteria

- [ ] Security review proves no arbitrary SQL/code execution and records compatibility/versioning behavior.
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
