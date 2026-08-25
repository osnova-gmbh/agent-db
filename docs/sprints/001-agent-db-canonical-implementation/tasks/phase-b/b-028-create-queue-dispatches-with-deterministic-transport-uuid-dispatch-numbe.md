# B-028: Create `queue_dispatches` with deterministic transport UUID, dispatch number, supersession, request hash, and reconciliation state

**Phase:** B — Cases and shared work  
**Track:** B.2 Tasks, assignments, dependencies, work, and executions  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`B-027`](b-027-create-object-backed-work-items-with-route-payload-reference-lifecycle-t.md)  
**Unlocks:** [`B-029`](b-029-create-object-backed-work-attempts-with-token-hash-generation-exact-disp.md), [`B-044`](b-044-implement-deterministic-dispatch-creation-plus-outbox-publication-before.md), [`B-065`](b-065-implement-missing-duplicate-vendor-job-reconciliation-from-semantic-disp.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-DB-017`](b-db-017-implement-canonical-schema-object-work-attempts-fenced-claimed-efforts.md), [`G-005`](../phase-g/g-005-implement-legacy-queueitem-status-retry-projection-from-work-current-att.md), [`G-019`](../phase-g/g-019-map-reliable-retry-evidence-to-work-attempt-records-without-inventing-ev.md)  
**Canonical source:** `§11.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Create `queue_dispatches` with deterministic transport UUID, dispatch number, supersession, request hash, and reconciliation state. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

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

## Scope

### In scope

- Coordinate and verify: Create `queue_dispatches` with deterministic transport UUID, dispatch number, supersession, request hash, and reconciliation state.
- The focused validation needed to prove: Provider/job and work/dispatch uniqueness constraints hold.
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

1. Read `§11.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] Provider/job and work/dispatch uniqueness constraints hold.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`B-DB-016`](b-db-016-implement-canonical-schema-object-queue-dispatches-vendor-transport-mapp.md)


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
