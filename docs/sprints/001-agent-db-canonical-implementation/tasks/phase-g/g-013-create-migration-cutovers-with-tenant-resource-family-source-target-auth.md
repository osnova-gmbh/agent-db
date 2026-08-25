# G-013: Create `migration_cutovers` with tenant/resource family, source/target, authoritative writer, watermarks, checksum, event, rollback eligibility, and version

**Phase:** G — Hosted migration and hardening  
**Track:** G.2 Hosted identity, historical backfill, fan-out, and cutover  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-031`](../phase-a/a-031-create-the-tenants-table-statuses-isolation-profiles-lifecycle-version-s.md)  
**Unlocks:** [`G-017`](g-017-build-repeatable-legacy-case-backfill-with-default-workspace-provisionin.md), [`G-024`](g-024-implement-ai-org-as-an-execution-provider-adapter-using-canonical-work-a.md), [`G-025`](g-025-map-legacy-schedules-fan-out-items-parents-children-cursors-leases-to-ca.md), [`G-026`](g-026-implement-stop-old-claimant-before-new-dispatch-cutover-ordering.md), [`G-027`](g-027-implement-tenant-resource-family-compare-and-set-writer-cutover.md), [`G-030`](g-030-execute-contract-hardening-foundation-backfill-shadow-per-tenant-cutover.md), [`G-036`](g-036-migrate-any-legacy-factory-schema-as-a-source-compatibility-surface-with.md)  
**Canonical source:** `§27.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Create `migration_cutovers` with tenant/resource family, source/target, authoritative writer, watermarks, checksum, event, rollback eligibility, and version. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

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

- Coordinate and verify: Create `migration_cutovers` with tenant/resource family, source/target, authoritative writer, watermarks, checksum, event, rollback eligibility, and version.
- The focused validation needed to prove: Routing authority is explicit and compare-and-set, not inferred from flags/deploy order.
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

1. Read `§27.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Concurrent writer or stale expected-version conflict.

## Acceptance criteria

- [ ] Routing authority is explicit and compare-and-set, not inferred from flags/deploy order.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`G-DB-003`](g-db-003-implement-canonical-schema-object-migration-cutovers-per-tenant-authorit.md)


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
