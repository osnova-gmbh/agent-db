---
id: A-024
phase: A
stage: 1
executionPhase: A
kind: schema
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-023
unlocks:
  - A-025
  - A-029
  - A-031
  - A-077
  - A-078
  - A-079
  - A-092
  - A-106
  - A-DB-001
  - A-DB-002
  - A-DB-035
  - A-DB-036
  - A-DB-037
  - B-078
  - B-DB-021
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources:
  - migration-sequence:core
  - migration-slot:core/000003
migrationSlot: core/000003
---

# A-024: Create a forced-RLS policy template with both `USING` and `WITH CHECK`

**Phase:** A — Executable foundation  
**Track:** A.2 Request context and reusable security primitives  
**Kind:** `schema`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-023`](a-023-create-leak-safe-request-context-helper-functions-for-rls-policies.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-025`](a-025-add-a-migration-assertion-that-every-shared-tenant-table-has-direct-tena.md), [`A-029`](a-029-add-a-tenant-negative-database-test-harness-that-runs-every-query-and-co.md), [`A-031`](a-031-create-the-tenants-table-statuses-isolation-profiles-lifecycle-version-s.md), [`A-077`](a-077-create-inbox-messages-with-source-identity-payload-commitment-processing.md), [`A-078`](a-078-create-outbox-messages-with-stable-message-id-destination-payload-artifa.md), [`A-079`](a-079-create-idempotency-records-keyed-by-tenant-principal-operation-and-key.md), [`A-092`](a-092-implement-explicit-read-policies-for-platform-global-catalog-rows-and-te.md), [`A-DB-002`](a-db-002-implement-canonical-schema-object-tenants-isolation-and-ownership-bounda.md), [`A-DB-035`](a-db-035-implement-canonical-schema-object-inbox-messages-inbound-deduplication.md), [`A-DB-036`](a-db-036-implement-canonical-schema-object-outbox-messages-transactional-publicat.md), [`A-DB-037`](a-db-037-implement-canonical-schema-object-idempotency-records-api-command-retry.md), [`B-078`](../phase-b/b-078-create-queue-watermarks-as-tenant-scoped-optimistic-cursors-with-stable.md), [`B-DB-021`](../phase-b/b-db-021-implement-canonical-schema-object-queue-watermarks-tenant-scoped-optimis.md)  
**Canonical source:** `§22.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Create a forced-RLS policy template with both `USING` and `WITH CHECK`. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2593: ### 22.3 RLS
> L2594:
> L2595: Every shared tenant table:
> L2596:
> L2597: - stores `tenant_id` directly;
> L2598: - enables and forces RLS;
> L2599: - has both `USING` and `WITH CHECK`;
> L2600: - uses indexed direct columns and leak-safe context helpers;
> L2601: - is owned by a no-login owner;
> L2602: - remains protected even from ordinary application table grants.
> L2603:
> L2604: Cross-tenant maintenance occurs only through bounded security-definer functions
> L2605: that claim limited batches, return minimal fields, and write audit events.
> L2606:
> L2607: Platform-global catalog rows use `tenant_id IS NULL`, are writable only by
> L2608: signed platform/module migration roles, and are exposed through explicit
> L2609: read policies. Tenant-created catalog rows remain tenant-scoped. A nullable
> L2610: catalog tenant key is never copied to operational tables.
> L2611:

## Scope

### In scope

- Create a forced-RLS policy template with both `USING` and `WITH CHECK`.
- The focused validation needed to prove: A sample tenant table denies cross-tenant select, insert, update, delete, and existence inference.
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

1. Read `§22.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Create a forced-RLS policy template with both `USING` and `WITH CHECK`.
4. Define primary keys, tenant-preserving foreign keys, natural-key uniqueness, status/check constraints, versions, and UTC timestamps required by the cited source.
5. For tenant-scoped rows, add direct `tenant_id`, forced RLS with `USING` and `WITH CHECK`, policy indexes, no-login ownership, and least-privilege grants.
6. Add immutability, compare-and-set, or protected trigger behavior only where the canonical source assigns it to the database.
7. Add migration introspection tests that fail when a required column, key, policy, index, owner, or grant is missing.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.

## Acceptance criteria

- [ ] A sample tenant table denies cross-tenant select, insert, update, delete, and existence inference.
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
