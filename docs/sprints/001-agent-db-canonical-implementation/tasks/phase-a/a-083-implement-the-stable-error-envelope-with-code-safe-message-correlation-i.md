---
id: A-083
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
  - A-082
unlocks:
  - A-106
  - G-002
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-083: Implement the stable error envelope with code, safe message, correlation ID, retryability, and structured details

**Phase:** A — Executable foundation  
**Track:** A.6 API and contract baseline  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-082`](a-082-create-the-api-command-query-transaction-wrapper-around-authentication-b.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`G-002`](../phase-g/g-002-publish-contract-fixtures-for-every-required-error-class-idempotency-beh.md)  
**Canonical source:** `§24.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement the stable error envelope with code, safe message, correlation ID, retryability, and structured details. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2866: ### 24.3 Errors
> L2867:
> L2868: Errors include stable code, message, correlation ID, retryability, and structured
> L2869: details. Required classes include:
> L2870:
> L2871: - `authentication_required`;
> L2872: - `permission_denied`;
> L2873: - `tenant_scope_violation`;
> L2874: - `not_found`;
> L2875: - `version_conflict`;
> L2876: - `idempotency_conflict`;
> L2877: - `stale_attempt`;
> L2878: - `invalid_transition`;
> L2879: - `policy_denied`;
> L2880: - `approval_required`;
> L2881: - `completion_requirements_unmet`;
> L2882: - `action_reconciliation_required`;
> L2883: - `capability_not_installed`;
> L2884: - `validation_failed`;
> L2885: - `rate_limited`.
> L2886:
> L2887: Authorization failures must not leak cross-tenant existence.
> L2888:

## Scope

### In scope

- Implement the stable error envelope with code, safe message, correlation ID, retryability, and structured details.
- The focused validation needed to prove: Every required error class has a fixture and authorization errors do not leak existence.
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

1. Read `§24.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Every required error class has a fixture and authorization errors do not leak existence.
4. Implement only this behavior: Implement the stable error envelope with code, safe message, correlation ID, retryability, and structured details.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.

## Acceptance criteria

- [ ] Every required error class has a fixture and authorization errors do not leak existence.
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
