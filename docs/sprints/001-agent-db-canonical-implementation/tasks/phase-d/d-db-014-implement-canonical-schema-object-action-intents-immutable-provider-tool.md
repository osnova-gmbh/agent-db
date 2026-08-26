---
id: D-DB-014
phase: D
stage: 5
executionPhase: D
kind: schema-leaf
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-055
  - D-003
  - D-023
unlocks:
  - D-064
parent: D-024
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - D-064
resources:
  - migration-sequence:core
  - migration-slot:core/000087
migrationSlot: core/000087
---

# D-DB-014: Implement canonical schema object `action_intents`: Immutable provider/tool intent and safety contract

**Phase:** D — Safe effects, context, and evidence  
**Track:** Canonical logical schema: §20.9  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`D-023`](d-023-create-object-backed-actions-with-subject-scope-risk-intent-lifecycle-cu.md), [`A-055`](../phase-a/a-055-create-tools-and-immutable-tool-versions-with-operation-schemas-risk-eff.md), [`D-003`](d-003-create-object-backed-artifacts-with-immutable-versions-size-uri-hash-sig.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-024`](d-024-create-immutable-one-per-action-action-intents.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§17.1; §20.9`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`D-024`](d-024-create-immutable-one-per-action-action-intents.md)

## Objective

Implement canonical schema object `action_intents`: Immutable provider/tool intent and safety contract. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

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
> L2386: ### 20.9 Action and integration tables
> L2387:
> L2388: | Table | Purpose |
> L2389: | --- | --- |
> L2390: | `actions` | External-effect identity and current lifecycle projection |
> L2391: | `action_intents` | Immutable provider/tool intent and safety contract |
> L2392: | `action_provider_operations` | Stable external-effect/provider identity |
> L2393: | `action_attempts` | Provider dispatch/reconciliation attempts |
> L2394: | `inbox_messages` | Inbound deduplication |
> L2395: | `outbox_messages` | Transactional publication |
> L2396: | `idempotency_records` | API command retry results |
> L2397: | `maintenance_claims` | Fenced bounded coordinator work |
> L2398: | `migration_cutovers` | Per-tenant authoritative-writer and rollback boundary |
> L2399:

## Scope

### In scope

- Implement canonical schema object `action_intents`: Immutable provider/tool intent and safety contract.
- The focused validation needed to prove: `action_intents` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- One forward-only, checksummed migration in the owning database component.
- Focused schema/constraint/RLS/grant tests for the created or changed objects.
- Catalog or schema-inventory updates only when the task explicitly requires them.

## Implementation steps

1. Read `§17.1; §20.9` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `action_intents`: Immutable provider/tool intent and safety contract.
4. Define primary keys, tenant-preserving foreign keys, natural-key uniqueness, status/check constraints, versions, and UTC timestamps required by the cited source.
5. For tenant-scoped rows, add direct `tenant_id`, forced RLS with `USING` and `WITH CHECK`, policy indexes, no-login ownership, and least-privilege grants.
6. Add immutability, compare-and-set, or protected trigger behavior only where the canonical source assigns it to the database.
7. Add migration introspection tests that fail when a required column, key, policy, index, owner, or grant is missing.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] `action_intents` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
