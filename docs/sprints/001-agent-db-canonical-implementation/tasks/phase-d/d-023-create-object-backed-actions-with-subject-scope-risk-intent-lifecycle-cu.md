---
id: D-023
phase: D
stage: 5
executionPhase: D
kind: integration
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - B-002
  - B-019
  - C-036
unlocks:
  - D-024
  - D-028
  - D-064
  - D-067
  - D-CMD-003
  - D-DB-014
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-023: Create object-backed `actions` with subject scope, risk, intent, lifecycle, current attempt, state machine, compensation link, preparer, and version

**Phase:** D — Safe effects, context, and evidence  
**Track:** D.3 External action intent, dispatch, reconciliation, and compensation  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`B-002`](../phase-b/b-002-create-cases-as-an-object-backed-current-projection-with-source-uniquene.md), [`B-019`](../phase-b/b-019-create-object-backed-tasks-with-parent-status-contract-state-machine-pri.md), [`C-036`](../phase-c/c-036-bind-canonical-case-task-work-action-and-governance-lifecycles-to-exact.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-024`](d-024-create-immutable-one-per-action-action-intents.md), [`D-028`](d-028-implement-prepare-action-with-capability-risk-policy-state-input-intent.md), [`D-CMD-003`](d-cmd-003-implement-database-command-prepare-action.md), [`D-DB-014`](d-db-014-implement-canonical-schema-object-action-intents-immutable-provider-tool.md)  
**Canonical source:** `§17.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Create object-backed `actions` with subject scope, risk, intent, lifecycle, current attempt, state machine, compensation link, preparer, and version. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1707: ### 17.1 Action identity
> L1708:
> L1709: An action is a first-class control object representing one intended external
> L1710: effect. `actions` is the mutable lifecycle projection and contains:
> L1711:
> L1712: - ID, tenant, case, task, and subject objects;
> L1713: - namespaced action type and risk class;
> L1714: - immutable intent ID;
> L1715: - status and current action-attempt ID;
> L1716: - exact state-machine version;
> L1717: - optional `compensates_action_id` linking a separately authorized new action;
> L1718: - prepared-by principal/attempt/execution;
> L1719: - version and timestamps.
> L1720:
> L1721: `action_intents` is one immutable record per action and contains:
> L1722:
> L1723: - exact tool version, provider operation, credential/account binding, and action
> L1724: type;
> L1725: - schema-validated intent artifact and canonical hash;
> L1726: - preallocated provider/client request key and idempotency key;
> L1727: - required capability, policy, approval, and separation-of-duty references;
> L1728: - reconciliation, timeout, and compensation policy;
> L1729: - preparer attribution and creation event.
> L1730:
> L1731: Runtime roles cannot update action intent fields. Changing intent creates a new
> L1732: action.
> L1733:
> L1734: `(tenant_id, provider, credential_account_id, provider_operation,
L1735: idempotency_key)` is unique. This scope deduplicates the external effect across
> L1736: different principals and executions, not merely across API retries by one
> L1737: principal.
> L1738:
> L1739: `action_provider_operations` binds the external effect identity to the action,
> L1740: not to one transient attempt:
> L1741:
> L1742: - ID, tenant, action and immutable intent;
> L1743: - provider, credential/account binding, operation, and preallocated
> L1744: request/idempotency key;
> L1745: - nullable provider-issued operation ID, set at most once;
> L1746: - current observed provider state, version, and reconciliation timestamps.
> L1747:
> L1748: Exactly one provider operation exists per action; retries and reconciliation
> L1749: reuse it, while compensation is a new action. A tenant/action/intent-preserving
> L1750: composite foreign key requires the operation to reference that action's
> L1751: immutable intent. Provider, account, operation, request key, and idempotency key
> L1752: are covered by the same composite key, so duplicated columns cannot disagree
> L1753: with the intent.
> L1754:
> L1755: The preallocated identity tuple and every non-null provider-issued identity are
> L1756: unique in their provider/account scope. Dispatch, callback, and reconciliation
> L1757: attempts reference this operation many-to-one.
> L1758:

## Scope

### In scope

- Coordinate and verify: Create object-backed `actions` with subject scope, risk, intent, lifecycle, current attempt, state machine, compensation link, preparer, and version.
- The focused validation needed to prove: Action identity remains separate from work, execution, tool call, and attempt.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.
- Work assigned to a required child ticket listed below.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- Only the integration/orchestration code and aggregate tests not owned by the required leaf tickets.
- A completed leaf-ticket checklist with links to each child artifact and its test evidence.
- No duplicate migration, command, route, focused verification, or canonical state.

## Implementation steps

1. Read `§17.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Treat every required leaf ticket listed below as a hard dependency. Do not reimplement or edit a child-owned schema object, command, HTTP resource, focused test, or evidence record in this ticket.
4. Compare the completed child artifacts with this parent acceptance statement and identify only residual integration/orchestration behavior not already owned by a child.
5. Implement that residual wiring through the established public boundaries without creating duplicate state, direct DML, hand-written contract shapes, or a second scheduler/writer.
6. Add one aggregate test that composes the child artifacts and proves the parent acceptance behavior end to end.
7. If no residual code exists, make this an evidence-only coordination closeout; do not create a redundant implementation change.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Concurrent writer or stale expected-version conflict.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] Action identity remains separate from work, execution, tool call, and attempt.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`D-DB-013`](d-db-013-implement-canonical-schema-object-actions-external-effect-identity-and-c.md)

## Parallelization and file ownership

- Do not start residual integration edits until all required leaf tickets are complete; the leaf tickets themselves may run in parallel according to their dependencies.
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
