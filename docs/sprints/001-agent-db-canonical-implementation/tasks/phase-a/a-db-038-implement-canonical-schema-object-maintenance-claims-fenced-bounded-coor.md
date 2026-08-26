---
id: A-DB-038
phase: A
stage: 1
executionPhase: A
kind: schema-leaf
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-027
unlocks:
  - A-106
parent: A-080
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - A-106
resources:
  - migration-sequence:core
  - migration-slot:core/000033
migrationSlot: core/000033
---

# A-DB-038: Implement canonical schema object `maintenance_claims`: Fenced bounded coordinator work

**Phase:** A — Executable foundation  
**Track:** Canonical logical schema: §20.9  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-027`](a-027-implement-reusable-immutable-row-mutation-guards-owned-by-a-non-runtime.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-080`](a-080-implement-the-generic-fenced-maintenance-claims-protocol-with-one-time-t.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§§20.9, 21.6; §20.9`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`A-080`](a-080-implement-the-generic-fenced-maintenance-claims-protocol-with-one-time-t.md)

## Objective

Implement canonical schema object `maintenance_claims`: Fenced bounded coordinator work. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2386: ### 20.9 Action and integration tables
> L2387:
> L2388: | Table | Purpose |
> L2389: | --- | --- |
> L2390: | `actions` | External-effect identity and current lifecycle projection |
> L2391: | `action_intents` | Immutable provider/tool intent and safety contract |
> L2392: | `action_provider_operations` | Stable external-effect/provider identity |
> L2393: | `action_attempts` | Provider dispatch/reconciliation attempts |
> L2394: | `inbox_messages` | Inbound deduplication |
> L2395: | `outbox_messages` | Transactional publication |
> L2396: | `idempotency_records` | API command retry results |
> L2397: | `maintenance_claims` | Fenced bounded coordinator work |
> L2398: | `migration_cutovers` | Per-tenant authoritative-writer and rollback boundary |
> L2399:
> L2527: ### 21.6 Coordinator claim fencing
> L2528:
> L2529: Outbox messages, due timers/waits, stale-action reconciliation, retention work,
> L2530: catalog refresh, and other coordinator batches use the same fenced claim
> L2531: protocol.
> L2532:
> L2533: Claimable rows contain:
> L2534:
> L2535: - claimant service instance;
> L2536: - hashed claim token;
> L2537: - monotonically increasing fencing generation;
> L2538: - claim and lease-expiry timestamps;
> L2539: - attempt count, next retry time, and last error;
> L2540: - current status and mutable version.
> L2541:
> L2542: Bounded claim functions select with `FOR UPDATE SKIP LOCKED`, increment the
> L2543: generation, store the token hash, and return the plaintext token once.
> L2544: `acknowledge`, `fail`, `extend`, and reconciliation commands require the current
> L2545: unexpired token and generation. A delayed coordinator cannot acknowledge,
> L2546: delete, or overwrite work claimed by its replacement.
> L2547:
> L2548: Outbox publication uses a stable message ID/idempotency key. Publication success
> L2549: is acknowledged only after the destination confirms that identity. This protocol
> L2550: also governs timer release, retention deletion, action reconciliation, and
> L2551: projection rebuild batches.
> L2552:

## Scope

### In scope

- Implement canonical schema object `maintenance_claims`: Fenced bounded coordinator work.
- The focused validation needed to prove: `maintenance_claims` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- One forward-only, checksummed migration in the owning database component.
- Focused schema/constraint/RLS/grant tests for the created or changed objects.
- Catalog or schema-inventory updates only when the task explicitly requires them.

## Implementation steps

1. Read `§§20.9, 21.6; §20.9` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `maintenance_claims`: Fenced bounded coordinator work.
4. Define primary keys, tenant-preserving foreign keys, natural-key uniqueness, status/check constraints, versions, and UTC timestamps required by the cited source.
5. For tenant-scoped rows, add direct `tenant_id`, forced RLS with `USING` and `WITH CHECK`, policy indexes, no-login ownership, and least-privilege grants.
6. Add immutability, compare-and-set, or protected trigger behavior only where the canonical source assigns it to the database.
7. Add migration introspection tests that fail when a required column, key, policy, index, owner, or grant is missing.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] `maintenance_claims` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
