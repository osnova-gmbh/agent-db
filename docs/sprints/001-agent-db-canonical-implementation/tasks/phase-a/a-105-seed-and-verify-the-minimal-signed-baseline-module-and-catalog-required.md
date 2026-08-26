---
id: A-105
phase: A
stage: 1
executionPhase: A
kind: implementation
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-016
  - A-101
  - A-104
unlocks:
  - A-033
  - A-106
  - A-CMD-001
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources:
  - seed:baseline-module-catalog
migrationSlot: null
---

# A-105: Seed and verify the minimal signed baseline module and catalog required by tenant provisioning

**Phase:** A — Executable foundation  
**Track:** A.6 API and contract baseline  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-016`](a-016-create-all-canonical-database-roles-as-login-or-no-login-roles-exactly-a.md), [`A-101`](a-101-create-tenant-modules-with-exact-installed-version-status-configuration.md), [`A-104`](a-104-create-the-read-only-relationship-catalog-view-over-authoritative-govern.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-033`](a-033-implement-idempotent-provision-tenant-through-schema-baseline-modules-ca.md), [`A-106`](a-106-run-and-record-the-phase-a-gate.md), [`A-CMD-001`](a-cmd-001-implement-database-command-provision-tenant.md)  
**Canonical source:** `§§7.1, 18.2, 23.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Seed and verify the minimal signed baseline module and catalog required by tenant provisioning. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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
> L1928: ### 18.2 Reusable tenant modules
> L1929:
> L1930: A tenant module is a signed, immutable, versioned bundle containing:
> L1931:
> L1932: - SQL migrations and checksums;
> L1933: - object, table, column, relationship, event, signal, state-machine, and policy
> L1934: catalog entries;
> L1935: - command/query functions and OpenAPI adapters;
> L1936: - seed/reference data;
> L1937: - validation and migration tests;
> L1938: - compatibility and retention metadata;
> L1939: - optional context and UI descriptors.
> L1940:
> L1941: The maintained starter library should include:
> L1942:
> L1943: - shared identity, organization, party, contact, and address foundations;
> L1944: - optional product/catalog, order, invoicing/payment, project/deliverable, and
> L1945: shipment/fulfilment modules;
> L1946: - at least one complete case domain such as procurement or service operations.
> L1947:
> L1948: These are reusable installable modules, not one mandatory universal CRM schema.
> L1949: No tenant receives a module it did not explicitly install.
> L1950:
> L2719: ### 23.1 Identity and objects
> L2720:
> L2721: - `provision_tenant`, `activate_tenant`, `suspend_tenant`,
> L2722: `restore_tenant`, `replace_default_workspace`, `begin_tenant_deletion`,
> L2723: `complete_tenant_deletion`;
> L2724: - `register_principal`, `transition_principal`;
> L2725: - `register_agent`, `publish_agent_version`, `retire_agent_version`;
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

- Seed and verify the minimal signed baseline module and catalog required by tenant provisioning.
- The focused validation needed to prove: Repeated seed is idempotent; signature, catalog, grants, and installation checks all pass before provisioning can activate.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- The smallest implementation change that fulfills the objective in the package established by A-001.
- Focused positive, negative, and relevant concurrency/idempotency tests.
- Generated artifacts or documentation only when directly affected.

## Implementation steps

1. Read `§§7.1, 18.2, 23.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Repeated seed is idempotent; signature, catalog, grants, and installation checks all pass before provisioning can activate.
4. Implement only this behavior: Seed and verify the minimal signed baseline module and catalog required by tenant provisioning.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Same-key replay and different-payload conflict.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] Repeated seed is idempotent; signature, catalog, grants, and installation checks all pass before provisioning can activate.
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
