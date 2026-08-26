---
id: A-023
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
  - A-022
unlocks:
  - A-024
  - A-106
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-023: Create leak-safe request-context helper functions for RLS policies

**Phase:** A — Executable foundation  
**Track:** A.2 Request context and reusable security primitives  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-022`](a-022-implement-begin-request-with-transaction-local-tenant-principal-request.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-024`](a-024-create-a-forced-rls-policy-template-with-both-using-and-with-check.md)  
**Canonical source:** `§§21.1, 22.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Create leak-safe request-context helper functions for RLS policies. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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
> L2593: ### 22.3 RLS
> L2594:
> L2595: Every shared tenant table:
> L2596:
> L2597: - stores `tenant_id` directly;
> L2598: - enables and forces RLS;
> L2599: - has both `USING` and `WITH CHECK`;
> L2600: - uses indexed direct columns and leak-safe context helpers;
> L2601: - is owned by a no-login owner;
> L2602: - remains protected even from ordinary application table grants.
> L2603:
> L2604: Cross-tenant maintenance occurs only through bounded security-definer functions
> L2605: that claim limited batches, return minimal fields, and write audit events.
> L2606:
> L2607: Platform-global catalog rows use `tenant_id IS NULL`, are writable only by
> L2608: signed platform/module migration roles, and are exposed through explicit
> L2609: read policies. Tenant-created catalog rows remain tenant-scoped. A nullable
> L2610: catalog tenant key is never copied to operational tables.
> L2611:

## Scope

### In scope

- Create leak-safe request-context helper functions for RLS policies.
- The focused validation needed to prove: Helpers return only transaction-local validated identity and cannot be persisted across pooled requests.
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

1. Read `§§21.1, 22.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Helpers return only transaction-local validated identity and cannot be persisted across pooled requests.
4. Implement only this behavior: Create leak-safe request-context helper functions for RLS policies.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] Helpers return only transaction-local validated identity and cannot be persisted across pooled requests.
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
