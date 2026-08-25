# B-012: Create temporal `case_participants` with canonical roles, constraints, and attribution

**Phase:** B — Cases and shared work  
**Track:** B.1 Cases, participants, state, and completion  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`B-002`](b-002-create-cases-as-an-object-backed-current-projection-with-source-uniquene.md), [`A-046`](../phase-a/a-046-create-principals-with-kinds-lifecycle-source-revision-status-tombstone.md)  
**Unlocks:** [`B-013`](b-013-enforce-exactly-one-active-owner-unless-the-pinned-case-type-policy-allo.md), [`B-015`](b-015-create-versioned-case-role-permissions-and-scoped-case-access-grants.md), [`B-018`](b-018-add-v1-cases-participant-transition-state-completion-reopen-and-timeline.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-API-001`](b-api-001-implement-http-resource-v1-cases.md), [`B-CMD-002`](b-cmd-002-implement-database-command-transition-case.md), [`B-CMD-005`](b-cmd-005-implement-database-command-add-case-participant.md), [`B-CMD-006`](b-cmd-006-implement-database-command-remove-case-participant.md), [`B-DB-004`](b-db-004-implement-canonical-schema-object-case-role-permissions-versioned-role-o.md), [`B-DB-005`](b-db-005-implement-canonical-schema-object-case-access-grants-bounded-case-field.md), [`G-004`](../phase-g/g-004-implement-legacy-case-and-assignedagentids-projections-from-canonical-ca.md), [`G-018`](../phase-g/g-018-map-justified-processed-agents-to-participants-task-assignments.md)  
**Canonical source:** `§9.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Create temporal `case_participants` with canonical roles, constraints, and attribution. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L735: ### 9.4 Participants and authority
> L736: 
> L737: `case_participants` replaces JSON agent assignment:
> L738: 
> L739: - `id`, `tenant_id`, `case_id`, `principal_id`;
> L740: - role: `owner`, `coordinator`, `worker`, `reviewer`, `requester`, `approver`,
> L741:   `observer`, or versioned extension;
> L742: - status and validity interval;
> L743: - role-policy version and bounded constraints;
> L744: - join, leave, and attribution metadata.
> L745: 
> L746: Exactly one non-overlapping active `owner` participant exists for an active
> L747: case. Owner transfer takes the case lock and atomically ends the prior interval,
> L748: creates the new interval, updates events, and preserves history. A case-type
> L749: policy may explicitly permit plural ownership; when it does, the singular owner
> L750: projection is unavailable rather than arbitrarily selecting one.
> L751: 
> L752: A `coordinator` may decompose and assign work; a `worker` may claim compatible
> L753: work and submit evidence. One principal may hold multiple compatible roles.
> L754: Legacy `assignedAgentIds` projects active coordinator and worker agent
> L755: principals.
> L756: 
> L757: `case_role_permissions` maps versioned roles to operations.
> L758: `case_access_grants` adds bounded per-case, field, and artifact permissions.
> L759: 
> L760: The stable core permission keys are:
> L761: 
> L762: - `case.read`, `case.transition`, `case.complete`, `case.reopen`;
> L763: - `participant.manage`;
> L764: - `task.create`, `task.assign`, `task.transition`;
> L765: - `work.create`, `work.claim`, `work.settle`;
> L766: - `evidence.read`, `evidence.link`;
> L767: - `action.prepare`, `action.approve`, `action.reconcile`;
> L768: - `attention.request`, `decision.record`, `handoff.create`;
> L769: - `communication.read`, `communication.send`;
> L770: - `context.compile`.
> L771: 
> L772: Modules may add namespaced keys but cannot redefine core semantics.
> L773: 
> L774: Tenant membership alone is insufficient. Every case command checks active
> L775: membership, case role, explicit grants, capabilities, artifact classification,
> L776: separation-of-duty policy, and—when a worker acts—the current attempt token.
> L777: 

## Scope

### In scope

- Coordinate and verify: Create temporal `case_participants` with canonical roles, constraints, and attribution.
- The focused validation needed to prove: Cross-tenant participants and invalid/overlapping intervals fail.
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

1. Read `§9.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

## Acceptance criteria

- [ ] Cross-tenant participants and invalid/overlapping intervals fail.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`B-DB-003`](b-db-003-implement-canonical-schema-object-case-participants-normalized-actors-an.md)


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
