---
id: G-027
phase: G
stage: 7
executionPhase: G
kind: implementation
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - B-DB-025
  - G-022
  - G-026
unlocks:
  - G-028
  - G-029
  - G-030
  - G-058
  - G-072
  - G-QA-021
  - G-QA-022
  - G-QA-023
  - G-QA-024
  - G-QA-025
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-027: Implement tenant/resource-family compare-and-set writer cutover

**Phase:** G — Hosted migration and hardening  
**Track:** G.2 Hosted identity, historical backfill, fan-out, and cutover  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-DB-025`](../phase-b/b-db-025-implement-accepted-entitlement-and-quota-policy-snapshots.md), [`G-022`](g-022-implement-source-target-count-natural-key-timestamp-external-id-and-hash.md), [`G-026`](g-026-implement-stop-old-claimant-before-new-dispatch-cutover-ordering.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-028`](g-028-implement-pre-semantic-cutover-rollback-and-shadow-rebuild.md), [`G-029`](g-029-enforce-post-semantic-cutover-forward-fix-full-agentdb-restore-boundary.md), [`G-030`](g-030-execute-contract-hardening-foundation-backfill-shadow-per-tenant-cutover.md), [`G-058`](g-058-run-migration-backfill-fan-out-independent-retry-shadow-divergence-and-s.md), [`G-QA-021`](g-qa-021-verify-backfill-preserves-external-ids-counts-natural-keys-timestamps-an.md), [`G-QA-022`](g-qa-022-verify-legacy-fan-out-maps-schedule-items-parent-children-cursor-to-the.md), [`G-QA-023`](g-qa-023-verify-ai-org-and-pg-boss-cannot-create-independent-retries-for-one-non.md), [`G-QA-024`](g-qa-024-verify-shadow-comparison-finds-deliberate-divergence.md), [`G-QA-025`](g-qa-025-verify-cutover-has-one-writer.md)  
**Canonical source:** `§§27.1, 27.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement tenant/resource-family compare-and-set writer cutover. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3032: ### 27.1 Coexistence
> L3033:
> L3034: During hosted migration one PostgreSQL installation may contain:
> L3035:
> L3036: - `public`: legacy Cogit SaaS tables;
> L3037: - `core`: canonical AgentDb platform;
> L3038: - `pgboss`: internal queue transport;
> L3039: - `tenant_<opaque>`: governed tenant domain schema;
> L3040: - isolated scratch/derived schemas.
> L3041:
> L3042: There is exactly one authoritative writer for each resource at every phase.
> L3043: Best-effort dual writes are prohibited.
> L3044:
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

- Implement tenant/resource-family compare-and-set writer cutover.
- The focused validation needed to prove: Exactly one writer exists at every transition.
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

1. Read `§§27.1, 27.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Exactly one writer exists at every transition.
4. Implement only this behavior: Implement tenant/resource-family compare-and-set writer cutover.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Concurrent writer or stale expected-version conflict.

## Acceptance criteria

- [ ] Exactly one writer exists at every transition.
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
