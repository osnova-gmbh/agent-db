# B-017: Implement `get_case`, search, state, completion, and timeline queries using effective access

**Phase:** B — Cases and shared work  
**Track:** B.1 Cases, participants, state, and completion  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`B-015`](b-015-create-versioned-case-role-permissions-and-scoped-case-access-grants.md), [`B-005`](b-005-create-case-event-stream-and-per-case-sequence-hash-head-append-primitiv.md)  
**Unlocks:** [`B-018`](b-018-add-v1-cases-participant-transition-state-completion-reopen-and-timeline.md), [`B-069`](b-069-test-multi-object-case-relationships-and-normalized-authoritative-scope.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-API-001`](b-api-001-implement-http-resource-v1-cases.md), [`B-CMD-002`](b-cmd-002-implement-database-command-transition-case.md), [`B-CMD-005`](b-cmd-005-implement-database-command-add-case-participant.md), [`B-CMD-006`](b-cmd-006-implement-database-command-remove-case-participant.md), [`B-QA-003`](b-qa-003-verify-one-case-links-to-multiple-customers-orders-invoices-and-one-obje.md), [`B-QA-004`](b-qa-004-verify-scope-owner-assignment-reads-have-one-normalized-authoritative-so.md), [`G-004`](../phase-g/g-004-implement-legacy-case-and-assignedagentids-projections-from-canonical-ca.md)  
**Canonical source:** `§§9.2, 22.4, 23.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Implement `get_case`, search, state, completion, and timeline queries using effective access. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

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
> L2612: ### 22.4 Business authorization
> L2613: 
> L2614: Tenant equality is necessary but insufficient. Command authorization may include:
> L2615: 
> L2616: - active tenant, principal, and membership;
> L2617: - organization/workspace role;
> L2618: - case participant role and explicit access grant;
> L2619: - object type and relationship policy;
> L2620: - capability and exact tool grant;
> L2621: - artifact classification and purpose;
> L2622: - separation of duty;
> L2623: - policy and state-machine guard;
> L2624: - valid worker origin attempt.
> L2625: 
> L2626: Human, service, and external-signal commands use their own explicit authority.
> L2627: They never fabricate worker tokens.
> L2628: 
> L2629: An agent principal mutating an existing case normally requires a validated
> L2630: current origin attempt. The sole worker exception is the uncommon, explicit,
> L2631: case-scoped `case.out_of_band_write` capability. It requires a purpose, short
> L2632: validity, policy approval, and enhanced audit event; it never bypasses tenant,
> L2633: case role, classification, transition, or separation-of-duty checks. No generic
> L2634: service/agent grant implies this exception.
> L2635: 
> L2636: For a multi-object event, tenant RLS alone is not sufficient. Event queries
> L2637: evaluate event classification and object-link visibility. They return only
> L2638: authorized links and a payload projection safe for the caller; policy may
> L2639: require access to every primary/affected object before revealing the event.
> L2640: Security/audit events use dedicated permissions and are not exposed merely
> L2641: because one linked business object is visible.
> L2642: 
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

- Coordinate and verify: Implement `get_case`, search, state, completion, and timeline queries using effective access.
- The focused validation needed to prove: Queries expose normalized scope/owner sources and redact unauthorized event links/payload.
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

1. Read `§§9.2, 22.4, 23.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] Queries expose normalized scope/owner sources and redact unauthorized event links/payload.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`B-CMD-007`](b-cmd-007-implement-database-command-get-case.md)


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
