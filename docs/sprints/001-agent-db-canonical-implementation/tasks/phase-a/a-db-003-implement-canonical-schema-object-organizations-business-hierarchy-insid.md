---
id: A-DB-003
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
  - A-031
unlocks:
  - A-106
parent: A-039
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - A-106
resources:
  - migration-sequence:core
  - migration-slot:core/000007
migrationSlot: core/000007
---

# A-DB-003: Implement canonical schema object `organizations`: Business hierarchy inside a tenant

**Phase:** A — Executable foundation  
**Track:** Canonical logical schema: §20.3  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-031`](a-031-create-the-tenants-table-statuses-isolation-profiles-lifecycle-version-s.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-039`](a-039-create-organizations-with-same-tenant-parent-hierarchy-effective-dates-a.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§7.2; §20.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`A-039`](a-039-create-organizations-with-same-tenant-parent-hierarchy-effective-dates-a.md)

## Objective

Implement canonical schema object `organizations`: Business hierarchy inside a tenant. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L378: ### 7.2 Organization
> L379:
> L380: An organization is a legal entity, business unit, department, program, or other
> L381: durable organizational scope inside one tenant. It is not the security tenant
> L382: itself, although a simple deployment may have one root organization per tenant.
> L383:
> L384: `organizations` contains:
> L385:
> L386: - `id uuid`, also registered as a first-class business object;
> L387: - `tenant_id`;
> L388: - optional `parent_organization_id`;
> L389: - `kind`: `legal_entity`, `business_unit`, `department`, `program`, or approved
> L390: tenant extension;
> L391: - `name`, `external_ref`, `status`;
> L392: - effective dates and audit timestamps.
> L393:
> L394: Organization hierarchy must remain inside one tenant and must be cycle-free.
> L395: Organization membership can grant scoped authority but never bypass tenant
> L396: isolation.
> L397:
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

- Implement canonical schema object `organizations`: Business hierarchy inside a tenant.
- The focused validation needed to prove: `organizations` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§7.2; §20.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `organizations`: Business hierarchy inside a tenant.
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

- [ ] `organizations` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
