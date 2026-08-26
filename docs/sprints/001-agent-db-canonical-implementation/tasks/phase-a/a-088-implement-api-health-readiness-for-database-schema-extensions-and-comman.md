---
id: A-088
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
  - A-020
  - A-086
unlocks:
  - A-090
  - A-091
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-091
resources: []
migrationSlot: null
---

# A-088: Implement API health/readiness for database, schema, extensions, and command grants

**Phase:** A — Executable foundation  
**Track:** A.6 API and contract baseline  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-020`](a-020-make-api-startup-verify-required-schema-and-extension-versions-without-r.md), [`A-012`](a-012-create-schema-migrations-and-component-versions-ledgers.md), [`A-086`](a-086-add-v1-identity-organization-workspace-object-relationship-and-event-res.md)
**requiredLeaves:** []
**gateMemberships:** ["A-091"]
**Unlocks:** [`A-090`](a-090-add-standalone-restart-smoke-tests-for-database-api-coordinator-and-gene.md)  
**Canonical source:** `§29.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement API health/readiness for database, schema, extensions, and command grants. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3247: ### 29.1 Health and readiness
> L3248:
> L3249: API readiness requires database connectivity, compatible schema version,
> L3250: required extensions, and command access. Coordinator readiness additionally
> L3251: requires queue and maintenance locks. Dependency status reports queue, object
> L3252: store, and telemetry without secret details.
> L3253:

## Scope

### In scope

- Implement API health/readiness for database, schema, extensions, and command grants.
- The focused validation needed to prove: Readiness reports incompatible dependencies without secrets.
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

1. Read `§29.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Readiness reports incompatible dependencies without secrets.
4. Implement only this behavior: Implement API health/readiness for database, schema, extensions, and command grants.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Report incomplete migrations from `core.schema_migrations` independently from incompatible release surfaces in `core.component_versions`.
- [ ] Mask neither failure when both are present and disclose no secret details.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Readiness reports incomplete migrations and incompatible component versions as independent failures without secrets.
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
