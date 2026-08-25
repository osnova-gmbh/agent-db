# A-051: Create immutable `agent_versions` with semantic version, digests, contract, manifest, capability requirements, and lifecycle

**Phase:** A — Executable foundation  
**Track:** A.3 Tenants, organizations, workspaces, principals, agents, and tools  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-050`](a-050-create-agents-with-one-immutable-same-tenant-agent-principal-binding.md)  
**Unlocks:** [`A-052`](a-052-implement-register-agent-publish-agent-version-and-retire-agent-version.md), [`A-CMD-010`](a-cmd-010-implement-database-command-register-agent.md), [`A-CMD-011`](a-cmd-011-implement-database-command-publish-agent-version.md), [`A-CMD-012`](a-cmd-012-implement-database-command-retire-agent-version.md), [`A-FR-004`](a-fr-004-trace-and-prove-fr-004-register-immutable-agent-and-tool-versions.md), [`B-031`](../phase-b/b-031-create-object-backed-executions-with-exact-agent-runtime-model-policy-mo.md), [`B-DB-018`](../phase-b/b-db-018-implement-canonical-schema-object-executions-agent-loop-run-projection.md), [`D-044`](../phase-d/d-044-create-object-backed-evaluations-with-exact-target-version-evaluator-cri.md), [`D-DB-012`](../phase-d/d-db-012-implement-canonical-schema-object-evaluations-versioned-evidence-based-a.md)  
**Canonical source:** `§7.5`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Create immutable `agent_versions` with semantic version, digests, contract, manifest, capability requirements, and lifecycle. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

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

## Scope

### In scope

- Coordinate and verify: Create immutable `agent_versions` with semantic version, digests, contract, manifest, capability requirements, and lifecycle.
- The focused validation needed to prove: Published fields cannot mutate and retirement preserves historical references.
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

1. Read `§7.5` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Concurrent writer or stale expected-version conflict.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Published fields cannot mutate and retirement preserves historical references.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-DB-012`](a-db-012-implement-canonical-schema-object-agent-versions-immutable-executable-co.md)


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
