---
id: G-029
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
  - G-027
unlocks:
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

# G-029: Enforce post-semantic-cutover forward-fix/full-AgentDb-restore boundary

**Phase:** G — Hosted migration and hardening  
**Track:** G.2 Hosted identity, historical backfill, fan-out, and cutover  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`G-027`](g-027-implement-tenant-resource-family-compare-and-set-writer-cutover.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-030`](g-030-execute-contract-hardening-foundation-backfill-shadow-per-tenant-cutover.md), [`G-058`](g-058-run-migration-backfill-fan-out-independent-retry-shadow-divergence-and-s.md), [`G-QA-021`](g-qa-021-verify-backfill-preserves-external-ids-counts-natural-keys-timestamps-an.md), [`G-QA-022`](g-qa-022-verify-legacy-fan-out-maps-schedule-items-parent-children-cursor-to-the.md), [`G-QA-023`](g-qa-023-verify-ai-org-and-pg-boss-cannot-create-independent-retries-for-one-non.md), [`G-QA-024`](g-qa-024-verify-shadow-comparison-finds-deliberate-divergence.md), [`G-QA-025`](g-qa-025-verify-cutover-has-one-writer.md)  
**Canonical source:** `§27.6`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Enforce post-semantic-cutover forward-fix/full-AgentDb-restore boundary. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3145: ### 27.6 Cutover and rollback boundary
> L3146:
> L3147: Migration uses:
> L3148:
> L3149: 1. contract fixtures and current-system hardening;
> L3150: 2. AgentDb foundation;
> L3151: 3. backfill and read-only shadow validation;
> L3152: 4. tenant-by-tenant command cutover;
> L3153: 5. tenant module rollout;
> L3154: 6. legacy worker/write retirement.
> L3155:
> L3156: Before semantic cutover, routing may revert and shadow data may be rebuilt.
> L3157: After AgentDb-only operations such as multi-object events, case reopen, action
> L3158: reconciliation, or governed schema evolution, the legacy model is lossy.
> L3159: Recovery is forward fix or complete AgentDb restore, not a false backward
> L3160: projection.
> L3161:

## Scope

### In scope

- Enforce post-semantic-cutover forward-fix/full-AgentDb-restore boundary.
- The focused validation needed to prove: Multi-object/reopen/reconciliation/governance operations disable false legacy rollback.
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

1. Read `§27.6` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Multi-object/reopen/reconciliation/governance operations disable false legacy rollback.
4. Implement only this behavior: Enforce post-semantic-cutover forward-fix/full-AgentDb-restore boundary.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] Multi-object/reopen/reconciliation/governance operations disable false legacy rollback.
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
