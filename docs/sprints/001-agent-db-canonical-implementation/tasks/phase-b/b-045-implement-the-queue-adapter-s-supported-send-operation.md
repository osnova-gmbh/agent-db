# B-045: Implement the queue adapter's supported send operation

**Phase:** B — Cases and shared work  
**Track:** B.3 Pinned queue adapter and shared-work protocol  
**Kind:** `adapter`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-039`](b-039-pin-the-exact-passing-pg-boss-release-and-lock-its-dependency.md), [`B-041`](b-041-grant-least-privilege-queue-operations-to-queue-api-and-coordinator-role.md)  
**Unlocks:** [`B-048`](b-048-implement-dispatch-work-from-semantic-work-through-dispatch-outbox.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-CMD-015`](b-cmd-015-implement-database-command-dispatch-work.md)  
**Canonical source:** `§§25.1, 25.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Implement the queue adapter's supported send operation. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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
> L2977: ### 25.2 Queue topology
> L2978: 
> L2979: Queues are partitioned by capability/risk/priority according to measured scale,
> L2980: with authenticated tenant isolation as a hard constraint. A physical queue may
> L2981: be shared across tenants only behind the trusted broker described in the claim
> L2982: protocol; an ordinary tenant worker never fetches from it directly. Otherwise,
> L2983: the internal route is tenant-and-capability scoped. Every job carries opaque
> L2984: work and dispatch IDs, not bulk business payload.
> L2985: 
> L2986: Queue policies define retry, backoff, dead letter, expiry, concurrency, and
> L2987: retention. Semantic attempt policy remains in AgentDb.
> L2988: 

## Scope

### In scope

- Implement the queue adapter's supported send operation.
- The focused validation needed to prove: It uses public APIs only and sends opaque work/dispatch IDs, not business payloads.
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

1. Read `§§25.1, 25.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the smallest provider interface needed for: Implement the queue adapter's supported send operation.
4. Use only documented public provider APIs and stable canonical identities; keep provider tables and payload shapes private.
5. Normalize retries, timeouts, duplicates, unknown outcomes, and provider errors into canonical results.
6. Implement a deterministic fake before the live integration and cover interruption/retry behavior.
7. Verify least-privilege credentials and redact payloads, tokens, and provider secrets.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.

## Acceptance criteria

- [ ] It uses public APIs only and sends opaque work/dispatch IDs, not business payloads.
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
