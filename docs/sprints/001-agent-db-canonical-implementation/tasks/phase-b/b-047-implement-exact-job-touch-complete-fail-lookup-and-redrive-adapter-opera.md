# B-047: Implement exact-job touch, complete, fail, lookup, and redrive adapter operations

**Phase:** B — Cases and shared work  
**Track:** B.3 Pinned queue adapter and shared-work protocol  
**Kind:** `adapter`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-039`](b-039-pin-the-exact-passing-pg-boss-release-and-lock-its-dependency.md), [`B-041`](b-041-grant-least-privilege-queue-operations-to-queue-api-and-coordinator-role.md)  
**Unlocks:** [`B-050`](b-050-implement-pre-attempt-dispositions-for-already-settled-cancelled-dead-an.md), [`B-052`](b-052-implement-claimant-specific-denial-with-safe-release-or-one-committed-de.md), [`B-056`](b-056-implement-heartbeat-attempt-with-transport-touch-followed-by-locked-doma.md), [`B-059`](b-059-implement-parked-job-redelivery-as-already-parked.md), [`B-061`](b-061-implement-settled-job-redelivery-as-already-settled.md), [`B-063`](b-063-implement-dead-letter-inspection-and-attention-creation.md), [`B-065`](b-065-implement-missing-duplicate-vendor-job-reconciliation-from-semantic-disp.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-CMD-017`](b-cmd-017-implement-database-command-heartbeat-attempt.md)  
**Canonical source:** `§25.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Implement exact-job touch, complete, fail, lookup, and redrive adapter operations. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2959: ### 25.1 Transport boundary
> L2960: 
> L2961: AgentDb uses a current, exactly pinned `pg-boss` release only after verifying:
> L2962: 
> L2963: - caller-supplied deterministic job IDs;
> L2964: - manual fetch;
> L2965: - heartbeat/touch;
> L2966: - complete/fail;
> L2967: - dead-letter and redrive;
> L2968: - job lookup and reconciliation;
> L2969: - least-privilege grants;
> L2970: - migration behavior.
> L2971: 
> L2972: Code accesses `pg-boss` through its supported public API. Direct queries or
> L2973: writes to undocumented vendor tables are prohibited except isolated diagnostic
> L2974: adapters covered by version-specific tests and never used as the public
> L2975: contract.
> L2976: 

## Scope

### In scope

- Implement exact-job touch, complete, fail, lookup, and redrive adapter operations.
- The focused validation needed to prove: Version-specific adapter tests pass without undocumented vendor-table writes.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.


### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.


## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- A narrow adapter behind the canonical interface, using only supported provider APIs.
- A deterministic fake plus version-specific integration tests.
- Normalized errors and no provider-specific state leaking into canonical contracts.

## Implementation steps

1. Read `§25.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the smallest provider interface needed for: Implement exact-job touch, complete, fail, lookup, and redrive adapter operations.
4. Use only documented public provider APIs and stable canonical identities; keep provider tables and payload shapes private.
5. Normalize retries, timeouts, duplicates, unknown outcomes, and provider errors into canonical results.
6. Implement a deterministic fake before the live integration and cover interruption/retry behavior.
7. Verify least-privilege credentials and redact payloads, tokens, and provider secrets.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Concurrent writer or stale expected-version conflict.

## Acceptance criteria

- [ ] Version-specific adapter tests pass without undocumented vendor-table writes.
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
