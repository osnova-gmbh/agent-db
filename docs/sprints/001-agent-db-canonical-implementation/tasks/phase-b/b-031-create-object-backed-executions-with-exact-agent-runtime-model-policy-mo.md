# B-031: Create object-backed `executions` with exact agent/runtime/model/policy/module/catalog/schema versions and stream head

**Phase:** B — Cases and shared work  
**Track:** B.2 Tasks, assignments, dependencies, work, and executions  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`B-029`](b-029-create-object-backed-work-attempts-with-token-hash-generation-exact-disp.md), [`A-051`](../phase-a/a-051-create-immutable-agent-versions-with-semantic-version-digests-contract-m.md)  
**Unlocks:** [`B-032`](b-032-create-optional-sessions-with-case-artifact-access-and-no-canonical-trut.md), [`B-033`](b-033-create-ordered-execution-steps.md), [`B-034`](b-034-create-normalized-model-calls-with-immutable-lifecycle-evidence-and-safe.md), [`B-035`](b-035-create-normalized-tool-calls-with-exact-tool-version-grant-and-artifact.md), [`B-036`](b-036-create-execution-event-stream-and-execution-scoped-append-primitive.md), [`B-037`](b-037-implement-start-step-model-call-tool-call-and-finish-execution-commands.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-081`](b-081-create-the-foundational-checkpoints-schema-required-for-atomic-park-and.md), [`B-API-003`](b-api-003-implement-http-resource-v1-executions.md), [`B-CMD-029`](b-cmd-029-implement-database-command-start-execution.md), [`B-CMD-030`](b-cmd-030-implement-database-command-record-execution-step.md), [`B-CMD-031`](b-cmd-031-implement-database-command-finish-execution.md), [`B-CMD-032`](b-cmd-032-implement-database-command-record-model-call.md), [`B-CMD-033`](b-cmd-033-implement-database-command-record-tool-call.md), [`B-DB-008`](b-db-008-implement-canonical-schema-object-execution-event-stream-authoritative-p.md), [`B-DB-009`](b-db-009-implement-canonical-schema-object-execution-steps-queryable-ordered-exec.md), [`B-DB-010`](b-db-010-implement-canonical-schema-object-model-calls-normalized-model-call-proj.md), [`B-DB-011`](b-db-011-implement-canonical-schema-object-tool-calls-normalized-tool-call-projec.md), [`B-DB-019`](b-db-019-implement-canonical-schema-object-sessions-optional-conversational-conti.md), [`B-DB-020`](b-db-020-implement-canonical-schema-object-checkpoints-immutable-resumable-state.md), [`C-037`](../phase-c/c-037-implement-checkpoint-publication-and-validation-over-the-foundational-ch.md), [`C-040`](../phase-c/c-040-implement-safe-resume-orchestration-from-checkpoint-and-current-canonica.md), [`D-054`](../phase-d/d-054-test-trace-retrieval-for-exact-agent-model-tool-policy-context-evidence.md), [`D-QA-009`](../phase-d/d-qa-009-verify-trace-retrieval-identifies-exact-agent-model-tool-policy-context.md), [`F-001`](../phase-f/f-001-enforce-immutable-execution-mode-execution-or-schema-planning-and-exact.md), [`G-020`](../phase-g/g-020-import-legacy-execution-step-evidence-with-completeness-and-exact-known.md), [`G-025`](../phase-g/g-025-map-legacy-schedules-fan-out-items-parents-children-cursors-leases-to-ca.md)  
**Canonical source:** `§12.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Create object-backed `executions` with exact agent/runtime/model/policy/module/catalog/schema versions and stream head. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1212: ### 12.1 Execution
> L1213: 
> L1214: An execution is one agent-loop run, never the case itself. `executions` contains:
> L1215: 
> L1216: - `id`, registered as a runtime object;
> L1217: - tenant, case, optional task and work attempt;
> L1218: - agent and immutable agent version;
> L1219: - optional parent execution and session;
> L1220: - mode: `execution` or `schema_planning`, plus the exact authorizing capability
> L1221:   grant;
> L1222: - trigger and SDK-compatible status;
> L1223: - exact runtime/model/policy, module, semantic-catalog, and tenant-schema release
> L1224:   digests;
> L1225: - context manifest and compiled snapshot;
> L1226: - `next_event_sequence` and `current_stream_hash`;
> L1227: - input/output summaries;
> L1228: - start, finish, usage, outcome, and error projection;
> L1229: - mutable version and timestamps.
> L1230: 
> L1231: An attempt may have multiple executions after a controlled resume, and an
> L1232: execution may perform multiple model or tool calls. The linkage must remain
> L1233: explicit.
> L1234: 

## Scope

### In scope

- Coordinate and verify: Create object-backed `executions` with exact agent/runtime/model/policy/module/catalog/schema versions and stream head.
- The focused validation needed to prove: Execution remains distinct from case/attempt/session and all identities are tenant-preserving.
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

1. Read `§12.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] Execution remains distinct from case/attempt/session and all identities are tenant-preserving.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`B-DB-018`](b-db-018-implement-canonical-schema-object-executions-agent-loop-run-projection.md)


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
