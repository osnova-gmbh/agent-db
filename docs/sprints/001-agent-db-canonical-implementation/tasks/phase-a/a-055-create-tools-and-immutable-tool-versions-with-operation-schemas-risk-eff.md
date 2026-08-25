# A-055: Create `tools` and immutable `tool_versions` with operation schemas, risk, effect, idempotency, reconciliation, and secret-handle requirements

**Phase:** A — Executable foundation  
**Track:** A.3 Tenants, organizations, workspaces, principals, agents, and tools  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-053`](a-053-create-stable-capabilities-and-scoped-capability-grants.md)  
**Unlocks:** [`A-056`](a-056-create-agent-tool-grants-with-exact-tool-version-scope-validity-quota-po.md), [`A-DB-018`](a-db-018-implement-canonical-schema-object-agent-tool-grants-scoped-versioned-too.md), [`A-FR-004`](a-fr-004-trace-and-prove-fr-004-register-immutable-agent-and-tool-versions.md), [`D-024`](../phase-d/d-024-create-immutable-one-per-action-action-intents.md), [`D-043`](../phase-d/d-043-implement-opaque-credential-account-handles-and-secret-manager-integrati.md), [`D-DB-014`](../phase-d/d-db-014-implement-canonical-schema-object-action-intents-immutable-provider-tool.md)  
**Canonical source:** `§§17.4, 20.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Create `tools` and immutable `tool_versions` with operation schemas, risk, effect, idempotency, reconciliation, and secret-handle requirements. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1868: ### 17.4 Tool and secret handling
> L1869: 
> L1870: `tools`, immutable `tool_versions`, `capabilities`, and `agent_tool_grants`
> L1871: record:
> L1872: 
> L1873: - exact operation manifests and schemas;
> L1874: - risk and side-effect class;
> L1875: - idempotency and reconciliation support;
> L1876: - secret-handle requirements;
> L1877: - policy and approval requirements;
> L1878: - scoped grant, validity, quota, and revocation.
> L1879: 
> L1880: Secrets live in a secret manager or encrypted credential service. AgentDb stores
> L1881: opaque handles and metadata, never ordinary plaintext tool tokens.
> L1882: 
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

- Coordinate and verify: Create `tools` and immutable `tool_versions` with operation schemas, risk, effect, idempotency, reconciliation, and secret-handle requirements.
- The focused validation needed to prove: Published versions are immutable and plaintext secret fields are absent.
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

1. Read `§§17.4, 20.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Same-key replay and different-payload conflict.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] Published versions are immutable and plaintext secret fields are absent.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-DB-016`](a-db-016-implement-canonical-schema-object-tools-tool-identity-and-immutable-mani.md)
- [`A-DB-017`](a-db-017-implement-canonical-schema-object-tool-versions-tool-identity-and-immuta.md)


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
