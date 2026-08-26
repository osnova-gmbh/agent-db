---
id: C-DB-014
phase: C
stage: 4
executionPhase: C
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
  - A-058
unlocks:
  - C-048
parent: C-028
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - C-048
resources:
  - migration-sequence:core
  - migration-slot:core/000064
migrationSlot: core/000064
---

# C-DB-014: Implement canonical schema object `preference_bindings`: Preference scope

**Phase:** C — Long-running coordination  
**Track:** Canonical logical schema: §20.8  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-058`](../phase-a/a-058-create-versioned-object-types-with-class-module-storage-natural-key-poli.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-028`](c-028-create-preferences-and-preference-bindings-with-version-scope-priority-v.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§15.2; §20.8`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`C-028`](c-028-create-preferences-and-preference-bindings-with-version-scope-priority-v.md)

## Objective

Implement canonical schema object `preference_bindings`: Preference scope. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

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
> L2369: ### 20.8 Rule and lifecycle tables
> L2370:
> L2371: | Table | Purpose |
> L2372: | --- | --- |
> L2373: | `preferences` | Soft versioned guidance |
> L2374: | `preference_bindings` | Preference scope |
> L2375: | `policies`, `policy_versions` | Stable identity and immutable rules |
> L2376: | `policy_bindings` | Policy scope |
> L2377: | `policy_evaluations` | Reproducible deterministic results |
> L2378: | `classification_profiles`, `classification_profile_versions` | Versioned data-handling rules |
> L2379: | `retention_profiles`, `retention_profile_versions` | Versioned retention/legal-hold rules |
> L2380: | `state_machines`, `state_machine_versions` | Lifecycle definitions |
> L2381: | `state_machine_states` | States per immutable version |
> L2382: | `state_machine_transitions` | Allowed guarded transitions |
> L2383: | `state_machine_bindings` | Subject lifecycle selection |
> L2384: | `state_machine_instances` | Module-defined current projections when needed |
> L2385:

## Scope

### In scope

- Implement canonical schema object `preference_bindings`: Preference scope.
- The focused validation needed to prove: `preference_bindings` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§15.2; §20.8` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `preference_bindings`: Preference scope.
4. Define primary keys, tenant-preserving foreign keys, natural-key uniqueness, status/check constraints, versions, and UTC timestamps required by the cited source.
5. For tenant-scoped rows, add direct `tenant_id`, forced RLS with `USING` and `WITH CHECK`, policy indexes, no-login ownership, and least-privilege grants.
6. Add immutability, compare-and-set, or protected trigger behavior only where the canonical source assigns it to the database.
7. Add migration introspection tests that fail when a required column, key, policy, index, owner, or grant is missing.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] `preference_bindings` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
