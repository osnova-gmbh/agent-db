---
id: A-068
phase: A
stage: 1
executionPhase: A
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
  - A-047
  - A-064
  - A-067
unlocks:
  - A-106
  - G-043
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-068: Implement effective object-access queries without arbitrary graph-reachability grants

**Phase:** A — Executable foundation  
**Track:** A.4 Selective object registry and relationships  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-064`](a-064-create-object-relationship-types-with-direction-inverse-label-allowed-ty.md), [`A-067`](a-067-create-time-bounded-object-access-grants.md), [`A-047`](a-047-create-tenant-memberships-organization-memberships-and-workspace-members.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-FR-005`](a-fr-005-trace-and-prove-fr-005-register-selected-first-class-objects-while-prese.md), [`G-043`](../phase-g/g-043-implement-optional-direct-sql-principal-mapping-to-security-barrier-view.md), [`G-FR-044`](../phase-g/g-fr-044-trace-and-prove-fr-044-enforce-case-object-capability-policy-in-addition.md)  
**Canonical source:** `§§8.4, 23.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement effective object-access queries without arbitrary graph-reachability grants. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L600: ### 8.4 Object relationships
> L601:
> L602: `object_relationship_types` defines namespaced, directed semantics, inverse
> L603: labels, allowed source/target types, cardinality, temporal behavior, and whether
> L604: the relation is structural, observed, inferred, or proposed.
> L605:
> L606: `object_relationships` contains:
> L607:
> L608: - `id`, `tenant_id`;
> L609: - `source_object_id`, `relationship_type_id`, `target_object_id`;
> L610: - `role`, confidence, and provenance event;
> L611: - `valid_from`, `valid_to`;
> L612: - creation and supersession metadata.
> L613:
> L614: Relationships never replace important domain foreign keys. If a relationship is
> L615: structurally required for correctness, the typed domain table must also enforce
> L616: it with a foreign key or command invariant.
> L617:
> L618: Relationship commands and protected constraint triggers enforce same-tenant
> L619: endpoints, allowed source/target object types, temporal overlap, direction, and
> L620: declared cardinality. Proposed or inferred relationships are evidence only and
> L621: can never confer authority.
> L622:
> L623: `object_access_grants` adds explicit, time-bounded read or operation permissions
> L624: for non-case objects. Effective object access combines tenant membership,
> L625: organization/workspace role, object-type policy, relationship-derived authority,
> L626: classification, and explicit grants. Relationship-derived authority must be
> L627: declared by the relationship type; arbitrary graph reachability never grants
> L628: access.
> L629:
> L2719: ### 23.1 Identity and objects
> L2720:
> L2721: - `provision_tenant`, `activate_tenant`, `suspend_tenant`,
> L2722: `restore_tenant`, `replace_default_workspace`, `begin_tenant_deletion`,
> L2723: `complete_tenant_deletion`;
> L2724: - `register_principal`, `transition_principal`;
> L2725: - `register_agent`, `publish_agent_version`, `retire_agent_version`;
> L2726: - `grant_capability`, `revoke_capability`;
> L2727: - `create_organization`, `transition_organization`;
> L2728: - `create_workspace`, `transition_workspace`;
> L2729: - `register_object`, `relate_objects`, `end_object_relationship`;
> L2730: - object and relationship queries filtered by effective access.
> L2731:
> L2732: Tenant commands are platform-administrator commands, never ordinary tenant
> L2733: commands. Provisioning creates the tenant, opaque schema, baseline modules,
> L2734: catalog, grants, and default workspace idempotently before activation.
> L2735: `replace_default_workspace` requires an active same-tenant workspace and
> L2736: atomically changes the pointer. The prior default cannot be deleted while still
> L2737: referenced, and a workspace containing live cases/objects must be migrated or
> L2738: retained. Suspension and deletion stop new claims/dispatch before advancing
> L2739: state; deletion remains subject to legal holds and retention policy.
> L2740:

## Scope

### In scope

- Implement effective object-access queries without arbitrary graph-reachability grants.
- The focused validation needed to prove: Only declared relationship-derived authority contributes and hidden objects do not leak.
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

1. Read `§§8.4, 23.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Only declared relationship-derived authority contributes and hidden objects do not leak.
4. Implement only this behavior: Implement effective object-access queries without arbitrary graph-reachability grants.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.

## Acceptance criteria

- [ ] Only declared relationship-derived authority contributes and hidden objects do not leak.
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
