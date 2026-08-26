---
id: G-037
phase: G
stage: 7
executionPhase: G
kind: operations
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - G-001
  - G-030
unlocks:
  - G-038
  - G-047
  - G-055
  - G-069
  - G-072
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-037: Publish the complete versioned release bundle with images, migrations, pinned queue, contracts, deployment examples, commands, and test manifests

**Phase:** G — Hosted migration and hardening  
**Track:** G.4 Deployment profiles, operations, recovery, performance, and compliance  
**Kind:** `operations`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`G-001`](g-001-complete-v1-resources-for-all-canonical-command-query-families-not-deliv.md), [`G-030`](g-030-execute-contract-hardening-foundation-backfill-shadow-per-tenant-cutover.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-038`](g-038-add-standalone-hosted-shared-local-single-tenant-and-regulated-dedicated.md), [`G-047`](g-047-implement-postgresql-physical-backup-and-point-in-time-recovery-automati.md), [`G-055`](g-055-implement-metrics-traces-for-api-auth-denial-queue-attempts-outbox-inbox.md), [`G-069`](g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md)  
**Canonical source:** `§28.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Publish the complete versioned release bundle with images, migrations, pinned queue, contracts, deployment examples, commands, and test manifests. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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

- Publish the complete versioned release bundle with images, migrations, pinned queue, contracts, deployment examples, commands, and test manifests.
- The focused validation needed to prove: Release contains every §28.1 artifact and no mutable database directory.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- Version-controlled deployment, runbook, alert, or release artifact named by the task.
- An executable smoke test or drill proving the operational behavior.
- Redacted evidence suitable for release review.

## Implementation steps

1. Read `§28.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the operator-visible input, output, failure, rollback/recovery, and redaction behavior for: Publish the complete versioned release bundle with images, migrations, pinned queue, contracts, deployment examples, commands, and test manifests.
4. Implement the artifact as version-controlled configuration, automation, runbook, alert, or release metadata.
5. Use dedicated least-privilege credentials and bounded operations with audit evidence.
6. Exercise the procedure in an isolated production-like environment, including one injected failure.
7. Record measurable completion criteria and the exact command/drill result.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] Release contains every §28.1 artifact and no mutable database directory.
- [ ] The bundle uses canonical `core` naming; semantic specification, migrations, schema snapshots, generated OpenAPI, SDKs, fixtures, and tests agree, and any disagreement blocks publication.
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
