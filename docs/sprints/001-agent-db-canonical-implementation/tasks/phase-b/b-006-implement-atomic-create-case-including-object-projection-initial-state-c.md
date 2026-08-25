# B-006: Implement atomic `create_case` including object, projection, initial state, `case.created`, attribution, stream position, and outbox

**Phase:** B — Cases and shared work  
**Track:** B.1 Cases, participants, state, and completion  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`B-003`](b-003-add-protected-case-subtype-constraints-and-one-transaction-object-case-r.md), [`B-004`](b-004-create-immutable-case-state-versions-with-schema-version-cause-event-seq.md), [`B-005`](b-005-create-case-event-stream-and-per-case-sequence-hash-head-append-primitiv.md), [`A-081`](../phase-a/a-081-implement-bounded-outbox-claim-publish-acknowledge-fail-and-retry-operat.md)  
**Unlocks:** [`B-007`](b-007-implement-the-canonical-case-status-transition-matrix-with-expected-vers.md), [`B-009`](b-009-implement-deterministic-evaluate-case-completion-with-current-task-owner.md), [`B-018`](b-018-add-v1-cases-participant-transition-state-completion-reopen-and-timeline.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-API-001`](b-api-001-implement-http-resource-v1-cases.md), [`B-CMD-002`](b-cmd-002-implement-database-command-transition-case.md), [`B-CMD-004`](b-cmd-004-implement-database-command-evaluate-case-completion.md), [`B-CMD-005`](b-cmd-005-implement-database-command-add-case-participant.md), [`B-CMD-006`](b-cmd-006-implement-database-command-remove-case-participant.md), [`B-FR-006`](b-fr-006-trace-and-prove-fr-006-represent-every-case-as-a-business-object.md), [`C-046`](../phase-c/c-046-implement-one-shared-tenant-bound-ingress-resolver-for-email-upload-api.md), [`G-017`](../phase-g/g-017-build-repeatable-legacy-case-backfill-with-default-workspace-provisionin.md)  
**Canonical source:** `§§23.2, 21.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Implement atomic `create_case` including object, projection, initial state, `case.created`, attribution, stream position, and outbox. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2485: ### 21.3 Command-event-outbox atomicity
> L2486: 
> L2487: Every accepted state-changing command atomically records:
> L2488: 
> L2489: 1. immutable input/decision evidence where required;
> L2490: 2. new immutable version or attempt record;
> L2491: 3. current projection update;
> L2492: 4. event and stream position;
> L2493: 5. policy/signal/decision result;
> L2494: 6. outbox or timer records.
> L2495: 
> L2496: The database must never commit a business state transition and then perform a
> L2497: best-effort queue send outside a durable outbox/dispatch protocol.
> L2498: 
> L2741: ### 23.2 Cases
> L2742: 
> L2743: - `create_case`;
> L2744: - `transition_case`;
> L2745: - `reopen_case`;
> L2746: - `evaluate_case_completion`;
> L2747: - `add_case_participant`, `remove_case_participant`;
> L2748: - `get_case`, search, and timeline.
> L2749: 
> L2750: `create_case` registers the object, inserts case projection and initial state,
> L2751: appends `case.created`, and writes required outbox records atomically.
> L2752: 

## Scope

### In scope

- Coordinate and verify: Implement atomic `create_case` including object, projection, initial state, `case.created`, attribution, stream position, and outbox.
- The focused validation needed to prove: Fault injection at each write leaves all-or-nothing state.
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

1. Read `§§23.2, 21.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

## Acceptance criteria

- [ ] Fault injection at each write leaves all-or-nothing state.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`B-CMD-001`](b-cmd-001-implement-database-command-create-case.md)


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
