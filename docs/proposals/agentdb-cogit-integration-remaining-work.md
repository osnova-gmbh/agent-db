# AgentDb–Cogit integration remaining work

Status: active implementation tracker

Supersedes `agentdb-cogit-integration-sprint.md` as the day-to-day execution
tracker. The original document is retained as the completed planning and
authority source.

## 1. Development-stage policy

AgentDb and the Cogit integration are pre-release. Until an explicit release
compatibility boundary is declared:

- there is no product requirement to preserve intermediate migration behavior;
- unmerged migrations may be rewritten, reordered, combined, or removed;
- tests must target the current schema head and current contract;
- populated-migration tests are useful only when they protect current data
  integrity, not because an intermediate schema number is externally supported;
- no task is complete merely because a migration or contract shape exists;
- a task is complete only when its stated behavior, authorization, failure
  semantics, and tests exist.

## 2. Current baseline

PR `#259` merged the foundation through
`000078__context_event_producers`. Its two stale upgrade tests now assert the
current schema head rather than intermediate versions `000072` and `000073`.

The completed foundation contains:

- [x] WS0-T01 through WS0-T05 — authority, operation matrix, lifecycle
      decisions, package ownership, migration/resource allocation;
- [x] WS1-T01 through WS1-T04 — event envelope, atomic attribution, case/task
      producers, worker/execution producers;
- [x] WS2-T01 and WS2-T02 — case relationship contracts and durable intake
      storage;
- [x] WS3-T01, WS3-T02, and WS3-T04 — complete claim contract,
      materialization, and normalized work/dispatch lineage;
- [x] WS4-T01 — normalized signal type and instance contracts;
- [x] WS5-T01 and WS5-T02 — finalized evidence and exact compiled context;
- [x] WS6-T01 — deterministic shadow client generators.

That is 18 completed implementation tasks. Subsequent merges added WS1-T05
through WS1-T08 (Gate 1) and WS2-T03 through WS2-T09 (Gate 2, PR #264 /
`2b424f8`). The live evidence-backed count is **29 / 73**. The remaining
tasks below are partial, blocked, or not started. Schema head is
`000096__case_graph_queries`.

## 3. WS1 — immutable event and reconstruction spine

### WS1-T05 scope reconciliation

- [x] Record that artifact/context/action producer migration is complete in
      `000078`.
- [x] Move signal persistence and ingestion entirely to WS4-T02.
- [x] Keep model-call and tool-call producers in WS5-T03 and WS5-T04.
- [x] Keep wait producers in WS1-T03.
- [x] Remove the obsolete implication that WS1-T05 itself creates signal or
      model/tool producer commands.

### WS1-T06 — authorized event and timeline projection (`000083`)

- [x] Add one authorized projection for tenant, case, task, run, execution, and
      object timelines.
- [x] Enforce case/run/object grants independently of graph reachability.
- [x] Enforce classification, purpose, retention, and object-link visibility.
- [x] Redact hidden payload fields and hidden links without revealing that the
      resource exists.
- [x] Return stable redaction metadata to authorized callers.
- [x] Implement keyset/cursor pagination by canonical stream position.
- [x] Add API operations, database command wrappers, routes, and generated
      contract entries.
- [x] Prove Tenant B receives no existence signal.
- [x] Prove an artifact-only grant does not reveal sibling events.

### WS1-T07 — declared projection rebuild (`000084`)

- [x] Register the exact projections that are rebuildable.
- [x] Implement coordinator-only fenced rebuild into isolated shadow
      projections.
- [x] Prevent work, model, tool, action, timer, or queue dispatch during
      rebuild.
- [x] Compare source and rebuilt commitments before replacement.
- [x] Atomically replace only when commitments match.
- [x] Fail explicitly for unsupported or incomplete history.
- [x] Record rebuild identity, version, source bounds, result, and audit event.

### WS1-T08 — integrity, authorization, redaction, and rebuild tests

- [x] Run multi-stream hash golden vectors against the final event shape.
- [x] Cover concurrent append and reversed stream/object lock order.
- [x] Cover every authorization and non-existence-leak boundary from WS1-T06.
- [x] Cover deterministic rebuild commitments and unsupported-history failure.
- [x] Cover failpoints before and after shadow replacement.
- [x] Close Gate 1 only when one fact has one identity, all links are atomic,
      reads are authorized/redacted, and declared rebuild is proven safe.

## 4. WS2 — intake, arbitrary cases, and graph linking

### WS2-T03 — intake acceptance and quarantine (`000082`)

- [x] Implement authorized intake accept, reject, and quarantine commands.
- [x] Normalize source identity, tenant, artifact commitment, classification,
      and correlation.
- [x] Make duplicate delivery converge on one intake transition.
- [x] Emit attributed intake events with bounded details.
- [x] Add API routes, request/response contracts, command wrappers, and tests.
- [x] Prove malformed or unauthorized input cannot create partial intake state.

### WS2-T04 — pre-case triage admission (`000085`)

- [x] Atomically create triage run, work item, dispatch, grants, event, and
      outbox entry from an accepted intake.
- [x] Bind the finalized intake artifact to the triage claim.
- [x] Resolve the authorized triage deployment and route on the server.
- [x] Make replay return the same semantic identities without double enqueue.
- [x] Prove transaction rollback leaves no work, dispatch, outbox, or events.

### WS2-T05 — immutable resolution candidates and decisions (`000086`)

- [x] Add immutable resolution-candidate and decision storage.
- [x] Store candidate case/object references, confidence, evidence, policy
      version, and quarantine status.
- [x] Ensure candidate graph evidence never grants case authority.
- [x] Record explicit accept/reject/attach/create decisions.
- [x] Add idempotency, immutability, tenant-boundary, and concurrency tests.

### WS2-T06 — atomic attach-or-create resolution (`000094`)

- [x] Resolve an accepted candidate by attaching to an existing case or
      creating a new case.
- [x] Commit case identity, initial state, participants, relationships, intake
      binding, and attributed event atomically.
- [x] Converge concurrent source-key resolution on one case.
- [x] Reject incompatible attach/create requests without revealing another
      tenant's case.
- [x] Preserve explicit authority; graph reachability must not create access.

Dependencies: WS2-T05 and Gate 1 — both satisfied. Merged in PR #264.

### WS2-T07 — optional atomic case-start templates (`000095`)

- [x] Define versioned case-start template contracts.
- [x] Instantiate optional tasks, dependencies, work, dispatch, events, and
      outbox in the same transaction as resolution.
- [x] Make template replay return the same case/work identities.
- [x] Prove crash injection cannot leave a case with half-created startup work.

### WS2-T08 — case graph and timeline queries (`000096`)

- [x] Return authorized participants, related objects, intakes, tasks, runs,
      waits, actions, artifacts, and events.
- [x] Implement bounded keyset pagination for large cases.
- [x] Apply object, classification, purpose, and retention authorization.
- [x] Hide inaccessible graph nodes and links without existence leakage.
- [x] Add high-cardinality and cross-tenant tests.

### WS2-T09 — arbitrary case granularity proof

- [x] Prove one long-lived case can contain many tasks and objects.
- [x] Prove one parent object can participate in many cases.
- [x] Prove nested relationships do not grant authority.
- [x] Prove core behavior contains no Accounts-Payable-specific case
      assumptions.
- [x] Close Gate 2 with an intake-to-resolution-to-query integration test.

## 5. WS3 — semantic queue, attempts, and settlement

### WS3-T03 — same-worker idempotent claim replay (`000088`)

- [ ] Return the same attempt identity and a valid equivalent bearer to the
      same authorized worker.
- [ ] Reject replay by another worker.
- [ ] Rotate or derive replay credentials without storing plaintext tokens in
      idempotency records.
- [ ] Preserve generation, lease, dispatch, and route fencing.
- [ ] Add concurrent same-worker and competing-worker tests.

### WS3-T05 — correct park and checkpoint settlement (`000093`)

- [ ] Require the current attempt fence.
- [ ] Persist checkpoint and wait before releasing attempt and transport.
- [ ] Obsolete the correct dispatch and leave no active lease during a long
      wait.
- [ ] Preserve task-only and run-plus-task attribution.
- [ ] Reject stale park without checkpoint, wait, event, or lifecycle changes.

Dependency: WS5-T05 checkpoint format v2.

### WS3-T06 — deterministic task settlement (`000089`)

- [ ] Define and evaluate task settlement policy when work settles.
- [ ] Prevent one work item from prematurely terminalizing a multi-work task.
- [ ] Keep failed or retryable work from incorrectly completing the task.
- [ ] Keep case completion explicit and separate from task/run settlement.
- [ ] Add complete/fail/retry/cancel race tests.

### WS3-T07 — dependency unblocking (`000090`)

- [ ] Add typed dependency conditions and validation.
- [ ] Evaluate dependency satisfaction under the case lock.
- [ ] Transition blocked tasks to ready exactly once.
- [ ] Create downstream work/dispatch/outbox atomically when policy requires.
- [ ] Reject cycles and cross-case dependencies.
- [ ] Prove concurrent predecessor settlement converges.

### WS3-T08 — exhausted work and attention (`000091`)

- [ ] Apply attempt/backoff budgets and transition exhausted work to `dead`.
- [ ] Obsolete transport instead of silently requeueing forever.
- [ ] Emit attributed attention and normalized signal records.
- [ ] Require explicit authorized redrive with a new generation.
- [ ] Add exhaustion, attention, recoverability, and redrive tests.

Dependency: WS4-T03 recoverability mapping.

### WS3-T09 — cancellation propagation (`000092`)

- [ ] Propagate case/run/task cancellation to new-work admission, waits,
      undispatched work, current attempts, and actions.
- [ ] Request cancellation of current attempts without accepting stale
      settlement.
- [ ] Reconcile uncertain external actions rather than assuming cancellation.
- [ ] Define terminal-success-versus-cancel race precedence.
- [ ] Prove cancellation is idempotent and tenant-scoped.

### WS3-T10 — semantic queue projection

- [ ] Expose authorized work, dispatch, attempt, generation, lease, and
      settlement state without pg-boss internals.
- [ ] Expose queue watermarks and dead-work state.
- [ ] Add authorized redrive operations.
- [ ] Add API contracts, routes, pagination, and operator tests.
- [ ] Close Gate 3 only after park, dependency, exhaustion, cancellation, and
      projection behavior is complete.

## 6. WS4 — signals, waits, timers, and continuation

### WS4-T02 — typed signal ingestion (`000081`)

- [ ] Add durable normalized signal instance storage.
- [ ] Implement authorized internal and external signal ingestion.
- [ ] Record signal type/version, severity, recoverability, source evidence,
      affected objects, status, normalization provenance, and bounded details.
- [ ] Deduplicate an unchanged source signal to one active instance.
- [ ] Create an explicit superseding instance when normalization changes.
- [ ] Emit attributed events and add API/contract/tests.

### WS4-T03 — recoverability-to-controller behavior

- [ ] Define versioned mappings for automatic retry, agent replan, user input,
      operator attention, and nonrecoverable failure.
- [ ] Make coordinator behavior deterministic from the normalized policy.
- [ ] Prevent agents from inferring retry policy from provider/database error
      strings.
- [ ] Add mapping, unknown-version, and controller-action tests.

### WS4-T04 — wait matching and satisfaction (`000097`)

- [ ] Add schema-validated predicates and correlation keys for time, human,
      API, external-status, event, and signal waits.
- [ ] Record the exact satisfying event, signal, or decision.
- [ ] Enforce tenant, case, object, and purpose authorization.
- [ ] Ensure unrelated or unauthorized signals cannot satisfy a wait.
- [ ] Ensure approval timeout never implies approval.

Dependencies: WS4-T02 (open) and WS2-T08 (done — `000096`, PR #264).

### WS4-T05 — exactly one continuation (`000098`)

- [ ] Materialize one higher-generation work item and dispatch from the wait's
      continuation template.
- [ ] Commit canonical state before publishing outbox work.
- [ ] Converge duplicate timer, signal, and coordinator retries.
- [ ] Ensure simultaneous timer and external signal create one continuation.
- [ ] Ensure no old attempt lease is revived.

### WS4-T06 — continuation race tests

- [ ] Prove a virtual six-month wait consumes no live worker.
- [ ] Prove two coordinators converge on one continuation.
- [ ] Prove stale timer/wait claims cannot publish replacement work.
- [ ] Cover signal-versus-timer, cancellation-versus-satisfaction, and retry
      failpoints.
- [ ] Close Gate 4.

## 7. WS5 — artifacts, exact context, and execution trace

### WS5-T03 — model-call intent and result trace (`000079`)

- [ ] Record immutable intent before provider dispatch.
- [ ] Bind execution, attempt fence, request/response artifacts,
      provider/model, timing, usage, status, errors, capture level, and budget
      reference.
- [ ] Reuse one intent across retries.
- [ ] Record incurred usage for failed or cancelled calls.
- [ ] Keep prompts and responses out of ordinary event JSON.
- [ ] Add command/API/contracts and fencing/idempotency tests.

### WS5-T04 — tool-call intent and result trace (`000080`)

- [ ] Record tool/version, grant, arguments artifact, result artifact, status,
      timing, and error.
- [ ] Require current execution/attempt fencing.
- [ ] Represent credentials only by governed secret/account references.
- [ ] Keep unsafe external effects on the action protocol.
- [ ] Ensure trace replay cannot cause an unsafe effect retry.

### WS5-T05 — checkpoint format v2 (`000087`)

- [ ] Store state artifact/hash, deterministic cursor, completed actions,
      pending waits/actions, exact context manifest/snapshot, route and
      compatibility versions, prior execution, and resume format.
- [ ] Add a bounded v1 compatibility reader or stable unsupported-version
      error.
- [ ] Never store Python stacks, live transactions, or credentials.
- [ ] Explicitly fail or migrate incompatible agent/runtime/model/tool/policy
      versions.

### WS5-T06 — reasoning capture and transcript retention

- [ ] Define capture levels `none`, `metadata`, `redacted`, and `full`.
- [ ] Store provider-exposed reasoning only as a separately classified
      artifact.
- [ ] Define redaction, retention, legal-hold, and deletion commitments.
- [ ] Forbid hidden-reasoning requirements and credential capture.
- [ ] Ensure full capture requires explicit governed policy.

### WS5-T07 — searchable transcript projections (`000099`)

- [ ] Index bounded metadata and authorized extracted text/JSON fields.
- [ ] Keep original artifact bytes as immutable truth.
- [ ] Record extractor/index version and source hash.
- [ ] Make reindexing non-mutating.
- [ ] Enforce tenant, classification, purpose, and retention on search.

### WS5-T08 — bind claim and execution to context and trace (`000100`)

- [ ] Replace ephemeral claim-local context IDs with durable authorized
      manifest/snapshot references.
- [ ] Record exact manifest and snapshot at execution start.
- [ ] Require the current attempt fence for model/tool/evidence writes.
- [ ] Link resumed execution to checkpoint, prior execution, current context,
      and new output.
- [ ] Prove stale attempts cannot publish trace evidence.

Dependencies: WS3-T02, WS5-T02, and WS5-T05.

### WS5-T09 — artifact/context/transcript restart tests

- [ ] Prove large prompt/response artifacts survive API, coordinator, and
      object-store restart.
- [ ] Preserve exact byte hash and media type.
- [ ] Reject cross-tenant and over-classification reads without leakage.
- [ ] Prove retention and redaction behavior explicitly.
- [ ] Close Gate 5.

## 8. WS6 — canonical OpenAPI and generated clients

### WS6-T02 — integrate all admitted schemas and operations

- [ ] Integrate event, intake, case, queue, signal, wait, context, model/tool,
      checkpoint, artifact, and resume operations into one source catalog.
- [ ] Ensure every implemented route has exactly one operation.
- [ ] Ensure every operation has an implementation or explicit
      `capability_not_installed`.
- [ ] Encode accurate auth, idempotency, generation, attempt-token, bounds, and
      additive response rules.
- [ ] Remove drift between runtime routes and generated OpenAPI.

Dependencies: Gates 1 through 5.

### WS6-T03 — generate and test the Python client

- [ ] Generate bounded Pydantic models and grouped APIs from AgentDb OpenAPI.
- [ ] Preserve stable errors, correlation IDs, timeouts, cancellation, binary
      artifact transfer, safe retry, and secret redaction.
- [ ] Build and import the wheel on supported Python versions.
- [ ] Run live API tests through the generated client.
- [ ] Prevent known nested schemas from degrading to unbounded dictionaries.

### WS6-T04 — generate and test the TypeScript client

- [ ] Generate modular typed APIs and runtime transport.
- [ ] Preserve abort, timeout, stable errors, binary transfer, retries, and
      redaction.
- [ ] Build under Node 22.
- [ ] Run live API and type-level fixtures.
- [ ] Prevent unsafe POST retry without an idempotency policy.

### WS6-T05 — fixtures and live contract parity

- [ ] Adapt useful Cogit fixture/Prism infrastructure to AgentDb's contract.
- [ ] Make the packaged live API—not mocks—the release authority.
- [ ] Test every runtime-used operation through both generated clients.
- [ ] Prove request/response agreement across runtime validation, OpenAPI,
      generated clients, and live server.

### WS6-T06 — flip canonical clients and release metadata

- [ ] Replace custom external-client outputs only after shadow parity passes.
- [ ] Bind OpenAPI and generated-client digests in the release manifest.
- [ ] Build immutable Python wheel and npm tarball artifacts.
- [ ] Publish the selected package/import names and versions.
- [ ] Retain old custom clients only as bounded rollback artifacts until cutover.
- [ ] Close Gate 6.

## 9. WS7 — Cogit Agent SDK and Runtime migration

### WS7-T01 — pin the AgentDb client candidate

- [ ] Replace Cogit's editable provisional client with the immutable Gate 6
      candidate and digest.
- [ ] Fail closed on incompatible API, schema, queue, SDK, or claim surfaces.
- [ ] Preserve a bounded rollback pin.

Dependency: Gate 6.

### WS7-T02 — runtime client construction and authentication

- [ ] Construct canonical AgentDb clients for principal, pool-worker, attempt,
      artifact, and operator scopes.
- [ ] Translate AgentDb errors and correlation IDs consistently.
- [ ] Redact tokens and credentials from logs and representations.
- [ ] Refuse incompatible release surfaces.

### WS7-T03 — claim translation and active attempt session

- [ ] Translate canonical AgentDb `ClaimResource` parent shapes.
- [ ] Keep attempt bearer and generation inside a bounded active session.
- [ ] Materialize authorized input/context/checkpoint artifacts.
- [ ] Prevent attempt tokens from entering agent context or logs.

### WS7-T04 — heartbeat, park, settlement, and reconciliation

- [ ] Move heartbeat, evidence, checkpoint, park, complete, fail, and cancel to
      canonical AgentDb operations.
- [ ] Handle stale fences as terminal loss of authority.
- [ ] Preserve idempotency and reconcile ambiguous responses.
- [ ] Implement waiting as checkpoint + wait + park.

### WS7-T05 — artifact, context, model, tool, and event seams

- [ ] Connect canonical artifact allocation/upload/finalize/read.
- [ ] Connect exact manifest/snapshot selection.
- [ ] Record model and tool intent/result traces.
- [ ] Separate operational logging from canonical durable events.
- [ ] Apply reasoning/transcript capture policy.

### WS7-T06 — portable coordination protocols in Cogit Agent SDK

- [ ] Define storage-neutral protocols for intake resolution, case lookup or
      creation, task/work creation, waits, checkpoints, park, and settlement.
- [ ] Keep the Agent SDK free of AgentDb client imports.
- [ ] Separate orchestrator authority from executor authority.

### WS7-T07 — implement protocols in Cogit Runtime

- [ ] Implement the portable protocols with canonical AgentDb clients.
- [ ] Add orchestrator-owned intake resolution and case creation.
- [ ] Prevent executors from receiving orchestration credentials.
- [ ] Support pre-case triage and attach-or-create.

### WS7-T08 — persist and restore Cogit loop state

- [ ] Serialize loop state into checkpoint v2 artifacts.
- [ ] Restore cursor, context, pending waits/actions, and prior execution.
- [ ] Resume after process restart without reviving stale attempts.
- [ ] Avoid duplicate model/tool/action effects during resume.

### WS7-T09 — remove duplicate production truth

- [ ] Remove in-memory/local mirrors as authoritative production state.
- [ ] Prohibit dual writes between AgentDb and legacy stores.
- [ ] Fail closed when AgentDb is unavailable.
- [ ] Retain only bounded caches/projections that can be rebuilt.

### WS7-T10 — Cogit runtime tests

- [ ] Run complete unit, Ruff, Pyright, and adapter suites.
- [ ] Cover retry, stale fence, redaction, wait/park, resume, and authority
      separation.
- [ ] Run against canonical AgentDb rather than only fake clients.
- [ ] Close Gate 7.

## 10. WS8 — real-stack proof, cutover, and release

### WS8-T01 — verify Sprint 014 prerequisites

- [ ] Complete applicable production-readiness gates for packaging,
      authentication, PostgreSQL, pg-boss, MinIO, observability, restore, and
      reproducibility.

### WS8-T02 — real Cogit integration harness

- [ ] Run AgentDb API, PostgreSQL, pg-boss, MinIO, OIDC, coordinator, Cogit
      runtime, and a real worker together.
- [ ] Do not substitute Prism, fake clients, or in-memory coordination.

### WS8-T03 — intake, triage, and resolution proof

- [ ] Ingest a real intake, run pre-case triage, resolve attach-or-create, and
      query the authorized case graph.

### WS8-T04 — execution trace and artifact proof

- [ ] Execute real model/tool/action paths with exact context and byte-identical
      artifacts.
- [ ] Navigate execution, events, evidence, calls, and artifacts bidirectionally.

### WS8-T05 — long wait and continuation proof

- [ ] Park for a virtual long wait without a live worker.
- [ ] Satisfy by timer or signal and materialize exactly one continuation.
- [ ] Restore Cogit loop state from checkpoint v2.

### WS8-T06 — fencing, retries, dead work, and cancellation proof

- [ ] Inject stale workers, duplicate requests, exhausted retries,
      cancellation races, and uncertain actions.
- [ ] Prove deterministic outcomes and no duplicated external effects.

### WS8-T07 — event reconstruction and security proof

- [ ] Rebuild declared projections from canonical events.
- [ ] Prove redaction, classification, purpose, retention, and tenant isolation.

### WS8-T08 — independent restart matrix

- [ ] Inject restarts at API, coordinator, worker, PostgreSQL, pg-boss, MinIO,
      model, tool, and action boundaries.
- [ ] Prove state reconstruction and idempotent convergence.

### WS8-T09 — cut over Cogit

- [ ] Make AgentDb the sole production coordination authority.
- [ ] Retire the provisional Cogit contract/client authority.
- [ ] Remove temporary rollback paths after the declared cutover window.

### WS8-T10 — final documentation and release evidence

- [ ] Publish deployment, operation, recovery, upgrade/reset, security, client,
      and integration documentation.
- [ ] Record every gate result and immutable release artifact digest.
- [ ] Close Gate 8 only when the real-stack release and integration are proven.

## 11. Execution order

1. PR `#259` is merged and WS1-T05 scope wording is reconciled.
2. WS1-T06 through WS1-T08 and Gate 1 are complete.
3. WS2-T03 through WS2-T09 and Gate 2 are complete (PR #264 / `2b424f8`).
4. In parallel where resource locks permit, implement:
   - `000079` model-call trace;
   - `000080` tool-call trace;
   - `000081` signal ingestion;
   - `000087` checkpoint v2;
   - `000088` same-worker claim replay;
   - `000089` task settlement.
5. Complete the remaining WS3, WS4, and WS5 verticals through
   migrations `000087`–`000093` and `000097`–`000100`.
6. Pass Gates 3 through 5.
7. Complete WS6 canonical clients and pass Gate 6.
8. Complete WS7 Cogit SDK/runtime migration and pass Gate 7.
9. Complete WS8 real-stack proof, cutover, and release evidence; pass Gate 8.

## 12. Definition of complete

The integration is complete only when:

- every unchecked item in this document is complete;
- Gates 1 through 8 have executable evidence;
- canonical generated Python and TypeScript clients are released and consumed
  by Cogit;
- Cogit uses AgentDb as its sole durable production coordination authority;
- the real-stack restart, fencing, security, and artifact-evidence matrices
  pass;
- no mock, provisional contract, or local in-memory store can make an
  unimplemented production capability appear ready.
