# A-DB-012: Implement canonical schema object `agent_versions`: Immutable executable/configuration versions

**Phase:** A — Executable foundation  
**Track:** Canonical logical schema: §20.3  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-050`](a-050-create-agents-with-one-immutable-same-tenant-agent-principal-binding.md)  
**Unlocks:** [`A-051`](a-051-create-immutable-agent-versions-with-semantic-version-digests-contract-m.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§7.5; §20.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`A-051`](a-051-create-immutable-agent-versions-with-semantic-version-digests-contract-m.md)  

## Objective

Implement canonical schema object `agent_versions`: Immutable executable/configuration versions. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L447: ### 7.5 Agents and versions
> L448: 
> L449: `agents` is the stable logical agent identity and contains `id`, `tenant_id`,
> L450: and `principal_id`. `(tenant_id, principal_id)` is unique, and a
> L451: tenant-preserving foreign key binds the agent to exactly one principal whose
> L452: kind is immutably `agent`. Not every principal is an agent, but every agent has
> L453: one principal. Active/suspended/revoked status is checked at every command and
> L454: claim; suspension removes authority without invalidating historical attribution
> L455: or foreign keys.
> L456: 
> L457: `agent_versions` is immutable after publication and records:
> L458: 
> L459: - semantic version;
> L460: - code digest;
> L461: - model/runtime policy references;
> L462: - runtime contract version;
> L463: - manifest and capability requirements;
> L464: - publication and retirement timestamps.
> L465: 
> L466: Executions reference the exact agent version. Replacing an agent version never
> L467: changes historical attribution and never destroys a case.
> L468: 
> L469: `capability_grants` grants a principal or agent a namespaced capability within an
> L470: explicit tenant, organization, workspace, object, case, or tool scope. It
> L471: records grantor, policy version, validity, use/quota limits, delegation policy,
> L472: and revocation. Agent/version manifests declare capability requirements; they
> L473: never confer authority.
> L474: 
> L475: An execution or attempt carrying principal, agent, and agent-version IDs must
> L476: prove through composite foreign keys and command validation that all three
> L477: belong to the same tenant and binding.
> L478: 
> L2271: ### 20.3 Platform and identity tables
> L2272: 
> L2273: | Table | Purpose |
> L2274: | --- | --- |
> L2275a: | `schema_migrations` | Applied migrations and immutable checksums |
> L2275b: | `component_versions` | Component versions and release identity |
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

- Implement canonical schema object `agent_versions`: Immutable executable/configuration versions.
- The focused validation needed to prove: `agent_versions` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§7.5; §20.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `agent_versions`: Immutable executable/configuration versions.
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
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] `agent_versions` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
