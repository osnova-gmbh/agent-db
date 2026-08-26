---
id: A-016
phase: A
stage: 0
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
  - A-015
unlocks:
  - A-017
  - A-022
  - A-026
  - A-027
  - A-030
  - A-091
  - A-105
  - F-002
  - F-021
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-091
resources:
  - migration-sequence:core
  - migration-slot:core/000002
migrationSlot: core/000002
---

# A-016: Create all canonical database roles as login or no-login roles exactly as specified

**Phase:** A — Executable foundation  
**Track:** A.1 Repository, toolchain, images, and migration foundation  
**Kind:** `schema`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-015`](a-015-create-the-agent-core-pgboss-trusted-support-and-empty-derived-namespace.md)
**requiredLeaves:** []
**gateMemberships:** ["A-091"]
**Unlocks:** [`A-017`](a-017-split-api-and-coordinator-core-queue-credentials-and-connection-pools.md), [`A-022`](a-022-implement-begin-request-with-transaction-local-tenant-principal-request.md), [`A-026`](a-026-implement-the-security-definer-function-baseline-generator-checker.md), [`A-027`](a-027-implement-reusable-immutable-row-mutation-guards-owned-by-a-non-runtime.md), [`A-030`](a-030-add-a-role-grant-audit-test-that-rejects-owner-superuser-bypassrls-all-d.md), [`A-105`](a-105-seed-and-verify-the-minimal-signed-baseline-module-and-catalog-required.md), [`F-002`](../phase-f/f-002-separate-execution-mode-schema-planning-judge-approver-and-migration-exe.md), [`F-021`](../phase-f/f-021-implement-restricted-executor-allowlist-and-one-approved-revision-scope.md)  
**Canonical source:** `§22.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Create all canonical database roles as login or no-login roles exactly as specified. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2568: ### 22.2 Database roles
> L2569:
> L2570: | Role | Login | Purpose |
> L2571: | --- | --- | --- |
> L2572: | `agentdb_owner` | No | Owns `core` |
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
> L2591: credential cannot read `core`; a core credential cannot access `pgboss`.
> L2592:

## Scope

### In scope

- Create all canonical database roles as login or no-login roles exactly as specified.
- The focused validation needed to prove: Role inspection matches the role matrix and no runtime role inherits an owner role.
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

1. Read `§22.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Create all canonical database roles as login or no-login roles exactly as specified.
4. Define primary keys, tenant-preserving foreign keys, natural-key uniqueness, status/check constraints, versions, and UTC timestamps required by the cited source.
5. For tenant-scoped rows, add direct `tenant_id`, forced RLS with `USING` and `WITH CHECK`, policy indexes, no-login ownership, and least-privilege grants.
6. Add immutability, compare-and-set, or protected trigger behavior only where the canonical source assigns it to the database.
7. Add migration introspection tests that fail when a required column, key, policy, index, owner, or grant is missing.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.

## Acceptance criteria

- [ ] Role inspection matches the role matrix and no runtime role inherits an owner role.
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
