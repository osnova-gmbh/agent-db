# B-066: Add `/v1/tasks`, dependencies, work, attempts, and queue claim/heartbeat/park/settlement routes

**Phase:** B — Cases and shared work  
**Track:** B.3 Pinned queue adapter and shared-work protocol  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`B-026`](b-026-implement-create-task-add-task-dependency-and-transition-task.md), [`B-048`](b-048-implement-dispatch-work-from-semantic-work-through-dispatch-outbox.md)–[`B-065`](b-065-implement-missing-duplicate-vendor-job-reconciliation-from-semantic-disp.md), [`A-082`](../phase-a/a-082-create-the-api-command-query-transaction-wrapper-around-authentication-b.md)  
**Unlocks:** [`B-067`](b-067-implement-the-python-runtime-adapter-for-claim-execution-recording-heart.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`G-001`](../phase-g/g-001-complete-v1-resources-for-all-canonical-command-query-families-not-deliv.md)  
**Canonical source:** `§24.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Add `/v1/tasks`, dependencies, work, attempts, and queue claim/heartbeat/park/settlement routes. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2845: ### 24.2 Required `/v1` resources
> L2846: 
> L2847: - `/v1/tenants` for standalone administration;
> L2848: - `/v1/organizations`;
> L2849: - `/v1/workspaces`;
> L2850: - `/v1/objects` and relationships;
> L2851: - `/v1/cases`, participants, transitions, state, completion, and timeline;
> L2852: - `/v1/tasks`, dependencies, work, attempts, waits, signals, and decisions;
> L2853: - `/v1/events`;
> L2854: - `/v1/executions`, steps, calls, checkpoints, and trace;
> L2855: - `/v1/context/items`, manifests, and compiled snapshots;
> L2856: - `/v1/artifacts`;
> L2857: - `/v1/communications`;
> L2858: - `/v1/actions`;
> L2859: - `/v1/queue/items`, claim, heartbeat, park, settlement, and watermarks;
> L2860: - `/v1/evals` and `/v1/learnings`;
> L2861: - `/v1/catalog`, `/v1/catalog/bundle`, modules, and schema-change requests;
> L2862: - `/v1/agents`, tools, capabilities, policies, and state machines;
> L2863: - `/v1/access-requests` and temporary grants;
> L2864: - `/v1/knowledge/query` and `/v1/experiments` when installed.
> L2865: 

## Scope

### In scope

- Coordinate and verify: Add `/v1/tasks`, dependencies, work, attempts, and queue claim/heartbeat/park/settlement routes.
- The focused validation needed to prove: All routes use generated contracts, internal routing, fencing, and stable errors.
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

1. Read `§24.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.

## Acceptance criteria

- [ ] All routes use generated contracts, internal routing, fencing, and stable errors.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`B-CMD-011`](b-cmd-011-implement-database-command-assign-task.md)
- [`B-CMD-012`](b-cmd-012-implement-database-command-accept-task-assignment.md)
- [`B-CMD-013`](b-cmd-013-implement-database-command-release-task-assignment.md)
- [`B-CMD-014`](b-cmd-014-implement-database-command-create-work-item.md)
- [`B-CMD-022`](b-cmd-022-implement-database-command-inspect-dead-letters.md)
- [`B-CMD-023`](b-cmd-023-implement-database-command-authorize-redrive.md)
- [`B-CMD-024`](b-cmd-024-implement-database-command-create-schedule.md)
- [`B-CMD-025`](b-cmd-025-implement-database-command-revise-schedule.md)
- [`B-CMD-026`](b-cmd-026-implement-database-command-disable-schedule.md)
- [`B-CMD-027`](b-cmd-027-implement-database-command-create-timer.md)
- [`B-CMD-028`](b-cmd-028-implement-database-command-cancel-timer.md)
- [`B-API-002`](b-api-002-implement-http-resource-v1-tasks.md)
- [`B-API-004`](b-api-004-implement-http-resource-v1-queue-items.md)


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
