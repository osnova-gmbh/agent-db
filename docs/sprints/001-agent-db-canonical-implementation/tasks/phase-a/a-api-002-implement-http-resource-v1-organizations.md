---
id: A-API-002
phase: A
stage: 1
executionPhase: A
kind: api-resource
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-040
  - A-043
  - A-049
  - A-066
  - A-070
  - A-082
  - A-084
unlocks:
  - A-106
parent: A-086
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - A-106
resources:
  - contract:json-schema
  - contract:openapi
migrationSlot: null
---

# A-API-002: Implement HTTP resource `/v1/organizations`

**Phase:** A — Executable foundation  
**Track:** Required HTTP /v1 resources  
**Kind:** `api-resource`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-040`](a-040-implement-create-organization-and-transition-organization-with-atomic-ob.md), [`A-043`](a-043-implement-create-workspace-and-transition-workspace-with-atomic-object-r.md), [`A-049`](a-049-implement-register-principal-and-transition-principal.md), [`A-066`](a-066-implement-relate-objects-and-end-object-relationship.md), [`A-070`](a-070-create-immutable-events-with-attribution-correlation-causation-payload-c.md), [`A-082`](a-082-create-the-api-command-query-transaction-wrapper-around-authentication-b.md); [`A-084`](a-084-define-sdk-owned-json-schema-generation-and-generated-committed-openapi.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-086`](a-086-add-v1-identity-organization-workspace-object-relationship-and-event-res.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§§23.1, 24.2; §24.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`A-086`](a-086-add-v1-identity-organization-workspace-object-relationship-and-event-res.md)

## Objective

Implement HTTP resource `/v1/organizations`. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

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

- Implement HTTP resource `/v1/organizations`.
- The focused validation needed to prove: `/v1/organizations` is represented in generated OpenAPI and SDK fixtures, authenticates and authorizes through transaction-local context, invokes only canonical commands/queries, applies effective-access filtering, and returns stable versioned errors.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- Source model or route implementation in the package established by A-001.
- Regenerated committed OpenAPI/JSON Schema/client fixtures affected by this task.
- Focused contract and authorization tests.

## Implementation steps

1. Read `§§23.1, 24.2; §24.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Open the committed generated OpenAPI and enumerate every operation whose path belongs to: Implement HTTP resource `/v1/organizations`.
4. If the generated contract does not define an exact method, request/response schema, headers, status codes, or errors, stop and complete the owning contract-definition ticket; do not invent an unversioned interface here.
5. Map each generated operation to one canonical command/query and record that mapping in the focused contract test.
6. Implement authentication, transaction-local context, effective-access filtering, idempotency headers for mutations, keyset pagination for collections, and stable error translation.
7. Regenerate OpenAPI/SDK fixtures from their source and reject any unrelated contract drift.
8. Add one positive operation fixture and authorization/not-found/version/idempotency negative fixtures for every generated operation under this resource.
9. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
10. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] `/v1/organizations` is represented in generated OpenAPI and SDK fixtures, authenticates and authorizes through transaction-local context, invokes only canonical commands/queries, applies effective-access filtering, and returns stable versioned errors.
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
