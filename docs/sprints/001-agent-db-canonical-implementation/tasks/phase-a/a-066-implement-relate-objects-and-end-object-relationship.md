---
id: A-066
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
  - A-065
unlocks:
  - A-086
  - A-106
  - A-API-001
  - A-API-002
  - A-API-003
  - A-API-004
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-066: Implement `relate_objects` and `end_object_relationship`

**Phase:** A — Executable foundation  
**Track:** A.4 Selective object registry and relationships  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-065`](a-065-create-append-oriented-temporal-object-relationships.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-086`](a-086-add-v1-identity-organization-workspace-object-relationship-and-event-res.md), [`A-API-001`](a-api-001-implement-http-resource-v1-tenants.md), [`A-API-002`](a-api-002-implement-http-resource-v1-organizations.md), [`A-API-003`](a-api-003-implement-http-resource-v1-workspaces.md), [`A-API-004`](a-api-004-implement-http-resource-v1-objects.md), [`A-API-005`](a-api-005-implement-http-resource-v1-events.md), [`A-API-006`](a-api-006-implement-http-resource-v1-agents.md), [`B-069`](../phase-b/b-069-test-multi-object-case-relationships-and-normalized-authoritative-scope.md), [`B-FR-007`](../phase-b/b-fr-007-trace-and-prove-fr-007-relate-a-case-to-multiple-typed-business-objects.md), [`B-QA-003`](../phase-b/b-qa-003-verify-one-case-links-to-multiple-customers-orders-invoices-and-one-obje.md), [`B-QA-004`](../phase-b/b-qa-004-verify-scope-owner-assignment-reads-have-one-normalized-authoritative-so.md)  
**Canonical source:** `§23.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Implement `relate_objects` and `end_object_relationship`. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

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

- Coordinate and verify: Implement `relate_objects` and `end_object_relationship`.
- The focused validation needed to prove: Commands serialize required cardinality, preserve history, and emit attributed events.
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

1. Read `§23.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

## Acceptance criteria

- [ ] Commands serialize required cardinality, preserve history, and emit attributed events.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-CMD-020`](a-cmd-020-implement-database-command-relate-objects.md)
- [`A-CMD-021`](a-cmd-021-implement-database-command-end-object-relationship.md)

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
