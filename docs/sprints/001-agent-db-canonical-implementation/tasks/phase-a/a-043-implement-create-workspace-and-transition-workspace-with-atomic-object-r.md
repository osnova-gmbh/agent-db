---
id: A-043
phase: A
stage: 1
executionPhase: A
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
  - A-042
  - A-063
unlocks:
  - A-033
  - A-045
  - A-086
  - A-106
  - A-API-001
  - A-API-002
  - A-API-003
  - A-API-004
  - A-CMD-001
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-043: Implement `create_workspace` and `transition_workspace` with atomic object registration

**Phase:** A — Executable foundation  
**Track:** A.3 Tenants, organizations, workspaces, principals, agents, and tools  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-042`](a-042-create-workspaces-with-policy-retention-classification-versions-and-stat.md), [`A-063`](a-063-enforce-authoritative-workspace-organization-scope-on-objects.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-033`](a-033-implement-idempotent-provision-tenant-through-schema-baseline-modules-ca.md), [`A-045`](a-045-enforce-default-workspace-live-reference-module-compatibility-and-legal.md), [`A-086`](a-086-add-v1-identity-organization-workspace-object-relationship-and-event-res.md), [`A-API-001`](a-api-001-implement-http-resource-v1-tenants.md), [`A-API-002`](a-api-002-implement-http-resource-v1-organizations.md), [`A-API-003`](a-api-003-implement-http-resource-v1-workspaces.md), [`A-API-004`](a-api-004-implement-http-resource-v1-objects.md), [`A-API-005`](a-api-005-implement-http-resource-v1-events.md), [`A-API-006`](a-api-006-implement-http-resource-v1-agents.md), [`A-CMD-001`](a-cmd-001-implement-database-command-provision-tenant.md)  
**Canonical source:** `§§7.3, 8.3, 23.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Implement `create_workspace` and `transition_workspace` with atomic object registration. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L398: ### 7.3 Workspace
> L399:
> L400: A workspace is a collaboration, case, or domain scope inside one tenant. It may
> L401: belong to an organization and may host many cases and business objects.
> L402:
> L403: `workspaces` contains:
> L404:
> L405: - `id uuid`, registered as a first-class control object;
> L406: - `tenant_id`;
> L407: - `key`, `name`;
> L408: - `status`: `active`, `suspended`, `retired`, or `deleted`;
> L409: - exact default policy, retention-profile, and classification-profile versions;
> L410: - settings and audit timestamps.
> L411:
> L412: A tenant may use one default workspace. Workspace boundaries are enforced by
> L413: authorization and indexed keys, not by trusting a request filter.
> L414: The workspace object's `objects.organization_id` is the sole physical owning
> L415: organization value; workspace views expose it through a join.
> L416:
> L417: Workspace transitions are `active → suspended | retired`,
> L418: `suspended → active | retired`, and `retired → active | deleted`; restoration
> L419: revalidates policy and module compatibility. A tenant's default workspace must
> L420: remain active. `transition_workspace` rejects suspension, retirement, or
> L421: deletion of the default unless `replace_default_workspace` atomically installs
> L422: another active same-tenant workspace. Deletion additionally requires no live
> L423: object/case references and no legal hold.
> L424:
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
> L2719: ### 23.1 Identity and objects
> L2720:
> L2721: - `provision_tenant`, `activate_tenant`, `suspend_tenant`,
> L2722: `restore_tenant`, `replace_default_workspace`, `begin_tenant_deletion`,
> L2723: `complete_tenant_deletion`;
> L2724: - `register_principal`, `transition_principal`;
> L3444: - `sync_external_identity`, `accept_entitlement_snapshot`,
> L3445: `accept_quota_policy_snapshot`;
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

- Coordinate and verify: Implement `create_workspace` and `transition_workspace` with atomic object registration.
- The focused validation needed to prove: Only canonical transitions succeed; every accepted transition emits an event and preserves one stable object identity.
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

1. Read `§§7.3, 8.3, 23.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.

## Acceptance criteria

- [ ] Only canonical transitions succeed; every accepted transition emits an event and preserves one stable object identity.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-CMD-017`](a-cmd-017-implement-database-command-create-workspace.md)
- [`A-CMD-018`](a-cmd-018-implement-database-command-transition-workspace.md)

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
