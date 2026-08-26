---
id: A-DB-002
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
  - A-018
  - A-024
unlocks:
  - A-106
parent: A-031
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - A-106
resources:
  - migration-sequence:core
  - migration-slot:core/000006
migrationSlot: core/000006
---

# A-DB-002: Implement canonical schema object `tenants`: Isolation and ownership boundary

**Phase:** A — Executable foundation  
**Track:** Canonical logical schema: §20.3  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-018`](a-018-add-common-sql-domains-helpers-for-uuids-utc-timestamptz-bounded-jsonb-v.md), [`A-024`](a-024-create-a-forced-rls-policy-template-with-both-using-and-with-check.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-031`](a-031-create-the-tenants-table-statuses-isolation-profiles-lifecycle-version-s.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§7.1; §20.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`A-031`](a-031-create-the-tenants-table-statuses-isolation-profiles-lifecycle-version-s.md)

## Objective

Implement canonical schema object `tenants`: Isolation and ownership boundary. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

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
> L2271: ### 20.3 Platform and identity tables
> L2272:
> L2273: | Table | Purpose |
> L2274: | --- | --- |
> L2275: | `schema_migrations`, `component_versions` | Separate migration-history and release-compatibility authorities |
> L2276: | `tenants` | Isolation and ownership boundary |
> L2277: | `organizations` | Business hierarchy inside a tenant |
> L2278: | `workspaces` | Collaboration/domain scopes |
> L2279: | `principals` | Users, agents, and services |
> L2280: | `tenant_memberships` | Tenant role and lifecycle |
> L2281: | `organization_memberships` | Organization-scoped role |
> L2282: | `workspace_memberships` | Workspace-scoped role |
> L2283: | `teams`, `team_memberships` | Group assignment |
> L2284: | `agents` | Stable logical agents |
> L2285: | `agent_versions` | Immutable executable/configuration versions |
> L2286: | `resource_refs` | External-to-canonical identity mapping |
> L2287: | `capabilities` | Namespaced operation capabilities |
> L2288: | `capability_grants` | Scoped principal/agent authority |
> L2289: | `tools`, `tool_versions` | Tool identity and immutable manifests |
> L2290: | `agent_tool_grants` | Scoped, versioned tool authority |
> L2291: | `access_requests` | Purpose-bound requests for additional authority |
> L2292: | `temporary_grants` | Approved expiring least-privilege grants |
> L2293:

## Scope

### In scope

- Implement canonical schema object `tenants`: Isolation and ownership boundary.
- The focused validation needed to prove: `tenants` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§7.1; §20.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `tenants`: Isolation and ownership boundary.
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

- [ ] `tenants` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
