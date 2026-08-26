---
id: A-020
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
  - A-012
  - A-014
  - A-DB-001
  - A-DB-053
unlocks:
  - A-088
  - A-091
  - G-059
  - G-QA-026
  - G-QA-027
  - G-QA-028
  - G-QA-029
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-091
resources: []
migrationSlot: null
---

# A-020: Make API startup verify required schema and extension versions without running DDL

**Phase:** A — Executable foundation  
**Track:** A.1 Repository, toolchain, images, and migration foundation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-012`](a-012-create-schema-migrations-and-component-versions-ledgers.md), [`A-DB-001`](a-db-001-implement-canonical-schema-object-schema-migrations-applied-migration-ledger.md), [`A-DB-053`](a-db-053-implement-canonical-schema-object-component-versions-release-compatibility.md), [`A-014`](a-014-implement-extension-installation-with-deployment-only-authority-and-mani.md)
**requiredLeaves:** []
**gateMemberships:** ["A-091"]
**Unlocks:** [`A-088`](a-088-implement-api-health-readiness-for-database-schema-extensions-and-comman.md), [`G-059`](../phase-g/g-059-run-backup-restore-dispatch-freeze-action-reconciliation-readiness-and-e.md), [`G-QA-026`](../phase-g/g-qa-026-verify-backup-restore-reconstructs-db-object-store-references-and-queue.md), [`G-QA-027`](../phase-g/g-qa-027-verify-restored-dispatch-remains-frozen-until-potentially-in-flight-exte.md), [`G-QA-028`](../phase-g/g-qa-028-verify-readiness-fails-on-incompatible-migration-or-extension-versions.md), [`G-QA-029`](../phase-g/g-qa-029-verify-extension-verification-rejects-unmanifested-prohibited-extensions.md)  
**Canonical source:** `§§28.3, 29.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Make API startup verify required schema and extension versions without running DDL. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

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
> L3247: ### 29.1 Health and readiness
> L3248:
> L3249: API readiness requires database connectivity, compatible schema version,
> L3250: required extensions, and command access. Coordinator readiness additionally
> L3251: requires queue and maintenance locks. Dependency status reports queue, object
> L3252: store, and telemetry without secret details.
> L3253:

## Scope

### In scope

- Make API startup verify required schema and extension versions without running DDL.
- The focused validation needed to prove: incomplete migrations, incompatible component versions, or a missing extension each make readiness fail independently and perform no privileged write.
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

1. Read `§§28.3, 29.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Missing migration or extension makes readiness fail and performs no privileged write.
4. Implement only this behavior: Make API startup verify required schema and extension versions without running DDL.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Incomplete `core.schema_migrations` fails readiness even when component versions are compatible.
- [ ] Incompatible `core.component_versions` fails readiness even when all migrations are complete.
- [ ] Neither failure path performs DDL or mutates either ledger.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Incomplete migrations, incompatible component versions, and missing extensions are separately reported readiness failures and perform no privileged write.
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

## Specification 1.1 reconciliation

Treat `core.schema_migrations` as the immutable applied-migration and checksum authority and `core.component_versions` as the separate product, schema, API, queue, OpenAPI, SDK, and release compatibility authority. Migration ordering, tamper detection, startup/readiness checks, and maintainability evidence must test the appropriate ledger independently; neither ledger may stand in for or rewrite the other. This contract is directly supported by specification 1.1 §§6.4, 20.3, 28.3, and 29.1.
