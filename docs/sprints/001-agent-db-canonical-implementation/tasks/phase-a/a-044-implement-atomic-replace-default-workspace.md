---
id: A-044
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
unlocks:
  - A-045
  - A-106
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-044: Implement atomic `replace_default_workspace`

**Phase:** A — Executable foundation  
**Track:** A.3 Tenants, organizations, workspaces, principals, agents, and tools  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-042`](a-042-create-workspaces-with-policy-retention-classification-versions-and-stat.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-045`](a-045-enforce-default-workspace-live-reference-module-compatibility-and-legal.md)  
**Canonical source:** `§§7.1, 7.3, 23.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Implement atomic `replace_default_workspace`. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L326: ### 7.1 Tenant
> L327:
> L328: A tenant is the hard isolation, ownership, encryption, retention, quota, and
> L329: administrative boundary.
> L330:
> L331: `tenants` contains:
> L332:
> L333: - `id uuid`;
> L334: - `external_ref text`;
> L335: - `slug text`;
> L336: - `display_name text`;
> L337: - `schema_name name`;
> L338: - `isolation_profile`: `shared_cluster` or `dedicated_database`;
> L339: - `default_workspace_id uuid`;
> L340: - `status`: `provisioning`, `active`, `suspended`, `deleting`, `deleted`;
> L341: - `settings jsonb`;
> L342: - `retention_profile_version_id`;
> L343: - `external_source_revision bigint`;
> L344: - `tombstoned_at`;
> L345: - audit timestamps.
> L346:
> L347: Tenant slugs are not authorization keys. Deletion creates a tombstone before
> L348: physical retention processing. Delayed lifecycle messages cannot resurrect a
> L349: newer suspension or deletion.
> L350:
> L351: `shared_cluster` uses the canonical per-tenant domain schema plus tenant columns,
> L352: forced RLS, and command authorization. `dedicated_database` deploys the same
> L353: logical contracts on an isolated database for regulatory or scale needs; it
> L354: does not change API, event, or module semantics. A tenant cannot be `active`
> L355: without one tenant-preserving default workspace.
> L356:
> L357: A tenant remains `provisioning` until its opaque schema, baseline modules,
> L358: catalog, grants, RLS/security checks, and seed checks complete idempotently.
> L359: Provisioning, suspended, deleting, and deleted tenants cannot claim or execute
> L360: agent work. Only bounded provisioning/recovery commands are allowed before
> L361: activation.
> L362:
> L363: Allowed tenant transitions are:
> L364:
> L365: - `provisioning → active | deleting`;
> L366: - `active → suspended | deleting`;
> L367: - `suspended → active | deleting`;
> L368: - `deleting → deleted`;
> L369: - `deleted → provisioning` only through `restore_tenant`.
> L370:
> L371: Every transition compare-and-sets tenant version and source revision. Restore
> L372: requires an explicitly authorized source revision greater than the tombstone,
> L373: proof that required data is still retained or has been restored, and a complete
> L374: rerun of provisioning checks. If retained data cannot be restored, a new tenant
> L375: identity is provisioned instead. No delayed or equal-revision message can restore
> L376: a suspended/deleted tenant.
> L377:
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

- Coordinate and verify: Implement atomic `replace_default_workspace`.
- The focused validation needed to prove: The replacement must be active and same-tenant; no committed state has an invalid default.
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

1. Read `§§7.1, 7.3, 23.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

## Acceptance criteria

- [ ] The replacement must be active and same-tenant; no committed state has an invalid default.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-CMD-005`](a-cmd-005-implement-database-command-replace-default-workspace.md)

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
