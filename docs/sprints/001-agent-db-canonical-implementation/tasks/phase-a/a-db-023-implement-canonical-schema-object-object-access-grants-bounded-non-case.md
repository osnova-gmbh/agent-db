---
id: A-DB-023
phase: A
stage: 1
executionPhase: A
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
  - A-053
  - A-060
unlocks:
  - A-106
parent: A-067
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - A-106
resources:
  - migration-sequence:core
  - migration-slot:core/000024
migrationSlot: core/000024
---

# A-DB-023: Implement canonical schema object `object_access_grants`: Bounded non-case object access

**Phase:** A — Executable foundation  
**Track:** Canonical logical schema: §20.4  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-060`](a-060-create-objects-as-identity-governance-metadata-with-composite-tenant-typ.md), [`A-053`](a-053-create-stable-capabilities-and-scoped-capability-grants.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-067`](a-067-create-time-bounded-object-access-grants.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§§8.4, 20.4; §20.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`A-067`](a-067-create-time-bounded-object-access-grants.md)

## Objective

Implement canonical schema object `object_access_grants`: Bounded non-case object access. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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
> L2294: ### 20.4 Object and case tables
> L2295:
> L2296: | Table | Purpose |
> L2297: | --- | --- |
> L2298: | `object_types` | Versioned first-class object semantics |
> L2299: | `objects` | Common identity and governance envelope |
> L2300: | `object_relationship_types` | Allowed relationship semantics |
> L2301: | `object_relationships` | Temporal object graph |
> L2302: | `case_types` | Case state/lifecycle/completion contract |
> L2303: | `cases` | Current case projection and stream pointer |
> L2304: | `case_participants` | Normalized actors and roles |
> L2305: | `case_role_permissions` | Versioned role-operation map |
> L2306: | `case_access_grants` | Bounded case/field/evidence access |
> L2307: | `object_access_grants` | Bounded non-case object access |
> L2308: | `case_state_versions` | Immutable case snapshots |
> L2309:

## Scope

### In scope

- Implement canonical schema object `object_access_grants`: Bounded non-case object access.
- The focused validation needed to prove: `object_access_grants` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§§8.4, 20.4; §20.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `object_access_grants`: Bounded non-case object access.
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

- [ ] `object_access_grants` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
