---
id: A-063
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
  - A-039
  - A-042
  - A-060
unlocks:
  - A-040
  - A-043
  - A-106
  - A-CMD-015
  - A-CMD-016
  - A-CMD-017
  - A-CMD-018
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-063: Enforce authoritative workspace/organization scope on `objects`

**Phase:** A — Executable foundation  
**Track:** A.4 Selective object registry and relationships  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-039`](a-039-create-organizations-with-same-tenant-parent-hierarchy-effective-dates-a.md), [`A-042`](a-042-create-workspaces-with-policy-retention-classification-versions-and-stat.md), [`A-060`](a-060-create-objects-as-identity-governance-metadata-with-composite-tenant-typ.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-040`](a-040-implement-create-organization-and-transition-organization-with-atomic-ob.md), [`A-043`](a-043-implement-create-workspace-and-transition-workspace-with-atomic-object-r.md), [`A-CMD-015`](a-cmd-015-implement-database-command-create-organization.md), [`A-CMD-016`](a-cmd-016-implement-database-command-transition-organization.md), [`A-CMD-017`](a-cmd-017-implement-database-command-create-workspace.md), [`A-CMD-018`](a-cmd-018-implement-database-command-transition-workspace.md)  
**Canonical source:** `§8.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Enforce authoritative workspace/organization scope on `objects`. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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

## Scope

### In scope

- Enforce authoritative workspace/organization scope on `objects`.
- The focused validation needed to prove: Mismatched workspace organization fails unless an explicit policy permits it; subtype duplicates are read-only.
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

1. Read `§8.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Mismatched workspace organization fails unless an explicit policy permits it; subtype duplicates are read-only.
4. Implement only this behavior: Enforce authoritative workspace/organization scope on `objects`.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.

## Acceptance criteria

- [ ] Mismatched workspace organization fails unless an explicit policy permits it; subtype duplicates are read-only.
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
