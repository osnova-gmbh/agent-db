---
id: G-043
phase: G
stage: 7
executionPhase: G
kind: implementation
optional: true
profile: hosted-direct-sql
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-068
  - G-040
unlocks:
  - G-044
  - G-072
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-043: Implement optional direct-SQL principal mapping to security-barrier views/functions

**Phase:** G — Hosted migration and hardening  
**Track:** G.4 Deployment profiles, operations, recovery, performance, and compliance  
**Kind:** `implementation`  
**Optional:** `yes`  
**Status:** `ready when selected` and dependencies are complete  
**Dependencies:** [`G-040`](g-040-implement-versioned-classification-retention-profile-lifecycle-commands.md), [`A-068`](../phase-a/a-068-implement-effective-object-access-queries-without-arbitrary-graph-reacha.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-044`](g-044-implement-purpose-classification-object-scope-parity-tests-between-api-a.md)  
**Canonical source:** `§22.6`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement optional direct-SQL principal mapping to security-barrier views/functions. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2662: ### 22.6 Optional direct SQL
> L2663:
> L2664: Direct SQL is optional and read-oriented. Every login maps through protected
> L2665: `session_user` records to one tenant, an accountable principal/service
> L2666: capability, allowed purposes, and expiry—not merely to a tenant. It may access
> L2667: only security-barrier views and functions that implement the same effective
> L2668: workspace, case/object, purpose, and classification predicates as API queries.
> L2669: It receives:
> L2670:
> L2671: - no base-table `SELECT` and no `core` write;
> L2672: - no `pgboss` access;
> L2673: - no cross-tenant role;
> L2674: - no protected or module DDL;
> L2675: - no arbitrary security-definer execution.
> L2676:
> L2677: Tenant-wide analytical access requires an explicit, time-bounded, audited
> L2678: administrative capability. Direct SQL is never an ordinary runtime-agent
> L2679: credential.
> L2680:

## Scope

### In scope

- Implement optional direct-SQL principal mapping to security-barrier views/functions.
- The focused validation needed to prove: Login has no base table, queue, cross-tenant, protected DDL, or arbitrary security-definer access.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.
- Implementation starts only after the release profile explicitly selects this optional ticket.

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

1. Read `§22.6` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Login has no base table, queue, cross-tenant, protected DDL, or arbitrary security-definer access.
4. Implement only this behavior: Implement optional direct-SQL principal mapping to security-barrier views/functions.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.

## Acceptance criteria

- [ ] Login has no base table, queue, cross-tenant, protected DDL, or arbitrary security-definer access.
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
