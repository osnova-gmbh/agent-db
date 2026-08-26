---
id: A-006
phase: A
stage: 0
executionPhase: A
kind: implementation
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-002
unlocks:
  - A-007
  - A-010
  - A-012
  - A-091
  - A-DB-001
  - A-DB-053
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-091
resources: []
migrationSlot: null
---

# A-006: Build the PostgreSQL 17 image without a prepopulated mutable data directory

**Phase:** A — Executable foundation  
**Track:** A.1 Repository, toolchain, images, and migration foundation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-002`](a-002-pin-node-js-22-and-postgresql-17-in-development-and-ci-configuration.md)
**requiredLeaves:** []
**gateMemberships:** ["A-091"]
**Unlocks:** [`A-007`](a-007-encode-the-required-optional-and-prohibited-postgresql-extension-manifes.md), [`A-010`](a-010-create-standalone-compose-services-for-postgresql-api-coordinator-object.md), [`A-012`](a-012-create-schema-migrations-and-component-versions-ledgers.md), [`A-DB-001`](a-db-001-implement-canonical-schema-object-schema-migrations-applied-migration-ledger.md), [`A-DB-053`](a-db-053-implement-canonical-schema-object-component-versions-release-compatibility.md)
**Canonical source:** `§28.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Build the PostgreSQL 17 image without a prepopulated mutable data directory. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3164: ### 28.1 Release bundle
> L3165:
> L3166: AgentDb ships as a versioned deployment bundle:
> L3167:
> L3168: - PostgreSQL 17 image with approved pinned extensions;
> L3169: - immutable SQL migrations for roles, `core`, RLS, commands, catalogs, and
> L3170: tenant baseline;
> L3171: - pinned `pg-boss` and its explicit migration;
> L3172: - Node 22 API/coordinator/tooling image;
> L3173: - generated OpenAPI and SDK contract fixtures;
> L3174: - Compose and production deployment examples;
> L3175: - backup, restore, upgrade, and verification commands;
> L3176: - security, compatibility, recovery, and migration tests.
> L3177:
> L3178: It does not ship a prepopulated mutable PostgreSQL data directory.
> L3179:
> L3180: The pinned extension manifest is:
> L3181:
> L3182: - baseline approved/required where used by migrations: `pgcrypto`, `citext`,
> L3183: `pg_trgm`, `btree_gist`, and `pg_stat_statements`;
> L3184: - optional profiles: `pgaudit` for compliance and `vector` for derived/context
> L3185: search;
> L3186: - prohibited by default: untrusted procedural languages, arbitrary foreign data
> L3187: wrappers, `pg_cron` while `pg-boss` owns timers, and extensions requiring
> L3188: routine runtime superuser authority.
> L3189:
> L3190: Any additional extension requires a signed release decision, version pin,
> L3191: privilege review, backup/restore test, and updated manifest. Runtime roles cannot
> L3192: install extensions.
> L3193:

## Scope

### In scope

- Build the PostgreSQL 17 image without a prepopulated mutable data directory.
- The focused validation needed to prove: A fresh container starts empty and accepts migrations; image inspection finds no bundled cluster data.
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

1. Read `§28.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: A fresh container starts empty and accepts migrations; image inspection finds no bundled cluster data.
4. Implement only this behavior: Build the PostgreSQL 17 image without a prepopulated mutable data directory.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.

## Acceptance criteria

- [ ] A fresh container starts empty and accepts migrations; image inspection finds no bundled cluster data.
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
