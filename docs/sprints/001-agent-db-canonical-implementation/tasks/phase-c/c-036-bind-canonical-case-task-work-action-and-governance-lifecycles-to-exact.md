---
id: C-036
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
  - B-007
  - B-026
  - C-035
unlocks:
  - C-042
  - C-045
  - C-048
  - C-QA-001
  - D-023
  - D-DB-013
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-036: Bind canonical case, task, work, action, and governance lifecycles to exact machine/policy versions

**Phase:** C — Long-running coordination  
**Track:** C.2 Proposals, preferences, policies, and state machines  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`C-035`](c-035-implement-the-generic-atomic-transition-command.md), [`B-007`](../phase-b/b-007-implement-the-canonical-case-status-transition-matrix-with-expected-vers.md), [`B-026`](../phase-b/b-026-implement-create-task-add-task-dependency-and-transition-task.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md), [`C-045`](c-045-test-policy-conflict-precedence-and-all-state-machine-transition-require.md), [`C-FR-029`](c-fr-029-trace-and-prove-fr-029-enforce-versioned-state-machine-transitions.md), [`C-QA-001`](c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md), [`D-023`](../phase-d/d-023-create-object-backed-actions-with-subject-scope-risk-intent-lifecycle-cu.md), [`D-DB-013`](../phase-d/d-db-013-implement-canonical-schema-object-actions-external-effect-identity-and-c.md)  
**Canonical source:** `§§15.4, 16`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Bind canonical case, task, work, action, and governance lifecycles to exact machine/policy versions. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1628: ### 15.4 Conflict handling
> L1629:
> L1630: Harder rules win over softer rules:
> L1631:
> L1632: 1. invariant;
> L1633: 2. security/capability policy;
> L1634: 3. transition guard and requirement;
> L1635: 4. approved objective;
> L1636: 5. preference.
> L1637:
> L1638: Resolution is deterministic:
> L1639:
> L1640: 1. collect every valid binding for the operation and record its version;
> L1641: 2. apply platform security, tenant isolation, legal hold, and protected-schema
> L1642: rules as non-overridable;
> L1643: 3. within each hard-rule level, any `deny` overrides every ordinary `allow`;
> L1644: 4. union compatible obligations (`require_approval`, `require_evidence`,
> L1645: `require_compensation`) and emit every deduplicated `signal` effect;
> L1646: 5. use scope specificity and versioned priority only to select among conflicting
> L1647: non-security values or an exception path explicitly authorized by the policy
> L1648: being narrowed;
> L1649: 6. fail closed and create attention for any unresolved hard-rule conflict.
> L1650:
> L1651: A narrower allow therefore cannot silently cancel a broader deny. Objectives and
> L1652: preferences are considered only after all hard rules pass.
> L1653:
> L1654: Every governed case, task, work item, action, and module-defined lifecycle
> L1655: records the exact state-machine and policy versions used for accepted
> L1656: transitions.
> L1657:
> L1658: ## 16. State machines
> L1659:
> L1660: ### 16.1 Purpose
> L1661:
> L1662: State machines define the deterministic control envelope, not agent cognition.
> L1663: They state which transitions are legal and which policies, capabilities,
> L1664: evidence, or approvals are required. An agent may choose or propose among allowed
> L1665: actions; it cannot invent a forbidden transition.
> L1666:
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
> L1689: ### 16.3 Transition command
> L1690:
> L1691: Every transition:
> L1692:
> L1693: 1. establishes authenticated tenant/principal/attempt context;
> L1694: 2. locks or compare-and-sets the subject version;
> L1695: 3. loads the pinned state-machine and policy versions;
> L1696: 4. validates source state, capability, guard, evidence, and idempotency;
> L1697: 5. updates the projection;
> L1698: 6. appends the immutable transition event and stream position;
> L1699: 7. creates signals, waits, actions, or outbox entries;
> L1700: 8. commits atomically.
> L1701:
> L1702: General workflow-language design is not required. State machines remain a
> L1703: bounded lifecycle and authorization mechanism.
> L1704:

## Scope

### In scope

- Bind canonical case, task, work, action, and governance lifecycles to exact machine/policy versions.
- The focused validation needed to prove: Every accepted transition records the exact versions used.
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

1. Read `§§15.4, 16` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Every accepted transition records the exact versions used.
4. Implement only this behavior: Bind canonical case, task, work, action, and governance lifecycles to exact machine/policy versions.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] Every accepted transition records the exact versions used.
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
