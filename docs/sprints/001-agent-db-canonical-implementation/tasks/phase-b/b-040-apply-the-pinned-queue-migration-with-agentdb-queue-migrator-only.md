# B-040: Apply the pinned queue migration with `agentdb_queue_migrator` only

**Phase:** B — Cases and shared work  
**Track:** B.3 Pinned queue adapter and shared-work protocol  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-039`](b-039-pin-the-exact-passing-pg-boss-release-and-lock-its-dependency.md), [`A-019`](../phase-a/a-019-implement-forward-only-migration-ordering-for-core-queue-catalog-seed-va.md)  
**Unlocks:** [`B-041`](b-041-grant-least-privilege-queue-operations-to-queue-api-and-coordinator-role.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md)  
**Canonical source:** `§§22.2, 28.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Apply the pinned queue migration with `agentdb_queue_migrator` only. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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
> L3207: ### 28.3 Migration lifecycle
> L3208: 
> L3209: The one-shot migrator:
> L3210: 
> L3211: 1. acquires an advisory migration lock;
> L3212: 2. checks versions and immutable checksums;
> L3213: 3. installs approved extensions with deployment authority;
> L3214: 4. applies expand migrations;
> L3215: 5. migrates the pinned queue schema with a separate credential;
> L3216: 6. performs bounded backfills and validation;
> L3217: 7. applies explicitly authorized contract migrations;
> L3218: 8. seeds catalogs idempotently;
> L3219: 9. records component versions;
> L3220: 10. exits before runtime startup.
> L3221: 
> L3222: API startup fails when required migrations are missing. It never silently runs
> L3223: privileged DDL. Persistent installations do not depend on
> L3224: `docker-entrypoint-initdb.d` for upgrades.
> L3225: 

## Scope

### In scope

- Apply the pinned queue migration with `agentdb_queue_migrator` only.
- The focused validation needed to prove: API/coordinator core roles cannot migrate or inspect vendor tables.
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

1. Read `§§22.2, 28.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: API/coordinator core roles cannot migrate or inspect vendor tables.
4. Implement only this behavior: Apply the pinned queue migration with `agentdb_queue_migrator` only.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] API/coordinator core roles cannot migrate or inspect vendor tables.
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
