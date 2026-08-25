# A-075: Create `tenant_audit_stream` with ordered positions and hash-chain fields

**Phase:** A — Executable foundation  
**Track:** A.5 Immutable event, audit, inbox, outbox, and idempotency foundation  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-070`](a-070-create-immutable-events-with-attribution-correlation-causation-payload-c.md), [`A-071`](a-071-implement-versioned-rfc-8785-sha-256-canonical-event-encoding-with-agent.md)  
**Unlocks:** [`A-076`](a-076-create-immutable-audit-events-as-an-event-extension-with-actor-role-oper.md), [`A-DB-030`](a-db-030-implement-canonical-schema-object-audit-events-immutable-security-admini.md), [`D-048`](../phase-d/d-048-create-integrity-anchors-with-scope-range-encoding-root-signer-key-signa.md), [`D-049`](../phase-d/d-049-implement-periodic-case-execution-and-tenant-audit-stream-anchoring.md), [`D-DB-001`](../phase-d/d-db-001-implement-canonical-schema-object-integrity-anchors-external-hash-chain.md)  
**Canonical source:** `§§10.3, 20.5`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Create `tenant_audit_stream` with ordered positions and hash-chain fields. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L882: ### 10.3 Ordered streams
> L883: 
> L884: `case_event_stream` contains:
> L885: 
> L886: - `tenant_id`, `case_id`, `sequence`, `event_id`;
> L887: - previous stream hash and resulting stream hash;
> L888: - recorded timestamp.
> L889: 
> L890: The sequence is strictly increasing and authoritative within a case. Gaps caused
> L891: by rolled-back allocations are valid. Sequence numbers are never reused.
> L892: `(tenant_id, case_id, event_id)` is also unique, so retrying acceptance cannot
> L893: position the same fact twice in one case stream.
> L894: 
> L895: `execution_event_stream` similarly provides authoritative order within an
> L896: execution. `executions.next_event_sequence` and
> L897: `executions.current_stream_hash` are the stream head. Appending takes an
> L898: execution-scoped transaction lock or compare-and-set, allocates one sequence,
> L899: inserts one unique `(tenant_id, execution_id, sequence)` position, updates the
> L900: head, and retries only the allocation transaction on conflict.
> L901: `(tenant_id, execution_id, event_id)` is unique as well.
> L902: 
> L903: Business facts belong in case streams. Runtime observations belong in execution
> L904: streams. A runtime observation that causes an accepted business fact normally
> L905: produces two events connected by causation; the same fact is not independently
> L906: authored twice.
> L907: 
> L908: An event may be positioned in multiple case streams when one accepted fact
> L909: legitimately affects multiple cases. Each case assigns its own sequence.
> L910: 
> L911: Specialized audit, call, and trace tables are extensions or projections of the
> L912: base event: their primary key references `events.id`, or their lifecycle is
> L913: fully represented by linked events. They do not author a second unrelated fact
> L914: for the same occurrence.
> L915: 
> L916: `tenant_audit_stream` provides per-tenant ordered hash-chain positions for
> L917: security/governance events and correction events that require an integrity
> L918: anchor independently of a case or execution.
> L919: 
> L2310: ### 20.5 Event, trace, and audit tables
> L2311: 
> L2312: | Table | Purpose |
> L2313: | --- | --- |
> L2314: | `event_types` | Namespaced event schemas |
> L2315: | `events` | Immutable event envelope |
> L2316: | `event_objects` | Immutable multi-object attribution assertions |
> L2317: | `event_attribution_heads` | Effective attribution-chain projection |
> L2318: | `event_relationships` | Non-causal/derived event relationships |
> L2319: | `case_event_stream` | Authoritative per-case ordering/hash chain |
> L2320: | `execution_event_stream` | Authoritative per-execution ordering/hash chain |
> L2321: | `tenant_audit_stream` | Tenant security/governance ordering/hash chain |
> L2322: | `execution_steps` | Queryable ordered execution projection |
> L2323: | `model_calls` | Normalized model-call projection |
> L2324: | `tool_calls` | Normalized tool-call projection |
> L2325: | `audit_events` | Immutable security/administration ledger |
> L2326: | `integrity_anchors` | External hash-chain anchors and verification |
> L2327: 

## Scope

### In scope

- Coordinate and verify: Create `tenant_audit_stream` with ordered positions and hash-chain fields.
- The focused validation needed to prove: Concurrent append allocates unique authoritative positions and verifies the chain.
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

1. Read `§§10.3, 20.5` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

## Acceptance criteria

- [ ] Concurrent append allocates unique authoritative positions and verifies the chain.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-DB-029`](a-db-029-implement-canonical-schema-object-tenant-audit-stream-tenant-security-go.md)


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
