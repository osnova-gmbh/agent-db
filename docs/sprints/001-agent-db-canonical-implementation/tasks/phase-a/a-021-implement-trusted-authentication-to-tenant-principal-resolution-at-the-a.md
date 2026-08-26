---
id: A-021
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
  - A-008
  - A-011
unlocks:
  - A-022
  - A-082
  - A-106
  - A-DEC-001
  - A-DEC-002
  - A-DEC-003
  - A-DEC-004
  - A-DEC-005
  - A-DEC-006
  - A-DEC-007
  - A-DEC-008
  - A-DEC-009
  - A-DEC-010
  - A-DEC-011
  - A-FR-001
  - A-FR-002
  - A-FR-003
  - A-FR-004
  - A-FR-005
  - A-FR-006
  - A-FR-007
  - A-FR-008
  - A-FR-009
  - A-FR-010
  - A-FR-011
  - A-FR-012
  - A-FR-013
  - A-FR-014
  - A-FR-015
  - A-NFR-001
  - A-NFR-002
  - A-PRO-001
  - A-PRO-002
  - A-PRO-003
  - A-PRO-004
  - A-PRO-005
  - A-PRO-006
  - A-PRO-007
  - A-PRO-008
  - A-PRO-009
  - A-PRO-010
  - G-014
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-021: Implement trusted authentication-to-tenant/principal resolution at the API boundary

**Phase:** A — Executable foundation  
**Track:** A.2 Request context and reusable security primitives  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-008`](a-008-build-one-node-22-service-image-containing-agentdb-api-coordinator-migra.md), [`A-011`](a-011-add-strict-configuration-loading-and-startup-secret-validation-for-every.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-022`](a-022-implement-begin-request-with-transaction-local-tenant-principal-request.md), [`A-082`](a-082-create-the-api-command-query-transaction-wrapper-around-authentication-b.md), [`G-014`](../phase-g/g-014-implement-hosted-signed-short-lived-identity-assertion-verification-and.md)  
**Canonical source:** `§§5.3, 22.1, FR-043`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement trusted authentication-to-tenant/principal resolution at the API boundary. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L235: ### 5.3 API owns
> L236:
> L237: - authentication and principal resolution;
> L238: - request validation and versioned HTTP contracts;
> L239: - external-to-canonical identity mapping;
> L240: - transaction-local tenant, principal, correlation, and attempt context;
> L241: - business authorization beyond tenant RLS;
> L242: - command/query invocation;
> L243: - queue brokering through a separate queue-only connection;
> L244: - bounded artifact upload and download;
> L245: - normalized errors and idempotency headers;
> L246: - generated OpenAPI.
> L247:
> L248: The API must contain no agent loop, tenant-specific hidden workflow, long-running
> L249: in-process job, duplicated retry scheduler, or post-response hidden write.
> L250:
> L2555: ### 22.1 Boundaries
> L2556:
> L2557: AgentDb uses four reinforcing boundaries:
> L2558:
> L2559: 1. the API authenticates a principal and derives tenant context;
> L2560: 2. capability, role, object, artifact, and policy checks authorize operations;
> L2561: 3. database roles restrict reachable commands and schemas;
> L2562: 4. forced RLS and constraints enforce tenant and state invariants.
> L2563:
> L2564: RLS protects against application query mistakes. It does not make a leaked
> L2565: all-tenant API database credential tenant-safe. That credential is trusted,
> L2566: isolated, rotated, monitored, and never given to ordinary agents.
> L2567:
> L3401: - **FR-043:** Derive request tenant/principal from trusted authentication.

## Scope

### In scope

- Implement trusted authentication-to-tenant/principal resolution at the API boundary.
- The focused validation needed to prove: Caller-supplied tenant fields cannot alter authenticated scope.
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

1. Read `§§5.3, 22.1, FR-043` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Caller-supplied tenant fields cannot alter authenticated scope.
4. Implement only this behavior: Implement trusted authentication-to-tenant/principal resolution at the API boundary.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Caller-supplied tenant fields cannot alter authenticated scope.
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
