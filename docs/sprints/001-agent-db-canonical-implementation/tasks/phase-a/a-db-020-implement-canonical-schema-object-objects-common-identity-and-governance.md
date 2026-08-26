---
id: A-DB-020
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
  - A-042
  - A-058
unlocks:
  - A-106
parent: A-060
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - A-106
resources:
  - migration-sequence:core
  - migration-slot:core/000021
migrationSlot: core/000021
---

# A-DB-020: Implement canonical schema object `objects`: Common identity and governance envelope

**Phase:** A — Executable foundation  
**Track:** Canonical logical schema: §20.4  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-042`](a-042-create-workspaces-with-policy-retention-classification-versions-and-stat.md), [`A-058`](a-058-create-versioned-object-types-with-class-module-storage-natural-key-poli.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-060`](a-060-create-objects-as-identity-governance-metadata-with-composite-tenant-typ.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§8.3; §20.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`A-060`](a-060-create-objects-as-identity-governance-metadata-with-composite-tenant-typ.md)

## Objective

Implement canonical schema object `objects`: Common identity and governance envelope. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L544: ### 8.3 `objects`
> L545:
> L546: `objects` is identity and governance metadata only:
> L547:
> L548: - `id uuid`;
> L549: - `tenant_id uuid`;
> L550: - `object_type_id uuid`;
> L551: - optional `workspace_id` and `organization_id`;
> L552: - `object_class`;
> L553: - stable display key and optional display name;
> L554: - registration status: `active`, `retired`, `tombstoned`;
> L555: - exact classification-profile and retention-profile versions;
> L556: - typed storage locator from the catalog;
> L557: - `version`, creation, update, and tombstone timestamps.
> L558:
> L559: The typed table owns business state. `objects` must not contain an arbitrary
> L560: `data jsonb` column. The object ID is reused as the primary key of its typed
> L561: table whenever the table is cohosted. The registry has a primary key on `id`
> L562: and unique keys on `(tenant_id, id)` and
> L563: `(tenant_id, id, object_type_id, object_class)` so typed tables can use
> L564: tenant- and type-preserving composite foreign keys.
> L565:
> L566: Example:
> L567:
> L568: `sql
L569: CREATE TABLE tenant_t_ab12cd34.customers (
L570:     id uuid PRIMARY KEY,
L571:     tenant_id uuid NOT NULL,
L572:     object_type_id uuid NOT NULL,
L573:     object_class text NOT NULL DEFAULT 'business'
L574:         CHECK (object_class = 'business'),
L575:     customer_number text NOT NULL,
L576:     legal_name text NOT NULL,
L577:     status text NOT NULL,
L578:     version bigint NOT NULL DEFAULT 1,
L579:     created_at timestamptz NOT NULL,
L580:     updated_at timestamptz NOT NULL,
L581:     FOREIGN KEY (tenant_id, id, object_type_id, object_class)
L582:         REFERENCES core.objects
L583:             (tenant_id, id, object_type_id, object_class),
L584:     UNIQUE (tenant_id, customer_number)
L585: );
L586: `
> L587:
> L588: The module migration fixes or constrains the allowed `object_type_id`.
> L589: Registration and typed-row creation occur through one protected command.
> L590: Protected constraint triggers verify that the object type is global or belongs
> L591: to the same tenant, that its declared storage target matches the typed table,
> L592: and that no second incompatible subtype claims the same object.
> L593:
> L594: `objects` is the authoritative source of an object's workspace and owning
> L595: organization. If both are present, the organization must match the workspace's
> L596: organization or an explicit workspace policy must allow the cross-organization
> L597: scope. Subtype tables and API responses may expose these as read-only joins, not
> L598: independent authorization-bearing columns.
> L599:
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

- Implement canonical schema object `objects`: Common identity and governance envelope.
- The focused validation needed to prove: `objects` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§8.3; §20.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `objects`: Common identity and governance envelope.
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

- [ ] `objects` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
