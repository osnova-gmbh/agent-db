---
id: C-045
phase: C
stage: 4
executionPhase: C
kind: test
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - C-032
  - C-033
  - C-034
  - C-035
  - C-036
unlocks:
  - C-048
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-045: Test policy conflict precedence and all state-machine transition requirements

**Phase:** C — Long-running coordination  
**Track:** C.3 Checkpoints, resume, and Phase C verification  
**Kind:** `test`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`C-032`](c-032-implement-deterministic-policy-binding-collection-and-conflict-resolutio.md), [`C-033`](c-033-create-state-machines-immutable-state-machine-versions-state-machine-sta.md), [`C-034`](c-034-implement-state-machine-publication-and-deterministic-validation.md), [`C-035`](c-035-implement-the-generic-atomic-transition-command.md), [`C-036`](c-036-bind-canonical-case-task-work-action-and-governance-lifecycles-to-exact.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-048`](c-048-run-and-record-the-phase-c-gate.md)  
**Canonical source:** `§§15, 16`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Test policy conflict precedence and all state-machine transition requirements. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1572: ## 15. Preferences, objectives, requirements, policies, and invariants
> L1573:
> L1574: ### 15.1 Rule taxonomy
> L1575:
> L1576: | Kind | Meaning | Enforcement |
> L1577: | --- | --- | --- |
> L1578: | Preference | Soft desired behavior | Included in authorized context; never grants authority |
> L1579: | Objective | Outcome to optimize | Evaluated and scored |
> L1580: | Requirement | Condition that must be satisfied | Deterministic validation before governed transition |
> L1581: | Policy | Versioned authorization or governance rule | API/database policy engine |
> L1582: | Invariant | Condition that must always hold | Constraint, trigger, or command function |
> L1583: | Capability | Operation a principal/agent may perform | Grant checked at command time |
> L1584: | Transition guard | Condition permitting a state transition | State-machine command |
> L1585:
> L1586: Prompt instructions must not be used as the only enforcement mechanism for a
> L1587: requirement, policy, invariant, permission, spending limit, approval, data
> L1588: classification, or side-effect rule.
> L1589:
> L1590: ### 15.2 Preferences
> L1591:
> L1592: `preferences` contains:
> L1593:
> L1594: - ID, tenant, namespaced key, version;
> L1595: - scope: tenant, organization, workspace, object, case type, case, task, agent,
> L1596: or communication channel;
> L1597: - natural-language guidance and optional structured parameters;
> L1598: - priority and conflict-resolution rule;
> L1599: - validity interval and provenance;
> L1600: - classification and status.
> L1601:
> L1602: Preferences are selected into context with explicit provenance. They may guide
> L1603: stochastic choices but cannot authorize a tool, suppress a policy, or override
> L1604: canonical state.
> L1605:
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

- Test policy conflict precedence and all state-machine transition requirements.
- The focused validation needed to prove: Broader deny cannot be narrowed silently and forbidden transitions fail closed.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- One focused automated test file or one narrowly scoped case in the owning suite.
- Minimal fixtures that expose the exact positive and negative behavior.
- Recorded test command and result in the task handoff.

## Implementation steps

1. Read `§§15, 16` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Translate this exact statement into one focused test: Broader deny cannot be narrowed silently and forbidden transitions fail closed.
4. Create the smallest valid fixture that proves the positive control before exercising the failure or edge case.
5. Run the behavior through the public command/query/adapter boundary and the least-privileged role named by the specification.
6. Assert durable database state, immutable events/evidence, returned error/result, and absence of forbidden side effects.
7. Where the statement concerns concurrency, crash, retry, fencing, or restart, inject the boundary explicitly and repeat the test deterministically.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.

## Acceptance criteria

- [ ] Broader deny cannot be narrowed silently and forbidden transitions fail closed.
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
