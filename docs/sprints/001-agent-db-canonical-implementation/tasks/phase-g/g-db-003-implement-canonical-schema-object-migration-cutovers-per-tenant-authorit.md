# G-DB-003: Implement canonical schema object `migration_cutovers`: Per-tenant authoritative-writer and rollback boundary

**Phase:** G — Hosted migration and hardening  
**Track:** Canonical logical schema: §20.9  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-031`](../phase-a/a-031-create-the-tenants-table-statuses-isolation-profiles-lifecycle-version-s.md)  
**Unlocks:** [`G-013`](g-013-create-migration-cutovers-with-tenant-resource-family-source-target-auth.md), [`G-INV-001`](g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§27.3; §20.9`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`G-013`](g-013-create-migration-cutovers-with-tenant-resource-family-source-target-auth.md)  

## Objective

Implement canonical schema object `migration_cutovers`: Per-tenant authoritative-writer and rollback boundary. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2386: ### 20.9 Action and integration tables
> L2387: 
> L2388: | Table | Purpose |
> L2389: | --- | --- |
> L2390: | `actions` | External-effect identity and current lifecycle projection |
> L2391: | `action_intents` | Immutable provider/tool intent and safety contract |
> L2392: | `action_provider_operations` | Stable external-effect/provider identity |
> L2393: | `action_attempts` | Provider dispatch/reconciliation attempts |
> L2394: | `inbox_messages` | Inbound deduplication |
> L2395: | `outbox_messages` | Transactional publication |
> L2396: | `idempotency_records` | API command retry results |
> L2397: | `maintenance_claims` | Fenced bounded coordinator work |
> L2398: | `migration_cutovers` | Per-tenant authoritative-writer and rollback boundary |
> L2399: 
> L3076: ### 27.3 Hosted dispatch and fan-out migration
> L3077: 
> L3078: If AI Org remains an execution provider, it is an adapter:
> L3079: 
> L3080: - AgentDb work and attempt identity is canonical;
> L3081: - dispatch intent is recorded before the AI Org request;
> L3082: - AI Org request ID is the provider/transport reference;
> L3083: - callback or polling result settles the same attempt idempotently;
> L3084: - AI Org and `pg-boss` share the same attempt/action/idempotency identity.
> L3085: 
> L3086: AI Org and `pg-boss` must never independently retry the same non-idempotent
> L3087: business action. Transport retry cannot create a second action intent.
> L3088: 
> L3089: Legacy scheduled fan-out maps as follows:
> L3090: 
> L3091: - schedule trigger to a durable AgentDb schedule/wakeup policy;
> L3092: - each fan-out item to a task/work item;
> L3093: - parent execution to a coordinating execution or immutable batch artifact;
> L3094: - child execution to a work attempt/execution;
> L3095: - legacy cursor metadata to imported evidence, not future canonical state;
> L3096: - `activeExecutionId`/`leaseExpiresAt` to migration evidence only, then retired.
> L3097: 
> L3098: Cutover stops the legacy fan-out/retry claimant for a tenant before AgentDb
> L3099: dispatch becomes authoritative.
> L3100: 
> L3101: `migration_cutovers` persists, per tenant and resource family, the source and
> L3102: target systems, current authoritative writer, source/target watermarks,
> L3103: validation checksum, cutover event, rollback eligibility, and timestamps.
> L3104: Routing changes compare-and-set this record. No process infers authority from
> L3105: deployment order or a feature flag alone.
> L3106: 

## Scope

### In scope

- Implement canonical schema object `migration_cutovers`: Per-tenant authoritative-writer and rollback boundary.
- The focused validation needed to prove: `migration_cutovers` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§27.3; §20.9` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `migration_cutovers`: Per-tenant authoritative-writer and rollback boundary.
4. Define primary keys, tenant-preserving foreign keys, natural-key uniqueness, status/check constraints, versions, and UTC timestamps required by the cited source.
5. For tenant-scoped rows, add direct `tenant_id`, forced RLS with `USING` and `WITH CHECK`, policy indexes, no-login ownership, and least-privilege grants.
6. Add immutability, compare-and-set, or protected trigger behavior only where the canonical source assigns it to the database.
7. Add migration introspection tests that fail when a required column, key, policy, index, owner, or grant is missing.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] `migration_cutovers` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
