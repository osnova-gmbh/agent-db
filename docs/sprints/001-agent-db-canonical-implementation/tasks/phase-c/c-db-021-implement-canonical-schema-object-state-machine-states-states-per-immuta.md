---
id: C-DB-021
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
  - C-029
unlocks:
  - C-048
parent: C-033
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - C-048
resources:
  - migration-sequence:core
  - migration-slot:core/000071
migrationSlot: core/000071
---

# C-DB-021: Implement canonical schema object `state_machine_states`: States per immutable version

**Phase:** C — Long-running coordination  
**Track:** Canonical logical schema: §20.8  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`C-029`](c-029-create-stable-policies-immutable-policy-versions-policy-bindings-and-pol.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-033`](c-033-create-state-machines-immutable-state-machine-versions-state-machine-sta.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§16.2; §20.8`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`C-033`](c-033-create-state-machines-immutable-state-machine-versions-state-machine-sta.md)

## Objective

Implement canonical schema object `state_machine_states`: States per immutable version. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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

- Implement canonical schema object `state_machine_states`: States per immutable version.
- The focused validation needed to prove: `state_machine_states` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§16.2; §20.8` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `state_machine_states`: States per immutable version.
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
- [ ] Concurrent writer or stale expected-version conflict.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] `state_machine_states` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
