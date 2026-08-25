# A-069: Create `event_types` with namespace, schema version, payload schema, owner, categories, retention, and lifecycle

**Phase:** A — Executable foundation  
**Track:** A.5 Immutable event, audit, inbox, outbox, and idempotency foundation  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-058`](a-058-create-versioned-object-types-with-class-module-storage-natural-key-poli.md)  
**Unlocks:** [`A-070`](a-070-create-immutable-events-with-attribution-correlation-causation-payload-c.md), [`A-092`](a-092-implement-explicit-read-policies-for-platform-global-catalog-rows-and-te.md), [`A-CMD-022`](a-cmd-022-implement-database-command-emit-event.md), [`A-DB-025`](a-db-025-implement-canonical-schema-object-events-immutable-event-envelope.md), [`C-011`](../phase-c/c-011-create-signal-types-and-immutable-signal-type-versions.md), [`C-DB-004`](../phase-c/c-db-004-implement-canonical-schema-object-signal-types-versioned-normalization-c.md), [`C-DB-005`](../phase-c/c-db-005-implement-canonical-schema-object-signal-type-versions-versioned-normali.md), [`E-003`](../phase-e/e-003-expose-relationship-catalog-event-type-catalog-signal-type-catalog-polic.md)  
**Canonical source:** `§10.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Create `event_types` with namespace, schema version, payload schema, owner, categories, retention, and lifecycle. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L815: ### 10.1 Event model
> L816: 
> L817: AgentDb uses one immutable event envelope with explicit stream membership.
> L818: 
> L819: `events` contains:
> L820: 
> L821: - `id uuid`;
> L822: - `tenant_id`;
> L823: - `event_type_id` and namespaced event name;
> L824: - schema version;
> L825: - category: `business`, `runtime`, `security`, `governance`, or `integration`;
> L826: - source system, source event ID, and idempotency key;
> L827: - `occurred_at` from the source and `recorded_at` from AgentDb;
> L828: - principal, agent version, and service attribution where applicable;
> L829: - correlation ID and optional causation event ID;
> L830: - bounded payload or payload artifact reference;
> L831: - canonical payload hash and record hash;
> L832: - exact classification-profile and retention-profile versions.
> L833: 
> L834: `occurred_at` is informational ordering. Source clocks are not trusted to define
> L835: case or execution order.
> L836: 
> L837: `event_types` records namespace, schema version, payload schema, owner, allowed
> L838: categories, retention class, and lifecycle.
> L839: 

## Scope

### In scope

- Coordinate and verify: Create `event_types` with namespace, schema version, payload schema, owner, categories, retention, and lifecycle.
- The focused validation needed to prove: Invalid payload/category combinations fail typed event emission.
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

1. Read `§10.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Concurrent writer or stale expected-version conflict.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] Invalid payload/category combinations fail typed event emission.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-DB-024`](a-db-024-implement-canonical-schema-object-event-types-namespaced-event-schemas.md)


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
