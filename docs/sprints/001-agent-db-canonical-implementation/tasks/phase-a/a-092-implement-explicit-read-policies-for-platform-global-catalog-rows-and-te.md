---
id: A-092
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
  - A-024
  - A-069
unlocks:
  - A-106
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-092: Implement explicit read policies for platform-global catalog rows and tenant policies for tenant-created catalog rows

**Phase:** A — Executable foundation  
**Track:** A.6 API and contract baseline  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-024`](a-024-create-a-forced-rls-policy-template-with-both-using-and-with-check.md), [`A-069`](a-069-create-event-types-with-namespace-schema-version-payload-schema-owner-ca.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-093`](a-093-add-immutable-event-attribution-correction-audit-and-migration-checksum.md)  
**Canonical source:** `§22.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement explicit read policies for platform-global catalog rows and tenant policies for tenant-created catalog rows. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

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

- Implement explicit read policies for platform-global catalog rows and tenant policies for tenant-created catalog rows.
- The focused validation needed to prove: Global rows are writable only by signed migration roles; tenant rows remain isolated; operational tables reject nullable tenant keys.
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

1. Read `§22.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Global rows are writable only by signed migration roles; tenant rows remain isolated; operational tables reject nullable tenant keys.
4. Implement only this behavior: Implement explicit read policies for platform-global catalog rows and tenant policies for tenant-created catalog rows.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] Global rows are writable only by signed migration roles; tenant rows remain isolated; operational tables reject nullable tenant keys.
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
