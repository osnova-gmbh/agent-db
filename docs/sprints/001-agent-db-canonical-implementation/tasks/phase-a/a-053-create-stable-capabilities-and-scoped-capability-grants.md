# A-053: Create stable `capabilities` and scoped `capability_grants`

**Phase:** A — Executable foundation  
**Track:** A.3 Tenants, organizations, workspaces, principals, agents, and tools  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-046`](a-046-create-principals-with-kinds-lifecycle-source-revision-status-tombstone.md)  
**Unlocks:** [`A-054`](a-054-implement-grant-capability-and-revoke-capability.md), [`A-055`](a-055-create-tools-and-immutable-tool-versions-with-operation-schemas-risk-eff.md), [`A-067`](a-067-create-time-bounded-object-access-grants.md), [`A-CMD-013`](a-cmd-013-implement-database-command-grant-capability.md), [`A-CMD-014`](a-cmd-014-implement-database-command-revoke-capability.md), [`A-DB-016`](a-db-016-implement-canonical-schema-object-tools-tool-identity-and-immutable-mani.md), [`A-DB-017`](a-db-017-implement-canonical-schema-object-tool-versions-tool-identity-and-immuta.md), [`A-DB-023`](a-db-023-implement-canonical-schema-object-object-access-grants-bounded-non-case.md), [`B-015`](../phase-b/b-015-create-versioned-case-role-permissions-and-scoped-case-access-grants.md), [`B-020`](../phase-b/b-020-create-temporal-task-assignments-for-principal-agent-team-and-capability.md), [`B-DB-004`](../phase-b/b-db-004-implement-canonical-schema-object-case-role-permissions-versioned-role-o.md), [`B-DB-005`](../phase-b/b-db-005-implement-canonical-schema-object-case-access-grants-bounded-case-field.md), [`B-DB-013`](../phase-b/b-db-013-implement-canonical-schema-object-task-assignments-normalized-multi-acto.md), [`C-029`](../phase-c/c-029-create-stable-policies-immutable-policy-versions-policy-bindings-and-pol.md), [`C-DB-015`](../phase-c/c-db-015-implement-canonical-schema-object-policies-stable-identity-and-immutable.md), [`C-DB-016`](../phase-c/c-db-016-implement-canonical-schema-object-policy-versions-stable-identity-and-im.md), [`C-DB-017`](../phase-c/c-db-017-implement-canonical-schema-object-policy-bindings-policy-scope.md), [`C-DB-018`](../phase-c/c-db-018-implement-canonical-schema-object-policy-evaluations-reproducible-determ.md), [`G-041`](../phase-g/g-041-create-access-requests-and-object-backed-temporary-grants.md), [`G-DB-001`](../phase-g/g-db-001-implement-canonical-schema-object-access-requests-purpose-bound-requests.md), [`G-DB-002`](../phase-g/g-db-002-implement-canonical-schema-object-temporary-grants-approved-expiring-lea.md)  
**Canonical source:** `§§7.5, 20.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Create stable `capabilities` and scoped `capability_grants`. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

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

- Coordinate and verify: Create stable `capabilities` and scoped `capability_grants`.
- The focused validation needed to prove: Scope, validity, quota, delegation, policy, and revocation are represented and tenant-preserving.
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

1. Read `§§7.5, 20.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

- [ ] Scope, validity, quota, delegation, policy, and revocation are represented and tenant-preserving.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-DB-014`](a-db-014-implement-canonical-schema-object-capabilities-namespaced-operation-capa.md)
- [`A-DB-015`](a-db-015-implement-canonical-schema-object-capability-grants-scoped-principal-age.md)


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
