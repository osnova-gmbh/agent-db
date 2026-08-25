# A-072: Create immutable `event_objects`, mutable `event_attribution_heads`, and `effective_event_objects`

**Phase:** A — Executable foundation  
**Track:** A.5 Immutable event, audit, inbox, outbox, and idempotency foundation  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-060`](a-060-create-objects-as-identity-governance-metadata-with-composite-tenant-typ.md), [`A-070`](a-070-create-immutable-events-with-attribution-correlation-causation-payload-c.md)  
**Unlocks:** [`A-073`](a-073-implement-target-event-locking-and-correct-event-attribution.md), [`A-CMD-023`](a-cmd-023-implement-database-command-correct-event-attribution.md), [`D-052`](../phase-d/d-052-test-immutable-event-attribution-relationship-mutation-denial-and-correc.md), [`D-FR-011`](../phase-d/d-fr-011-trace-and-prove-fr-011-attribute-one-event-to-multiple-objects.md), [`D-QA-001`](../phase-d/d-qa-001-verify-attempts-to-update-delete-immutable-records-fail-under-every-runt.md), [`D-QA-002`](../phase-d/d-qa-002-verify-attempts-to-mutate-event-attribution-or-relationship-assertions-f.md), [`D-QA-004`](../phase-d/d-qa-004-verify-multi-object-event-attribution-is-queryable.md), [`D-QA-007`](../phase-d/d-qa-007-verify-corrections-append-rather-than-mutate.md)  
**Canonical source:** `§10.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Create immutable `event_objects`, mutable `event_attribution_heads`, and `effective_event_objects`. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L840: ### 10.2 Multi-object attribution
> L841: 
> L842: `event_objects` is an immutable attribution-assertion ledger:
> L843: 
> L844: - `assertion_id`, `tenant_id`, `target_event_id`, `object_id`;
> L845: - role: `primary`, `subject`, `input`, `output`, `context`, `affected`,
> L846:   `evidence`, or namespaced extension;
> L847: - operation: `add` or `retract`;
> L848: - `asserted_by_event_id` and optional `supersedes_assertion_id`;
> L849: - attribution metadata and canonical assertion hash.
> L850: 
> L851: One event may concern a case, customer, invoice, task, action, and evaluation
> L852: without putting nullable foreign keys for every possible domain entity into the
> L853: event table.
> L854: 
> L855: The complete initial `add` set targets and is asserted by the new event, is
> L856: inserted in the same transaction, and is part of the event's canonical record
> L857: hash. A later correction event appends an `add` or `retract` assertion targeting
> L858: the original event and superseding the exact current assertion. It never edits
> L859: or deletes the original link.
> L860: 
> L861: There is one root assertion chain per
> L862: `(tenant_id, target_event_id, object_id, role)`, and only one assertion may
> L863: supersede a given assertion. Corrections serialize under a target-event advisory
> L864: lock. `event_attribution_heads` is the mutable projection keyed by that tuple and
> L865: points to the current terminal assertion. `effective_event_objects` exposes
> L866: heads whose operation is `add`; event authorization and ordinary timeline
> L867: queries use this view. Historical/audit queries may inspect the full chain.
> L868: 
> L869: Every assertion authored by a correction event is included in that correction
> L870: event's canonical record hash, and the correction event is appended to every
> L871: affected case stream plus the tenant audit stream. Only the authorized
> L872: `correct_event_attribution` command may create correction assertions.
> L873: 
> L874: `event_relationships` is reserved for relationships that are not the direct
> L875: causation edge, such as `correlates_with`, `corrects`, `supersedes`, or an
> L876: explicitly labeled `inferred_cause`. It records relationship type, provenance,
> L877: confidence, and whether the assertion is observed or inferred. Inferred
> L878: relationships never replace the producer-recorded causation edge.
> L879: Every relationship assertion is append-only, has its own canonical hash, and is
> L880: created by an attributed event.
> L881: 

## Scope

### In scope

- Coordinate and verify: Create immutable `event_objects`, mutable `event_attribution_heads`, and `effective_event_objects`.
- The focused validation needed to prove: Initial attribution is atomic, one root chain exists per tuple, and effective view shows only current adds.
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

1. Read `§10.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

## Acceptance criteria

- [ ] Initial attribution is atomic, one root chain exists per tuple, and effective view shows only current adds.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-DB-026`](a-db-026-implement-canonical-schema-object-event-objects-immutable-multi-object-a.md)
- [`A-DB-027`](a-db-027-implement-canonical-schema-object-event-attribution-heads-effective-attr.md)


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
