# B-027: Create object-backed `work_items` with route, payload reference, lifecycle, timing, attempts, keys, capabilities, and pinned policies

**Phase:** B — Cases and shared work  
**Track:** B.2 Tasks, assignments, dependencies, work, and executions  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`B-019`](b-019-create-object-backed-tasks-with-parent-status-contract-state-machine-pri.md)  
**Unlocks:** [`B-028`](b-028-create-queue-dispatches-with-deterministic-transport-uuid-dispatch-numbe.md), [`B-029`](b-029-create-object-backed-work-attempts-with-token-hash-generation-exact-disp.md), [`B-043`](b-043-implement-server-derived-internal-routing-from-authenticated-tenant-capa.md), [`B-062`](b-062-implement-cancel-work-with-projection-attempt-dispatch-and-case-policy-b.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-078`](b-078-create-queue-watermarks-as-tenant-scoped-optimistic-cursors-with-stable.md), [`B-080`](b-080-create-the-foundational-wait-conditions-schema-required-for-atomic-park.md), [`B-CMD-021`](b-cmd-021-implement-database-command-cancel-work.md), [`B-DB-016`](b-db-016-implement-canonical-schema-object-queue-dispatches-vendor-transport-mapp.md), [`B-DB-017`](b-db-017-implement-canonical-schema-object-work-attempts-fenced-claimed-efforts.md), [`B-DB-021`](b-db-021-implement-canonical-schema-object-queue-watermarks-tenant-scoped-optimis.md), [`B-DB-022`](b-db-022-implement-canonical-schema-object-wait-conditions-durable-waits.md), [`G-005`](../phase-g/g-005-implement-legacy-queueitem-status-retry-projection-from-work-current-att.md), [`G-019`](../phase-g/g-019-map-reliable-retry-evidence-to-work-attempt-records-without-inventing-ev.md), [`G-025`](../phase-g/g-025-map-legacy-schedules-fan-out-items-parents-children-cursors-leases-to-ca.md)  
**Canonical source:** `§11.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Create object-backed `work_items` with route, payload reference, lifecycle, timing, attempts, keys, capabilities, and pinned policies. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1059: ### 11.3 Work item
> L1060: 
> L1061: A work item is one dispatchable unit for a task:
> L1062: 
> L1063: - `id`, registered as a control object;
> L1064: - `tenant_id`, `case_id`, `task_id`;
> L1065: - queue/capability route;
> L1066: - kind and bounded payload or artifact reference;
> L1067: - status: `pending`, `available`, `claimed`, `parked`, `succeeded`, `failed`,
> L1068:   `dead`, `cancelled`;
> L1069: - priority, availability, expiry, and deadline;
> L1070: - max attempts, current attempt number, current attempt ID;
> L1071: - deduplication and idempotency keys;
> L1072: - required agent/runtime/tool capabilities;
> L1073: - exact state-machine and routing/retry-policy versions;
> L1074: - mutable version and timestamps.
> L1075: 
> L1076: The semantic work item survives queue replacement and may produce several
> L1077: attempts.
> L1078: 

## Scope

### In scope

- Coordinate and verify: Create object-backed `work_items` with route, payload reference, lifecycle, timing, attempts, keys, capabilities, and pinned policies.
- The focused validation needed to prove: Work survives transport replacement and carries no bulk queue payload.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.


### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.
- Work assigned to a required child ticket listed below.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- Only the integration/orchestration code and aggregate tests not owned by the required leaf tickets.
- A completed leaf-ticket checklist with links to each child artifact and its test evidence.
- No duplicate migration, command, route, focused verification, or canonical state.

## Implementation steps

1. Read `§11.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Treat every required leaf ticket listed below as a hard dependency. Do not reimplement or edit a child-owned schema object, command, HTTP resource, focused test, or evidence record in this ticket.
4. Compare the completed child artifacts with this parent acceptance statement and identify only residual integration/orchestration behavior not already owned by a child.
5. Implement that residual wiring through the established public boundaries without creating duplicate state, direct DML, hand-written contract shapes, or a second scheduler/writer.
6. Add one aggregate test that composes the child artifacts and proves the parent acceptance behavior end to end.
7. If no residual code exists, make this an evidence-only coordination closeout; do not create a redundant implementation change.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Work survives transport replacement and carries no bulk queue payload.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`B-DB-015`](b-db-015-implement-canonical-schema-object-work-items-semantic-dispatchable-work.md)


## Parallelization and file ownership

- Do not start residual integration edits until all required leaf tickets are complete; the leaf tickets themselves may run in parallel according to their dependencies.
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
