---
id: A-022
phase: A
stage: 1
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
  - A-016
  - A-021
unlocks:
  - A-023
  - A-049
  - A-082
  - A-106
  - A-CMD-008
  - A-CMD-009
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-022: Implement `begin_request(...)` with transaction-local tenant, principal, request, correlation, and optional attempt context

**Phase:** A — Executable foundation  
**Track:** A.2 Request context and reusable security primitives  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-016`](a-016-create-all-canonical-database-roles-as-login-or-no-login-roles-exactly-a.md), [`A-021`](a-021-implement-trusted-authentication-to-tenant-principal-resolution-at-the-a.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-023`](a-023-create-leak-safe-request-context-helper-functions-for-rls-policies.md), [`A-049`](a-049-implement-register-principal-and-transition-principal.md), [`A-082`](a-082-create-the-api-command-query-transaction-wrapper-around-authentication-b.md), [`A-CMD-008`](a-cmd-008-implement-database-command-register-principal.md), [`A-CMD-009`](a-cmd-009-implement-database-command-transition-principal.md), [`B-030`](../phase-b/b-030-implement-a-reusable-current-attempt-fencing-validator-for-every-worker.md)  
**Canonical source:** `§21.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement `begin_request(...)` with transaction-local tenant, principal, request, correlation, and optional attempt context. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2428: ### 21.1 Request context
> L2429:
> L2430: Every API command starts a transaction and invokes a trusted
> L2431: `begin_request(...)` function with:
> L2432:
> L2433: - tenant;
> L2434: - principal;
> L2435: - request and correlation IDs;
> L2436: - optional current attempt ID and token.
> L2437:
> L2438: The function validates active identity and membership, verifies the attempt, and
> L2439: sets transaction-local context. Missing or invalid context fails closed.
> L2440:

## Scope

### In scope

- Implement `begin_request(...)` with transaction-local tenant, principal, request, correlation, and optional attempt context.
- The focused validation needed to prove: Missing, inactive, or mismatched identity fails closed before a command runs.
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

1. Read `§21.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Missing, inactive, or mismatched identity fails closed before a command runs.
4. Implement only this behavior: Implement `begin_request(...)` with transaction-local tenant, principal, request, correlation, and optional attempt context.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] Missing, inactive, or mismatched identity fails closed before a command runs.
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
