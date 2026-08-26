---
id: A-086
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
  - A-040
  - A-043
  - A-049
  - A-066
  - A-070
  - A-082
  - B-084
  - B-085
unlocks:
  - A-087
  - A-088
  - A-106
  - G-001
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-086: Add `/v1` identity, organization, workspace, object, relationship, and event resource skeletons wired only to canonical commands/queries

**Phase:** A — Executable foundation  
**Track:** A.6 API and contract baseline  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-040`](a-040-implement-create-organization-and-transition-organization-with-atomic-ob.md), [`A-043`](a-043-implement-create-workspace-and-transition-workspace-with-atomic-object-r.md), [`A-049`](a-049-implement-register-principal-and-transition-principal.md), [`A-066`](a-066-implement-relate-objects-and-end-object-relationship.md), [`A-070`](a-070-create-immutable-events-with-attribution-correlation-causation-payload-c.md), [`A-082`](a-082-create-the-api-command-query-transaction-wrapper-around-authentication-b.md), [`B-084`](../phase-b/b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](../phase-b/b-085-integrate-tenant-installations-deployments-pools-and-workers.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-087`](a-087-generate-the-first-language-neutral-client-and-python-runtime-facing-cli.md), [`A-088`](a-088-implement-api-health-readiness-for-database-schema-extensions-and-comman.md), [`A-091`](a-091-add-the-complete-phase-a-two-tenant-isolation-suite.md), [`G-001`](../phase-g/g-001-complete-v1-resources-for-all-canonical-command-query-families-not-deliv.md)  
**Canonical source:** `§§23.1, 24.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Add `/v1` identity, organization, workspace, object, relationship, and event resource skeletons wired only to canonical commands/queries. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3438: ### 23.1 Identity and objects
> L3439:
> L3440: - `provision_tenant`, `activate_tenant`, `suspend_tenant`,
> L3441: `restore_tenant`, `replace_default_workspace`, `begin_tenant_deletion`,
> L3442: `complete_tenant_deletion`;
> L3443: - `register_principal`, `transition_principal`;
> L3444: - `sync_external_identity`, `accept_entitlement_snapshot`,
> L3445: `accept_quota_policy_snapshot`;
> L3446: - `grant_capability`, `revoke_capability`;
> L3447: - `create_organization`, `transition_organization`;
> L3448: - `create_workspace`, `transition_workspace`;
> L3449: - `register_object`, `relate_objects`, `end_object_relationship`;
> L3450: - object and relationship queries filtered by effective access.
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
> L2845: ### 24.2 Required `/v1` resources
> L2846:
> L2847: - `/v1/tenants` for standalone administration;
> L2848: - `/v1/organizations`;
> L2849: - `/v1/workspaces`;
> L2850: - `/v1/objects` and relationships;
> L2851: - `/v1/cases`, participants, transitions, state, completion, and timeline;
> L2852: - `/v1/tasks`, dependencies, work, attempts, waits, signals, and decisions;
> L2853: - `/v1/events`;
> L2854: - `/v1/executions`, steps, calls, checkpoints, and trace;
> L2855: - `/v1/context/items`, manifests, and compiled snapshots;
> L2856: - `/v1/artifacts`;
> L2857: - `/v1/communications`;
> L2858: - `/v1/actions`;
> L2859: - `/v1/queue/items`, claim, heartbeat, park, settlement, and watermarks;
> L2860: - `/v1/evals` and `/v1/learnings`;
> L2861: - `/v1/catalog`, `/v1/catalog/bundle`, modules, and schema-change requests;
> L2862: - `/v1/agents`, tools, capabilities, policies, and state machines;
> L2863: - `/v1/access-requests` and temporary grants;
> L2864: - `/v1/knowledge/query` and `/v1/experiments` when installed.
> L2865:

## Scope

### In scope

- Coordinate and verify: Add `/v1` identity, organization, workspace, object, relationship, and event resource skeletons wired only to canonical commands/queries.
- The focused validation needed to prove: Routes authenticate, authorize, validate, and never perform general table DML.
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

1. Read `§§23.1, 24.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

- [ ] Routes authenticate, authorize, validate, and never perform general table DML.
- [ ] `/v1/agents` remains only the A-API-006 installation compatibility
      projection and owns no table or write path.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-API-001`](a-api-001-implement-http-resource-v1-tenants.md)
- [`A-API-002`](a-api-002-implement-http-resource-v1-organizations.md)
- [`A-API-003`](a-api-003-implement-http-resource-v1-workspaces.md)
- [`A-API-004`](a-api-004-implement-http-resource-v1-objects.md)
- [`A-API-005`](a-api-005-implement-http-resource-v1-events.md)
- [`A-API-006`](a-api-006-implement-http-resource-v1-agents.md)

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
