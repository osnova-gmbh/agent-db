# A-056: Create `agent_tool_grants` with exact tool version, scope, validity, quota, policy, and revocation

**Phase:** A — Executable foundation  
**Track:** A.3 Tenants, organizations, workspaces, principals, agents, and tools  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-050`](a-050-create-agents-with-one-immutable-same-tenant-agent-principal-binding.md), [`A-055`](a-055-create-tools-and-immutable-tool-versions-with-operation-schemas-risk-eff.md)  
**Unlocks:** [`B-035`](../phase-b/b-035-create-normalized-tool-calls-with-exact-tool-version-grant-and-artifact.md), [`B-DB-011`](../phase-b/b-db-011-implement-canonical-schema-object-tool-calls-normalized-tool-call-projec.md)  
**Canonical source:** `§17.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Create `agent_tool_grants` with exact tool version, scope, validity, quota, policy, and revocation. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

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

## Scope

### In scope

- Coordinate and verify: Create `agent_tool_grants` with exact tool version, scope, validity, quota, policy, and revocation.
- The focused validation needed to prove: A tool call with a missing, wrong-version, expired, or revoked grant fails.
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

1. Read `§17.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Concurrent writer or stale expected-version conflict.

## Acceptance criteria

- [ ] A tool call with a missing, wrong-version, expired, or revoked grant fails.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-DB-018`](a-db-018-implement-canonical-schema-object-agent-tool-grants-scoped-versioned-too.md)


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
