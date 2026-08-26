---
id: C-DB-001
phase: C
stage: 4
executionPhase: C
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
  - A-080
unlocks:
  - C-048
parent: C-005
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - C-048
resources:
  - migration-sequence:core
  - migration-slot:core/000051
migrationSlot: core/000051
---

# C-DB-001: Implement canonical schema object `schedules`: Versioned recurrence definitions

**Phase:** C — Long-running coordination  
**Track:** Canonical logical schema: §20.6  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-080`](../phase-a/a-080-implement-the-generic-fenced-maintenance-claims-protocol-with-one-time-t.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-005`](c-005-create-versioned-schedules-with-timezone-misfire-template-validity-and-d.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§14.1; §20.6`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`C-005`](c-005-create-versioned-schedules-with-timezone-misfire-template-validity-and-d.md)

## Objective

Implement canonical schema object `schedules`: Versioned recurrence definitions. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1477: ### 14.1 Wait conditions
> L1478:
> L1479: `wait_conditions` contains:
> L1480:
> L1481: - ID, tenant, case, optional task/work;
> L1482: - kind: `time`, `event`, `human`, `external_status`;
> L1483: - status: `pending`, `satisfied`, `expired`, `cancelled`;
> L1484: - due time or schema-validated match predicate;
> L1485: - expected event/signal type and correlation keys;
> L1486: - satisfaction event/decision;
> L1487: - continuation work template and idempotency key;
> L1488: - version and timestamps.
> L1489:
> L1490: No active queue lease, process, or model invocation remains alive during a long
> L1491: wait.
> L1492:
> L1493: Expiry of a human approval wait never means approval. It produces an explicit
> L1494: expired/escalated state and signal/attention item according to policy. Only an
> L1495: authorized decision can satisfy an approval wait.
> L1496:
> L1497: `schedules` defines versioned recurring wakeup policy, timezone, misfire
> L1498: behavior, target template, validity, and deduplication key. `timers` represents
> L1499: one durable due occurrence. The coordinator converts a due timer into one
> L1500: idempotent continuation dispatch; vendor schedules are transport optimization,
> L1501: not the canonical schedule.
> L1502:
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

- Implement canonical schema object `schedules`: Versioned recurrence definitions.
- The focused validation needed to prove: `schedules` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§14.1; §20.6` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `schedules`: Versioned recurrence definitions.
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

- [ ] `schedules` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
