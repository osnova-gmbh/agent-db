---
id: B-DB-016
phase: B
stage: 2
executionPhase: B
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
  - B-027
unlocks:
  - B-083
parent: B-028
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources:
  - migration-sequence:core
  - migration-slot:core/000044
migrationSlot: core/000044
---

# B-DB-016: Implement canonical schema object `queue_dispatches`: Vendor transport mappings

**Phase:** B — Cases and shared work  
**Track:** Canonical logical schema: §20.6  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-027`](b-027-create-object-backed-work-items-with-route-payload-reference-lifecycle-t.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-028`](b-028-create-queue-dispatches-with-deterministic-transport-uuid-dispatch-numbe.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§11.4; §20.6`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`B-028`](b-028-create-queue-dispatches-with-deterministic-transport-uuid-dispatch-numbe.md)

## Objective

Implement canonical schema object `queue_dispatches`: Vendor transport mappings. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1079: ### 11.4 Queue dispatch
> L1080:
> L1081: `queue_dispatches` maps semantic work to transport:
> L1082:
> L1083: - `id`, tenant, work item;
> L1084: - provider, server-derived internal route, and routing-policy version;
> L1085: - preassigned transport UUID and vendor job ID;
> L1086: - dispatch number;
> L1087: - optional `supersedes_dispatch_id`;
> L1088: - status and provider timestamps;
> L1089: - request hash, reconciliation state, error;
> L1090: - creation event and timestamps.
> L1091:
> L1092: `pg-boss` owns atomic delivery, transport retries, schedules, priority, and dead
> L1093: letters. AgentDb owns semantic attempt limits, business status, fencing, evidence,
> L1094: and reconciliation.
> L1095:
> L1096: `(provider, transport_job_id)` and `(tenant_id, work_item_id, dispatch_no)` are
> L1097: unique. The deterministic transport UUID is persisted with the semantic
> L1098: dispatch and outbox before send, then supplied as the vendor job ID. A duplicate
> L1099: send therefore resolves to the same transport identity.
> L1100:
> L2328: ### 20.6 Work and execution tables
> L2329:
> L2330: | Table | Purpose |
> L2331: | --- | --- |
> L2332: | `tasks` | Durable case objectives |
> L2333: | `task_assignments` | Normalized multi-actor assignment history |
> L2334: | `task_dependencies` | Typed dependency graph |
> L2335: | `work_items` | Semantic dispatchable work |
> L2336: | `queue_dispatches` | Vendor transport mappings |
> L2337: | `work_attempts` | Fenced claimed efforts |
> L2338: | `executions` | Agent-loop run projection |
> L2339: | `sessions` | Optional conversational continuity |
> L2340: | `checkpoints` | Immutable resumable-state records |
> L2341: | `schedules` | Versioned recurrence definitions |
> L2342: | `timers` | Durable one-time wakeups |
> L2343: | `queue_watermarks` | Tenant-scoped optimistic cursors |
> L2344:

## Scope

### In scope

- Implement canonical schema object `queue_dispatches`: Vendor transport mappings.
- The focused validation needed to prove: `queue_dispatches` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§11.4; §20.6` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `queue_dispatches`: Vendor transport mappings.
4. Define primary keys, tenant-preserving foreign keys, natural-key uniqueness, status/check constraints, versions, and UTC timestamps required by the cited source.
5. For tenant-scoped rows, add direct `tenant_id`, forced RLS with `USING` and `WITH CHECK`, policy indexes, no-login ownership, and least-privilege grants.
6. Add immutability, compare-and-set, or protected trigger behavior only where the canonical source assigns it to the database.
7. Add migration introspection tests that fail when a required column, key, policy, index, owner, or grant is missing.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] `queue_dispatches` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
