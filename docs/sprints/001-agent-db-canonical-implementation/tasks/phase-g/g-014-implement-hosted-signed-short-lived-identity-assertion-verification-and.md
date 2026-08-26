---
id: G-014
phase: G
stage: 7
executionPhase: G
kind: implementation
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-021
  - A-049
unlocks:
  - G-015
  - G-030
  - G-072
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-014: Implement hosted signed short-lived identity assertion verification and canonical principal mapping

**Phase:** G — Hosted migration and hardening  
**Track:** G.2 Hosted identity, historical backfill, fan-out, and cutover  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-021`](../phase-a/a-021-implement-trusted-authentication-to-tenant-principal-resolution-at-the-a.md), [`A-049`](../phase-a/a-049-implement-register-principal-and-transition-principal.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-015`](g-015-implement-atomic-source-outbox-lifecycle-synchronization-with-stable-ids.md), [`G-030`](g-030-execute-contract-hardening-foundation-backfill-shadow-per-tenant-cutover.md)  
**Canonical source:** `§§27.4, 28.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement hosted signed short-lived identity assertion verification and canonical principal mapping. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3107: ### 27.4 Identity lifecycle synchronization
> L3108:
> L3109: Hosted Cogit remains authoritative for product tenant/user authentication and
> L3110: agent deployment configuration. Lifecycle messages use:
> L3111:
> L3112: - stable event IDs;
> L3113: - monotonically increasing source revisions;
> L3114: - atomic source outbox;
> L3115: - AgentDb last-applied revision;
> L3116: - tombstones for revocation/deletion;
> L3117: - explicit higher-revision restore.
> L3118:
> L3119: Older or duplicate messages cannot clear newer suspension or deletion.
> L3120:
> L3226: ### 28.4 Deployment modes
> L3227:
> L3228: - **Standalone:** one AgentDb installation, API, coordinator, PostgreSQL, and
> L3229: object store.
> L3230: - **Hosted Cogit:** Cogit facade/auth plus shared or dedicated AgentDb. Cogit
> L3231: authenticates the request, derives tenant/principal context, forwards a
> L3232: signed short-lived assertion and idempotency/correlation metadata, and
> L3233: exposes compatibility routes; AgentDb still performs object/case/policy
> L3234: authorization.
> L3235: - **Local single tenant:** same schema/API and seeded tenant; no bypass of tenant
> L3236: columns, event recording, or commands.
> L3237: - **Regulated dedicated:** same contracts in a tenant-dedicated database.
> L3238:
> L3239: Deployment topology does not change application semantics.
> L3240:
> L3241: SQLite may be used only for disposable client caches, tests, or export artifacts.
> L3242: It is not an AgentDb backend: it cannot satisfy the canonical concurrency, RLS,
> L3243: queue, event-stream, migration, or extension contracts.
> L3244:

## Scope

### In scope

- Implement hosted signed short-lived identity assertion verification and canonical principal mapping.
- The focused validation needed to prove: AgentDb still performs tenant/object/case/policy authorization.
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

1. Read `§§27.4, 28.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: AgentDb still performs tenant/object/case/policy authorization.
4. Implement only this behavior: Implement hosted signed short-lived identity assertion verification and canonical principal mapping.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.

## Acceptance criteria

- [ ] AgentDb still performs tenant/object/case/policy authorization.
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
