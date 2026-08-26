---
id: A-008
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
  - A-003
unlocks:
  - A-009
  - A-010
  - A-011
  - A-021
  - A-091
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-091
resources: []
migrationSlot: null
---

# A-008: Build one Node 22 service image containing `agentdb api`, `coordinator`, `migrate`, and `verify` entry points

**Phase:** A — Executable foundation  
**Track:** A.1 Repository, toolchain, images, and migration foundation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-002`](a-002-pin-node-js-22-and-postgresql-17-in-development-and-ci-configuration.md), [`A-003`](a-003-select-and-lock-the-node-package-manager-and-dependency-lockfile-for-age.md)
**requiredLeaves:** []
**gateMemberships:** ["A-091"]
**Unlocks:** [`A-009`](a-009-add-separate-schema-judge-and-migration-executor-entry-points-behind-dis.md), [`A-010`](a-010-create-standalone-compose-services-for-postgresql-api-coordinator-object.md), [`A-011`](a-011-add-strict-configuration-loading-and-startup-secret-validation-for-every.md), [`A-021`](a-021-implement-trusted-authentication-to-tenant-principal-resolution-at-the-a.md)  
**Canonical source:** `§28.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Build one Node 22 service image containing `agentdb api`, `coordinator`, `migrate`, and `verify` entry points. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3194: ### 28.2 Processes
> L3195:
> L3196: One service image exposes separate entry points:
> L3197:
> L3198: - `agentdb api`;
> L3199: - `agentdb coordinator`;
> L3200: - `agentdb migrate`;
> L3201: - `agentdb verify`;
> L3202: - schema judge and migration executor modes where enabled.
> L3203:
> L3204: API, coordinator, judge, and executor run as separate processes with separate
> L3205: credentials and resource limits.
> L3206:

## Scope

### In scope

- Build one Node 22 service image containing `agentdb api`, `coordinator`, `migrate`, and `verify` entry points.
- The focused validation needed to prove: Every entry point starts, prints its version, and exits or remains healthy as appropriate.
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

1. Read `§28.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Every entry point starts, prints its version, and exits or remains healthy as appropriate.
4. Implement only this behavior: Build one Node 22 service image containing `agentdb api`, `coordinator`, `migrate`, and `verify` entry points.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Concurrent writer or stale expected-version conflict.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Every entry point starts, prints its version, and exits or remains healthy as appropriate.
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
