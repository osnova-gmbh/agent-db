# B-034: Create normalized `model_calls` with immutable lifecycle evidence and safe usage/telemetry metadata

**Phase:** B — Cases and shared work  
**Track:** B.2 Tasks, assignments, dependencies, work, and executions  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`B-031`](b-031-create-object-backed-executions-with-exact-agent-runtime-model-policy-mo.md)  
**Unlocks:** [`B-037`](b-037-implement-start-step-model-call-tool-call-and-finish-execution-commands.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-API-003`](b-api-003-implement-http-resource-v1-executions.md), [`B-CMD-029`](b-cmd-029-implement-database-command-start-execution.md), [`B-CMD-030`](b-cmd-030-implement-database-command-record-execution-step.md), [`B-CMD-031`](b-cmd-031-implement-database-command-finish-execution.md), [`B-CMD-032`](b-cmd-032-implement-database-command-record-model-call.md), [`B-CMD-033`](b-cmd-033-implement-database-command-record-tool-call.md), [`D-054`](../phase-d/d-054-test-trace-retrieval-for-exact-agent-model-tool-policy-context-evidence.md), [`D-QA-009`](../phase-d/d-qa-009-verify-trace-retrieval-identifies-exact-agent-model-tool-policy-context.md), [`G-020`](../phase-g/g-020-import-legacy-execution-step-evidence-with-completeness-and-exact-known.md)  
**Canonical source:** `§§10.5, 12.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Create normalized `model_calls` with immutable lifecycle evidence and safe usage/telemetry metadata. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L971: ### 10.5 Immutable execution trace
> L972: 
> L973: The immutable trace consists of:
> L974: 
> L975: - execution lifecycle events;
> L976: - model-call request/response artifact hashes and usage metadata;
> L977: - tool-call intent, arguments artifact, result artifact, and status events;
> L978: - state transitions and signals;
> L979: - context manifest and exact compiled-input snapshot;
> L980: - checkpoints;
> L981: - action intent/attempt/reconciliation events;
> L982: - actor, agent version, code digest, policy versions, and correlation IDs.
> L983: 
> L984: Executions, events, model calls, tool calls, and action attempts carry normalized
> L985: telemetry references where available:
> L986: 
> L987: - provider and project/tenant-safe project reference;
> L988: - trace ID, span ID, and parent span ID;
> L989: - capture level: `none`, `metadata`, `redacted`, or `full`;
> L990: - capture status: `complete`, `truncated`, `redacted`, or `unavailable`;
> L991: - capture-policy version and dropped-attribute count.
> L992: 
> L993: AgentDb stores stable provider identifiers, never a brittle observability UI
> L994: URL. Missing or policy-suppressed telemetry is represented explicitly rather
> L995: than appearing complete.
> L996: 
> L997: Mutable execution or step rows are convenience projections. The trace remains
> L998: append-only and can explain every projection transition.
> L999: 
> L1000: AgentDb records model inputs, outputs, concise decision summaries, evidence, and
> L1001: policy results. It must not require or expose hidden chain-of-thought.
> L1002: 
> L1245: ### 12.3 Steps, model calls, and tool calls
> L1246: 
> L1247: `execution_steps` is an ordered convenience projection with:
> L1248: 
> L1249: - tenant, execution, unique step order;
> L1250: - kind, status, timing;
> L1251: - input/output artifact references;
> L1252: - error and usage summaries.
> L1253: 
> L1254: `model_calls` and `tool_calls` provide specialized normalized records for
> L1255: queryability. Their lifecycle events and immutable evidence remain in the event
> L1256: ledger. Tool calls reference the exact tool version and grant used. Secret
> L1257: values are never stored in call arguments or trace payloads.
> L1258: 

## Scope

### In scope

- Coordinate and verify: Create normalized `model_calls` with immutable lifecycle evidence and safe usage/telemetry metadata.
- The focused validation needed to prove: Hidden chain-of-thought is absent and missing/suppressed telemetry is explicit.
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

1. Read `§§10.5, 12.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

- [ ] Hidden chain-of-thought is absent and missing/suppressed telemetry is explicit.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`B-DB-010`](b-db-010-implement-canonical-schema-object-model-calls-normalized-model-call-proj.md)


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
