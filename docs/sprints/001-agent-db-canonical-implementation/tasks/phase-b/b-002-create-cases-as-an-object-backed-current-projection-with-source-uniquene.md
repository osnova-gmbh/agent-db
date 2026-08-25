# B-002: Create `cases` as an object-backed current projection with source uniqueness, stream head, outcome, errors, and version

**Phase:** B — Cases and shared work  
**Track:** B.1 Cases, participants, state, and completion  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-060`](../phase-a/a-060-create-objects-as-identity-governance-metadata-with-composite-tenant-typ.md), [`B-001`](b-001-create-versioned-case-types-with-object-type-state-schema-state-machine.md)  
**Unlocks:** [`B-003`](b-003-add-protected-case-subtype-constraints-and-one-transaction-object-case-r.md), [`B-004`](b-004-create-immutable-case-state-versions-with-schema-version-cause-event-seq.md), [`B-005`](b-005-create-case-event-stream-and-per-case-sequence-hash-head-append-primitiv.md), [`B-012`](b-012-create-temporal-case-participants-with-canonical-roles-constraints-and-a.md), [`B-019`](b-019-create-object-backed-tasks-with-parent-status-contract-state-machine-pri.md), [`B-080`](b-080-create-the-foundational-wait-conditions-schema-required-for-atomic-park.md), [`B-DB-003`](b-db-003-implement-canonical-schema-object-case-participants-normalized-actors-an.md), [`B-DB-006`](b-db-006-implement-canonical-schema-object-case-state-versions-immutable-case-sna.md), [`B-DB-007`](b-db-007-implement-canonical-schema-object-case-event-stream-authoritative-per-ca.md), [`B-DB-012`](b-db-012-implement-canonical-schema-object-tasks-durable-case-objectives.md), [`B-DB-022`](b-db-022-implement-canonical-schema-object-wait-conditions-durable-waits.md), [`C-016`](../phase-c/c-016-create-object-backed-attention-items-with-severity-owner-due-time-relati.md), [`C-022`](../phase-c/c-022-create-object-backed-communications-with-channel-participants-external-i.md), [`C-024`](../phase-c/c-024-create-object-backed-proposals-immutable-proposal-versions-and-ordered-t.md), [`C-DB-003`](../phase-c/c-db-003-implement-canonical-schema-object-communications-structured-inbound-outb.md), [`C-DB-007`](../phase-c/c-db-007-implement-canonical-schema-object-attention-items-requests-for-judgment.md), [`C-DB-010`](../phase-c/c-db-010-implement-canonical-schema-object-proposals-version-bound-multi-agent-ch.md), [`C-DB-011`](../phase-c/c-db-011-implement-canonical-schema-object-proposal-versions-version-bound-multi.md), [`C-DB-012`](../phase-c/c-db-012-implement-canonical-schema-object-proposal-operations-version-bound-mult.md), [`D-023`](../phase-d/d-023-create-object-backed-actions-with-subject-scope-risk-intent-lifecycle-cu.md), [`D-DB-013`](../phase-d/d-db-013-implement-canonical-schema-object-actions-external-effect-identity-and-c.md), [`G-032`](../phase-g/g-032-package-the-cohosted-factory-repository-objective-sprint-run-session-bra.md), [`G-033`](../phase-g/g-033-implement-the-separate-factory-deployment-through-apis-and-resource-refs.md)  
**Canonical source:** `§§8.5, 9.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Create `cases` as an object-backed current projection with source uniqueness, stream head, outcome, errors, and version. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L630: ### 8.5 Cases as business objects
> L631: 
> L632: A case is always an `objects` row with `object_class = 'business'`, plus one
> L633: `cases` row using the same UUID as its primary key. `cases` carries the matching
> L634: `object_type_id`; a composite foreign key and protected constraint trigger
> L635: require it to equal both the object row type and the `case_types.object_type_id`.
> L636: 
> L637: A case may itself be the main business object—for example, a request, claim,
> L638: review, engagement, or project. It may also coordinate work around other objects,
> L639: such as a customer, order, invoice, product, shipment, or installation. Those
> L640: links use typed foreign keys and/or `object_relationships`.
> L641: 
> L642: The case is not automatically identical to its final product. It is the durable
> L643: operational lifecycle connecting the work, evidence, decisions, and effects
> L644: that produce or change business outcomes.
> L645: 
> L666: ### 9.2 Case projection
> L667: 
> L668: `cases` contains the current operational projection:
> L669: 
> L670: - `id uuid`, primary/foreign key to `objects`;
> L671: - `tenant_id`, `case_type_id`, `object_type_id`;
> L672: - `source_type`, `source_id`;
> L673: - `status`;
> L674: - optional `current_stage`;
> L675: - `current_goal`;
> L676: - optional `process_id`, `process_version`;
> L677: - `priority`;
> L678: - `current_state_version`;
> L679: - `next_event_sequence`;
> L680: - `current_stream_hash`;
> L681: - `opened_at`, `completed_at`;
> L682: - `final_outcome`;
> L683: - SDK-compatible `error` and structured `error_details`;
> L684: - bounded metadata;
> L685: - mutable-row `version` and timestamps.
> L686: 
> L687: Unique source key: `(tenant_id, source_type, source_id)`.
> L688: 
> L689: The `objects` row is authoritative for organization/workspace scope. The active
> L690: `case_participants` row with role `owner` is authoritative for ownership.
> L691: Convenience views may expose `organization_id`, `workspace_id`, and
> L692: `owner_principal_id` on a case response, but no independently writable duplicate
> L693: exists in `cases`.
> L694: 

## Scope

### In scope

- Coordinate and verify: Create `cases` as an object-backed current projection with source uniqueness, stream head, outcome, errors, and version.
- The focused validation needed to prove: Case ID/type/class must match its object and case type; scope is not duplicated.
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

1. Read `§§8.5, 9.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Concurrent writer or stale expected-version conflict.

## Acceptance criteria

- [ ] Case ID/type/class must match its object and case type; scope is not duplicated.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`B-DB-002`](b-db-002-implement-canonical-schema-object-cases-current-case-projection-and-stre.md)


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
