# B-041: Grant least-privilege queue operations to queue API and coordinator roles

**Phase:** B — Cases and shared work  
**Track:** B.3 Pinned queue adapter and shared-work protocol  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-040`](b-040-apply-the-pinned-queue-migration-with-agentdb-queue-migrator-only.md)  
**Unlocks:** [`B-045`](b-045-implement-the-queue-adapter-s-supported-send-operation.md), [`B-046`](b-046-implement-the-queue-adapter-s-authorized-atomic-fetch-operation.md), [`B-047`](b-047-implement-exact-job-touch-complete-fail-lookup-and-redrive-adapter-opera.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md)  
**Canonical source:** `§§22.2, 25.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Grant least-privilege queue operations to queue API and coordinator roles. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2568: ### 22.2 Database roles
> L2569: 
> L2570: | Role | Login | Purpose |
> L2571: | --- | --- | --- |
> L2572: | `agentdb_owner` | No | Owns `agent_core` |
> L2573: | `agentdb_migrator` | Deployment only | Signed platform/module migrations |
> L2574: | `agentdb_extension_owner` | No | Approved extensions |
> L2575: | `agentdb_queue_owner` | No | Owns only `pgboss` |
> L2576: | `agentdb_queue_migrator` | Deployment only | Pinned queue migrations |
> L2577: | `agentdb_api` | Yes | Execute public command/query functions |
> L2578: | `agentdb_coordinator` | Yes | Bounded maintenance/reconciliation |
> L2579: | `agentdb_queue_api` | Yes | Minimal fetch/touch/complete/fail |
> L2580: | `agentdb_queue_coordinator` | Yes | Send/schedule/queue maintenance |
> L2581: | `agentdb_schema_judge` | Service only | Read isolated schema revisions and write findings |
> L2582: | `agentdb_migration_executor` | Service only | Apply one approved immutable revision |
> L2583: | `agentdb_analytics_builder` | Service only | Rebuild derived structures |
> L2584: | `agentdb_health` | Yes | Health/version checks |
> L2585: | `agentdb_backup` | Operations only | Backup and restore |
> L2586: 
> L2587: No runtime role owns an application table or holds `SUPERUSER`, `BYPASSRLS`,
> L2588: `pg_read_all_data`, or membership in an owner role.
> L2589: 
> L2590: API and coordinator each use separate core and queue pools. A queue-library
> L2591: credential cannot read `agent_core`; a core credential cannot access `pgboss`.
> L2592: 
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

- Grant least-privilege queue operations to queue API and coordinator roles.
- The focused validation needed to prove: Role tests prove only the required public API operations are reachable.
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

1. Read `§§22.2, 25.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Role tests prove only the required public API operations are reachable.
4. Implement only this behavior: Grant least-privilege queue operations to queue API and coordinator roles.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Role tests prove only the required public API operations are reachable.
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
