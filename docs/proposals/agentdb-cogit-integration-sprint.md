# Proposal: AgentDb–Cogit coordination integration sprint

Status: completed as the planning and authority source on 2026-09-08

Active implementation tracking moved to
`docs/proposals/agentdb-cogit-integration-remaining-work.md`. This status closes
the planning document; it does not claim that every originally planned task is
implemented.

Target repositories:

- `C:\ai\_experiments\agent-db`
- `C:\cogit\cogit-core\cogit-agent-sdk`
- `C:\cogit\cogit-core\cogit-runtime`
- `C:\cogit\cogit-core\packages\agentdb-contract`
- `C:\cogit\cogit-core\packages\agentdb-client-python`
- `C:\cogit\cogit-core\packages\agentdb-client-ts`

Primary authorities:

- `docs/agentdb-build-spec.md`
- `docs/sprints/014-agentdb-production-readiness/014-agentdb-production-readiness.md`
- `docs/normative/agent.db -- full spec.md` when the build specification is silent

## 1. Purpose

This proposal is an execution plan for making AgentDb the durable coordination
database used by Cogit agents.

It focuses the product around three connected capabilities:

1. cases as abstract, long-running coordination objects;
2. immutable events as attributable process history and reconstruction evidence;
3. semantic queue work as the durable coordination mechanism for dispatch,
   retries, fencing, waits, and continuation.

It also establishes one production API contract and generated Python and
TypeScript clients, then refactors `cogit-runtime` to use that contract for
reads, writes, worker execution, evidence capture, and long-running resume.

The plan is intentionally divided into small outcomes that a coordinating agent
can delegate to low-context subagents. It is one proposal document, not a new
factory manifest or replacement ticket repository.

## 2. Authority and execution precondition

The active build specification currently says:

- it is the sole implementation authority for the next release;
- intake, signals, model-call accounting, and parts of the full context policy
  model are deferred;
- product work must not create another generated ticket corpus;
- work should be delivered as vertical behavior rather than duplicated schema,
  command, route, and test tickets.

This proposal intentionally requests some of those deferred capabilities because
they are required for the Cogit integration described here.

Therefore:

1. no implementation agent may silently treat this proposed document as an
   override;
2. acceptance of this proposal must be followed by one explicit amendment to
   `docs/agentdb-build-spec.md`;
3. that amendment must name the newly admitted scope and preserve every locked
   integrity, tenant-isolation, idempotency, fencing, and action-safety rule;
4. Sprint 014 remains authoritative for standalone packaging, authentication,
   object storage, process composition, observability, restore, and release
   reproducibility;
5. this sprint extends Sprint 014; it does not reimplement its already assigned
   production-readiness work.

## 3. Product decisions

### 3.1 Cases are abstract

A case is an object-backed durable coordination identity. AgentDb does not
decide whether a case represents:

- a department or operating process;
- one invoice or a collection of invoices;
- a project, incident, claim, customer engagement, conversation, or review;
- a parent program or a leaf matter;
- a short interaction or years of work.

The caller chooses case granularity. Case types, typed relationships, state,
completion policy, permissions, classification, and retention provide the
structure required by each use case.

The implementation must not encode an Accounts Payable-specific or
invoice-per-case assumption.

### 3.2 Identity lifetimes remain distinct

The following identities are not aliases:

```text
case
  -> task
    -> work item
      -> queue dispatch
        -> work attempt
          -> execution
            -> checkpoint, steps, calls, and evidence
```

A run may participate in this chain as run-only or run-plus-task orchestration.
An execution never becomes a case. A transport job never becomes semantic work.
A terminal attempt, execution, run, or task never closes a case implicitly.

### 3.3 Events are durable facts, not arbitrary logs

Every accepted durable transition emits one typed event with:

- immutable type and payload-schema version;
- actor and effective principal;
- correlation and causation;
- all affected object links;
- membership in every applicable tenant, case, task, run, and execution stream;
- bounded facts;
- artifact references and hashes for large or sensitive bodies;
- classification and retention commitments.

Operational logs, metrics, spans, HTTP diagnostics, and debug output remain in
the observability system. They are not canonical process history.

One accepted fact must not be duplicated merely to place it in multiple streams.

### 3.4 Reconstruction uses a hybrid model

AgentDb uses:

- immutable events for accepted facts and ordering;
- immutable state versions, checkpoints, decisions, and artifact commitments for
  exact evidence;
- mutable typed tables as query projections;
- declared reducers for projections that support rebuild.

Projection rebuild never redispatches historical queue work, model calls, or
external actions. A new execution or action is created when work must be
performed again.

### 3.5 Queue transport is subordinate to semantic work

`work_items`, `queue_dispatches`, and `work_attempts` are durable AgentDb state.
pg-boss supplies atomic transport and delayed delivery only.

Completion does not delete semantic records. Dispatches become settled,
obsolete, superseded, or dead. Transport jobs may be acknowledged and cleaned
according to queue policy after semantic settlement.

### 3.6 Pre-case triage is supported

Incoming material may require agent work before a case has been selected.

The supported flow is:

```mermaid
flowchart TD
    trigger["Message, API, upload, user, or schedule"] --> inbox["Inbox receipt and raw artifact"]
    inbox --> intake["Typed case intake"]
    intake --> triageRun["Case-less triage run"]
    triageRun --> triageWork["Semantic triage work"]
    triageWork --> triageDispatch["Queue dispatch"]
    triageDispatch --> orchestrator["Cogit orchestrator execution"]
    orchestrator --> resolution["Ignore, quarantine, attach, or create"]
    resolution --> caseRoot["Abstract case"]
    caseRoot --> task["Case task"]
    task --> work["Executable work"]
    work --> executor["Cogit executor execution"]
    executor --> evidence["Events, context, artifacts, checkpoint, or result"]
    evidence --> waitNode["Optional durable wait"]
    waitNode -->|"Signal or timer"| work
```

A direct trusted caller may also create a case without intake or triage.

### 3.7 Case creation does not imply one universal workflow

`create_case` creates the case, initial state, participants, `case.created`, and
required outbox notifications.

It does not universally enqueue agent work.

Typed compound commands such as `resolve_case_intake` or `start_case` may
atomically create:

```text
case + tasks + work items + dispatches + events + outbox records
```

Database triggers do not infer workflows. API handlers do not perform
crash-prone multi-call composition for one logical commitment.

### 3.8 Model inputs and outputs are durable evidence

AgentDb stores or references:

- exact compiled model input;
- exact model response;
- provider request and response envelopes where policy allows;
- tool arguments and results;
- execution checkpoints and results;
- provider-exposed reasoning when capture policy allows it;
- concise governed decision rationale.

Bodies are immutable artifacts with original media type and byte hash. Events
contain references, hashes, capture level, and bounded metadata rather than full
bodies.

Small content may use a bounded inline representation. Large bodies use the
configured object store. Searchable JSONB or text indexes are derived
projections; they do not replace exact original bytes.

Credentials, bearer tokens, attempt tokens, secret values, and provider keys are
never stored in event, context, artifact, queue, error, or log bodies. Governed
secret references are allowed.

AgentDb does not require unavailable hidden chain-of-thought. If a provider
returns reasoning content and policy permits retention, it is treated as a
restricted artifact rather than privileged truth.

### 3.9 One contract authority, multiple generated clients

The editable semantic and wire source is `@agentdb/contracts` in the AgentDb
repository.

The generated OpenAPI document, Python client, TypeScript client, fixtures, and
release manifest are subordinate release artifacts.

Cogit's current hand-written OpenAPI and generated clients are:

- compatibility inputs;
- consumer-requirement evidence;
- sources for generator configuration, templates, retries, redaction, and
  ergonomic runtime wrappers.

They are not a third semantic authority.

The old generated model trees must not be copied into AgentDb and declared
canonical. AgentDb adopts the mature generator machinery and regenerates clients
from the reconciled AgentDb OpenAPI.

### 3.10 Runtime owns AgentDb transport

`cogit-runtime` imports the released AgentDb Python client.

It owns:

- client construction and version checks;
- principal/service, pool-worker, and attempt authentication;
- retries and timeout policy;
- claim translation;
- heartbeat and settlement;
- event, artifact, context, model-call, and checkpoint writes;
- waits, park, and resume;
- stable error translation;
- recovery and reconciliation behavior.

`cogit-agent-sdk` remains storage-neutral. It may define portable protocols such
as `RunHandle` and `CoordinationHandle`.

Agent code normally receives those protocols rather than raw AgentDb
credentials. AgentDb-native agents may use the generated client explicitly only
when the deployment accepts that coupling and provides separately scoped
authority.

## 4. Current verified implementation gaps

The existing implementation proves substantial SQL and adapter behavior, but
the following gaps block the target:

- the current event helper supports one object and one stream per event;
- commands sometimes create duplicate events to populate multiple streams;
- event read projections do not yet apply complete classification-aware
  redaction;
- no case-intake, resolution-candidate, or normalized signal model is shipped;
- case creation and task creation do not create initial work;
- claim responses omit case/task identity, exact input, context snapshot, and
  resumable checkpoint data needed by a generic Cogit worker;
- same-worker claim replay behavior conflicts with intended idempotent
  redelivery;
- task-only park can emit an event without a subject;
- wait satisfaction and timer expiry do not automatically create continuation
  work;
- attempt settlement does not deterministically settle linked tasks;
- dependency successors are not automatically unblocked;
- exhausted work does not become durable dead work with attention;
- case cancellation does not fully propagate to eligible waits and work;
- evidence metadata can be created from a hash without proving durable bytes
  exist;
- compiled context snapshots retain hashes and inline output but not the exact
  rendered artifact and all compiler/model/tokenizer/redaction provenance;
- no normalized model-call or tool-call trace tables and commands exist;
- the current AgentDb Python client loses nested typing compared with Cogit's
  standard-generated Pydantic client;
- `cogit-runtime` targets provisional operation names, paths, authentication,
  and models;
- the AgentDb production profile in `cogit-runtime` still has local/in-memory
  sources of case, event, and checkpoint truth.

## 5. Scope

### 5.1 In scope

- authority amendment and contract reconciliation;
- event multi-attribution, stream membership, redaction, and declared rebuild;
- case intake, pre-case triage, resolution, linking, and initial work;
- case/task/work/dispatch/attempt/execution lifecycle corrections;
- waits, signals, timers, continuation, dead work, and attention;
- exact context, prompt, response, tool, checkpoint, and artifact evidence;
- complete claim payload and resumable worker contract;
- standard-generated Python and TypeScript clients;
- Cogit Agent SDK portable coordination seams;
- Cogit Runtime AgentDb adapter refactor;
- removal of duplicate production truth;
- real-stack, restart-safe, tenant-isolated integration proof;
- compatibility cutover and release documentation.

### 5.2 Existing Sprint 014 scope reused as prerequisite

Do not duplicate these tasks in this sprint:

- production API and coordinator process composition;
- OIDC and service authentication;
- S3-compatible storage and MinIO standalone topology;
- production telemetry exporters and operational runbooks;
- isolated backup/restore and recovery-freeze proof;
- clean packaged release verification.

Agents consume the corresponding Sprint 014 outputs and report blockers against
that sprint.

### 5.3 Out of scope

- prescribing business-specific case granularity;
- implementing an Accounts Payable domain model;
- replacing pg-boss;
- a general workflow language;
- arbitrary client event append;
- automatic replay of external side effects;
- storing credentials or secrets;
- guaranteeing identical model output on resume;
- requiring hidden chain-of-thought;
- cross-tenant shared case state;
- generic production schema mutation by agents;
- maintaining two production contracts indefinitely.

## 6. Definition of done

The sprint is complete only when:

1. one accepted authority chain defines semantics, schemas, OpenAPI, both
   clients, and runtime behavior;
2. AgentDb publishes a versioned Python wheel and TypeScript package generated
   from that chain;
3. `cogit-runtime` imports the released Python client and no mock contract is in
   its production path;
4. a real incoming item can be deduplicated, triaged before case resolution,
   ignored/quarantined or attached to a new/existing case, and followed by
   executable case work;
5. claim returns all authorized input, routing, context, and resume information
   required by the runtime;
6. one event can appear in all applicable streams with multiple object links and
   one immutable identity;
7. exact prompt, response, tool, checkpoint, and result artifacts survive
   service and object-store restart;
8. a long wait retains no worker process, queue lease, or active attempt and
   produces exactly one continuation when satisfied;
9. stale or replaced attempts cannot mutate evidence, artifacts, actions, or
   outcomes;
10. task/work settlement, dependency unblocking, dead work, attention, and case
    completion follow explicit deterministic policies;
11. supported projections can be rebuilt from immutable facts without
    redispatching work or effects;
12. AgentDb is the sole production writer for cases, work, attempts, executions,
    waits, checkpoints, canonical events, context, and artifacts;
13. Tenant B cannot observe, infer, or mutate Tenant A's IDs, events, context,
    artifacts, cases, or work;
14. API, coordinator, runtime, PostgreSQL, pg-boss, and object store can restart
    independently without loss of canonical state;
15. all AgentDb and Cogit focused tests, type checks, contract drift checks, and
    real-stack acceptance gates pass.

## 7. Dispatcher operating rules

### 7.1 Unit of delegation

- Dispatch one task below to one subagent.
- Do not assign an entire workstream to a low-context agent.
- A task owns one observable outcome and one bounded write set.
- The dispatcher remains responsible for cross-task integration.
- Subagents do not expand scope or create follow-up architecture without
  reporting the decision.

### 7.2 Required subagent return

Every subagent returns:

- files changed;
- behavior implemented;
- focused tests run and exact result;
- generated artifacts changed;
- migration or compatibility implications;
- remaining blockers;
- no claim of completion without observable proof.

### 7.3 Repository and commit discipline

- Cross-repository work is never placed in one commit.
- AgentDb authority and server changes merge before Cogit consumer cutover.
- Generated outputs merge with the source and pinned generator that produced
  them.
- Do not commit unrelated existing work.
- Do not commit credentials, `.env` files, virtual environments, caches, build
  output, or local object-store data.
- Do not force-push, squash, rebase, or bypass hooks and required checks.

### 7.4 Exclusive resource locks

Tasks sharing any resource below must not run concurrently:

- `authority:build-spec`
- `schema:migration-sequence`
- `database:event-core`
- `database:case-core`
- `database:worker-core`
- `database:context-core`
- `contract:source-registry`
- `contract:operation-catalog`
- `contract:generated-artifacts`
- `api:route-registry`
- `coordinator:scheduler`
- `artifact:storage-contract`
- `release:manifest`
- `cogit:agent-sdk-contracts`
- `cogit:runtime-agentdb`
- `cogit:python-client`
- `cogit:typescript-client`
- `stack:standalone-compose`

### 7.5 Migration allocation

Before parallel SQL work:

1. read the actual migration head;
2. reserve one immutable migration slot per SQL-owning task;
3. record the allocation in the sprint execution log;
4. never let two subagents create the same version;
5. never edit a released migration;
6. make forward corrections in a new migration.

### 7.6 Generated-contract discipline

Feature agents edit source schemas and operation fragments only.

One integration task per wave owns:

- OpenAPI regeneration;
- Python regeneration;
- TypeScript regeneration;
- release-manifest digest changes;
- generated drift tests.

This prevents every feature branch from conflicting on generated output.

## 8. Dependency waves

### Wave 0: authority and baseline

Run WS0. No product code changes begin before Gate 0.

### Wave 1: independent foundations

After Gate 0, begin in parallel where resource locks permit:

- WS1 event model foundations;
- WS2 case/intake storage and command design;
- WS3 worker claim and settlement foundations;
- WS4 signal and continuation foundations;
- WS5 artifact/context/model-trace foundations;
- WS6 shadow client generators.

### Wave 2: vertical behavior

Complete domain commands, routes, adapters, and focused PostgreSQL tests within
WS1–WS5. Serialize tasks that share contract or route registries.

### Wave 3: contract and client release

Integrate all source-contract changes, generate clients, run live contract
parity, and publish an immutable candidate.

### Wave 4: Cogit consumer migration

Refactor `cogit-agent-sdk` and `cogit-runtime` against the candidate client.

### Wave 5: real-stack proof and cutover

Run restart, replay, security, compatibility, and one-writer gates. Retire the
provisional Cogit contract only after every cutover gate passes.

## 9. Workstream WS0 — authority, inventory, and execution controls

### WS0-T01 — Accept scope and amend the active build specification

Dependencies: none

Resources: `authority:build-spec`

Outcome:

- record that intake, normalized signals, model/tool trace evidence, complete
  claim context, and Cogit runtime integration are admitted scope;
- state how this proposal supplements Sprint 014 without restoring the archived
  Sprint 001 factory plan;
- preserve locked decisions and vertical-delivery rules.

Likely writes:

- `docs/agentdb-build-spec.md`
- `docs/sprints/014-agentdb-production-readiness/014-agentdb-production-readiness.md`

Acceptance:

- no admitted feature remains simultaneously listed as deferred;
- authority order is unambiguous;
- the same behavior is not duplicated as separate competing sprint ownership.

### WS0-T02 — Build the cross-repository operation matrix

Dependencies: WS0-T01

Resources: none

Outcome:

- inventory AgentDb server operations, generated OpenAPI operations, both
  AgentDb clients, Cogit's provisional OpenAPI, both Cogit clients, and every
  `cogit-runtime` call;
- classify each operation as keep, rename, add, remove, compatibility-only, or
  deferred;
- include paths, operation IDs, auth class, headers, request/response models,
  idempotency, and consumer.

Likely writes:

- `docs/proposals/evidence/agentdb-cogit-operation-matrix.md`

Acceptance:

- every runtime call maps to one target operation or an explicit removal;
- incompatible same-version surfaces are identified;
- no operation is adopted solely because one generated client already contains
  it.

### WS0-T03 — Record schema and lifecycle reconciliation decisions

Dependencies: WS0-T01

Resources: `authority:build-spec`

Outcome:

- reconcile simplified implemented case/task/work/attempt states with the
  accepted target;
- decide which projections are event-rebuildable;
- define task settlement, case completion, wait continuation, dead work, claim
  replay, and cancellation semantics;
- retain arbitrary case granularity.

Likely writes:

- `docs/agentdb-build-spec.md`
- this proposal's execution evidence directory

Acceptance:

- no implementation task must invent a lifecycle transition;
- each transition names command authority, event, projection updates, and
  idempotent replay result.

### WS0-T04 — Decide package names, import paths, and release ownership

Dependencies: WS0-T02

Resources: `contract:source-registry`, `release:manifest`

Outcome:

- select final Python distribution and import package names;
- select final TypeScript package name;
- define AgentDb as the sole publisher;
- define temporary Cogit path pins and eventual immutable wheel/tarball pins;
- define deprecation behavior for existing `0.1.0` packages.

Likely writes:

- `docs/agentdb-build-spec.md`
- package/release documentation

Acceptance:

- two incompatible packages cannot both present themselves as the same
  production version;
- runtime migration can proceed without copying generated source manually.

### WS0-T05 — Allocate migration slots and resource ownership

Dependencies: WS0-T03

Resources: `schema:migration-sequence`

Outcome:

- reserve migration slots for WS1–WS5 SQL tasks;
- publish the exact resource-lock and branch ownership map used by the
  dispatcher.

Acceptance:

- every SQL task has a unique slot;
- parallel tasks have non-overlapping writes or an explicit serialization edge.

### Gate 0 — Baseline ready

Dependencies: WS0-T02, WS0-T03, WS0-T04, WS0-T05

Pass conditions:

- authority amendment accepted;
- operation matrix complete;
- lifecycle decisions complete;
- package ownership decided;
- migration and resource map collision-free.

## 10. Workstream WS1 — immutable event and reconstruction spine

### WS1-T01 — Define the event-envelope and attribution contract

Dependencies: Gate 0

Resources: `contract:source-registry`

Outcome:

- define one versioned event envelope supporting multiple object links, multiple
  stream memberships, classification, retention commitment, bounded payload,
  optional payload artifact, correlation, causation, and source identity.

Acceptance:

- the schema represents one fact in tenant, case, task, run, and execution
  streams without duplicating the event;
- credentials and body content are structurally excluded from ordinary event
  payloads.

### WS1-T02 — Implement multi-object and multi-stream atomic append

Dependencies: WS1-T01, WS0-T05

Resources: `database:event-core`, `schema:migration-sequence`

Outcome:

- add the internal SQL append primitive;
- validate same-tenant links;
- acquire stream locks in stable order;
- append one event and all positions atomically;
- preserve hash-chain golden-vector compatibility or version it explicitly.

Likely writes:

- new `migrations/core/*__event_multi_attribution.sql`
- event command helpers

Acceptance:

- rollback leaves no partial links or stream entries;
- repeated source identity is idempotent;
- concurrent reversed stream input cannot deadlock under the documented order.

### WS1-T03 — Migrate case and task event producers

Dependencies: WS1-T02

Resources: `database:case-core`, `schema:migration-sequence`

Outcome:

- emit one event linked to case, task, participant, wait, attention, and related
  objects as applicable;
- remove duplicate per-stream emission.

Acceptance:

- case timeline retains complete ordering;
- task events appear in case and task views using one event ID.

### WS1-T04 — Migrate run, work, attempt, and execution event producers

Dependencies: WS1-T02

Resources: `database:worker-core`, `schema:migration-sequence`

Outcome:

- attribute events across run, case, task, work, attempt, execution, and tenant
  audit streams;
- preserve worker fencing on every write.

Acceptance:

- run-plus-task execution produces one causally connected trace;
- task-only park and settlement always have a valid subject.

### WS1-T05 — Migrate artifact, context, and action producers

Dependencies: WS1-T02

Resources: `database:context-core`, `schema:migration-sequence`

Outcome:

- attach evidence artifacts, manifests, snapshots, and actions to their causing
  event and affected objects;
- keep wait producers in WS1-T03, signal persistence and ingestion in WS4-T02,
  and model/tool call producers in WS5-T03 and WS5-T04.

Acceptance:

- a trace can navigate from execution event to evidence and back without
  embedding artifact bodies.

### WS1-T06 — Implement authorized event and timeline projection

Dependencies: WS1-T03, WS1-T04, WS1-T05

Resources: `database:event-core`, `api:route-registry`

Outcome:

- enforce case/run/object grants, classification, purpose, retention, and
  object-link visibility;
- redact payload fields and hidden links without leaking resource existence;
- provide cursor pagination by stream position.

Acceptance:

- Tenant B receives no existence signal;
- an artifact-only grant reveals no sibling events;
- authorized readers receive stable redaction metadata.

### WS1-T07 — Define and implement declared projection rebuild

Dependencies: WS1-T03, WS1-T04

Resources: `database:event-core`, `coordinator:scheduler`

Outcome:

- register which projections support rebuild;
- implement coordinator-only, fenced rebuild into isolated shadow projections;
- compare rebuilt commitments before replacement;
- prohibit work, model, tool, or action dispatch during rebuild.

Acceptance:

- rebuilt supported case/task/run projections match source commitments;
- unsupported history fails explicitly;
- no external effect or queue publication occurs.

### WS1-T08 — Add event integrity, redaction, and rebuild tests

Dependencies: WS1-T06, WS1-T07

Resources: none

Acceptance:

- multi-stream hash vectors pass;
- concurrent append tests pass;
- redaction and negative authorization tests pass;
- projection rebuild produces deterministic commitments.

### Gate 1 — Event spine ready

Dependencies: WS1-T08

Pass conditions:

- one fact has one event identity;
- all applicable links and streams are atomic;
- reads are authorized and redacted;
- declared rebuild is safe and proven.

## 11. Workstream WS2 — intake, arbitrary cases, and graph linking

### WS2-T01 — Complete case-type and typed relationship contracts

Dependencies: Gate 0

Resources: `database:case-core`, `contract:source-registry`

Outcome:

- define bounded case state, lifecycle policy reference, completion policy,
  classification, retention, and relationship constraints;
- support user-selected case granularity without a domain-specific schema.

Acceptance:

- one case can link many business objects and one object can participate in
  multiple authorized cases;
- arbitrary graph reachability never grants authority.

### WS2-T02 — Add durable inbox and case-intake storage

Dependencies: WS0-T05

Resources: `database:case-core`, `schema:migration-sequence`

Outcome:

- persist transport receipt, deduplication identity, raw artifact reference,
  source metadata, acceptance state, and quarantine status;
- separate inbox transport from typed intake.

Acceptance:

- duplicate delivery creates one accepted intake;
- missing or mismatched artifact commitment fails closed.

### WS2-T03 — Implement intake acceptance and quarantine vertical

Dependencies: WS2-T02, WS1-T02

Resources: `database:case-core`, `contract:operation-catalog`,
`api:route-registry`

Outcome:

- add typed commands, database wrappers, HTTP schemas/routes, events, and
  focused PostgreSQL tests for accept, reject, and quarantine.

Acceptance:

- each state transition is idempotent and attributed;
- invalid or ambiguous input cannot create a case accidentally.

### WS2-T04 — Implement pre-case triage run and work admission

Dependencies: WS2-T03

Resources: `database:case-core`, `database:worker-core`,
`contract:operation-catalog`

Outcome:

- create run-only triage work linked explicitly to the intake and input artifact;
- resolve an authorized orchestrator route;
- create dispatch, events, grants, reservations where applicable, and outbox
  atomically.

Acceptance:

- triage can execute before a case exists;
- claim reveals the intake and artifact through authorized references;
- duplicate admission cannot enqueue two logical triage jobs.

### WS2-T05 — Implement immutable resolution candidates and decisions

Dependencies: WS2-T03, WS2-T04

Resources: `database:case-core`, `schema:migration-sequence`

Outcome:

- record candidate case IDs or a create proposal, confidence, resolver version,
  evidence, and accepted/rejected outcome;
- preserve prior candidates when the decision changes.

Acceptance:

- low-confidence or conflicting resolution creates attention or quarantine;
- candidate evidence cannot confer case access.

### WS2-T06 — Implement atomic attach-or-create resolution

Dependencies: WS2-T01, WS2-T05, Gate 1

Resources: `database:case-core`, `contract:operation-catalog`,
`api:route-registry`

Outcome:

- attach an intake to an authorized existing case or create a new case;
- create initial state and participants;
- link raw and derived evidence;
- emit one multi-attributed resolution event.

Acceptance:

- source-key races converge on one case or an explicit conflict;
- no accepted intake remains half-attached;
- direct case creation remains supported without intake.

### WS2-T07 — Implement optional atomic case-start templates

Dependencies: WS2-T06, WS3-T04

Resources: `database:case-core`, `database:worker-core`

Outcome:

- allow a case-type/versioned start policy to instantiate tasks, work, dispatch,
  events, and outbox in the same commitment as resolution;
- keep ordinary `create_case` free of universal queue side effects.

Acceptance:

- crash injection proves all-or-nothing case and initial work;
- replay returns the original case/work identities.

### WS2-T08 — Implement case graph and timeline queries

Dependencies: WS2-T06, WS1-T06

Resources: `database:case-core`, `api:route-registry`

Outcome:

- provide authorized case projection, participants, related objects, intakes,
  tasks, runs, waits, actions, artifacts, and keyset timeline queries.

Acceptance:

- high-cardinality results paginate;
- hidden objects and events do not leak;
- query shape does not assume a particular case granularity.

### WS2-T09 — Prove arbitrary case granularity

Dependencies: WS2-T07, WS2-T08

Resources: none

Acceptance:

- tests cover one long-lived case with many tasks and objects;
- tests cover many cases related to one parent object;
- tests cover nested relationships without treating relationship reachability as
  authorization;
- no Accounts Payable-specific invariant appears in core code.

### Gate 2 — Intake and cases ready

Dependencies: WS2-T09

## 12. Workstream WS3 — semantic queue, attempts, and settlement

### WS3-T01 — Define the complete claim payload

Dependencies: Gate 0, WS0-T02

Resources: `contract:source-registry`

Outcome:

- define server-derived work, dispatch, attempt, generation, lease, route,
  case/task/run, input artifact, context manifest/snapshot, checkpoint, prior
  execution, and compatibility fields;
- define which content is returned inline and which requires authorized fetch.

Acceptance:

- `cogit-runtime` can construct execution input without trusting queue payload
  fields or caller-supplied tenant identity.

### WS3-T02 — Implement complete claim materialization

Dependencies: WS3-T01, WS0-T05

Resources: `database:worker-core`, `schema:migration-sequence`

Outcome:

- lock and validate dispatch/work/routing;
- derive tenant and immutable route;
- create attempt/token hash/generation;
- return the complete authorized claim.

Acceptance:

- case-less triage, task-only, run-only, and run-plus-task shapes pass;
- stale or mismatched dispatches create no attempt.

### WS3-T03 — Restore idempotent same-worker claim replay

Dependencies: WS3-T02

Resources: `database:worker-core`

Outcome:

- define and implement safe replay for an identical current claim by the same
  authenticated worker;
- never disclose stored plaintext tokens;
- reject another worker or changed request.

Acceptance:

- redelivery obtains the same active attempt identity and a valid equivalent
  bearer result;
- competing workers cannot share authority.

### WS3-T04 — Normalize work creation and dispatch commands

Dependencies: Gate 0

Resources: `database:worker-core`, `contract:operation-catalog`

Outcome:

- provide explicit task-only, run-only, and run-plus-task creation;
- create deterministic dispatch identity and queue-publication outbox;
- prohibit parentless and case-only work.

Acceptance:

- duplicate publication is harmless;
- semantic work commits before queue I/O;
- queue names and vendor identifiers remain server-internal.

### WS3-T05 — Correct park and checkpoint settlement

Dependencies: WS3-T02, WS5-T05

Resources: `database:worker-core`, `database:context-core`

Outcome:

- require current fence;
- persist checkpoint/wait commitments before releasing attempt and transport;
- ensure task-only work has valid event attribution;
- obsolete the correct dispatch.

Acceptance:

- no active attempt or transport lease remains during a long wait;
- stale park cannot replace current state.

### WS3-T06 — Implement deterministic task settlement

Dependencies: WS3-T04, WS1-T04

Resources: `database:worker-core`, `database:case-core`

Outcome:

- evaluate linked task policy when work settles;
- update task projection only when the required work outcome is sufficient;
- keep case completion explicit.

Acceptance:

- one task can require multiple work items without premature success;
- failed/retryable work does not incorrectly terminalize the task.

### WS3-T07 — Implement dependency unblocking

Dependencies: WS3-T06

Resources: `database:case-core`

Outcome:

- transition blocked successors when their typed dependency conditions become
  satisfied;
- emit events and optional work-start outbox atomically under the case lock.

Acceptance:

- concurrent predecessor settlement produces one ready transition;
- cycles and cross-case edges remain rejected unless separately admitted.

### WS3-T08 — Implement exhausted work and attention

Dependencies: WS3-T04, WS4-T03

Resources: `database:worker-core`, `database:case-core`

Outcome:

- enforce attempt/backoff budget;
- transition exhausted work to `dead`;
- obsolete transport;
- create an attributed attention item and signal.

Acceptance:

- dead work is retained and inspectable;
- redrive requires explicit authority and creates a new generation.

### WS3-T09 — Implement cancellation propagation

Dependencies: WS3-T06

Resources: `database:worker-core`, `database:case-core`

Outcome:

- case/run/task cancellation blocks new work;
- cancels eligible waits and undispatched work;
- requests current attempt cancellation;
- moves uncertain actions to reconciliation rather than false cancellation.

Acceptance:

- terminal success and cancellation race has one winning event set;
- stale workers cannot settle after cancellation.

### WS3-T10 — Expose the semantic queue projection

Dependencies: WS3-T03, WS3-T08

Resources: `contract:operation-catalog`, `api:route-registry`

Outcome:

- expose work/dispatch/attempt status, watermarks, dead work, and authorized
  redrive without exposing pg-boss internals.

Acceptance:

- operators can explain queued, claimed, parked, settled, obsolete, and dead
  work from AgentDb state alone.

### Gate 3 — Queue and settlement ready

Dependencies: WS3-T05, WS3-T07, WS3-T08, WS3-T09, WS3-T10

## 13. Workstream WS4 — signals, waits, timers, and continuation

### WS4-T01 — Define normalized signal types and instances

Dependencies: Gate 0

Resources: `contract:source-registry`, `database:case-core`

Outcome:

- define immutable signal-type versions and normalized signal instances;
- include severity, recoverability, source evidence, affected objects, status,
  and supersession.

Acceptance:

- signals do not replace events;
- raw provider/database strings are not agent recovery policy.

### WS4-T02 — Implement typed signal ingestion

Dependencies: WS4-T01, WS1-T02

Resources: `database:case-core`, `contract:operation-catalog`,
`api:route-registry`

Outcome:

- ingest authorized external/internal conditions with deduplication,
  normalization provenance, event attribution, and bounded details.

Acceptance:

- duplicate source signal creates one active normalized signal;
- changed normalization creates a superseding signal.

### WS4-T03 — Map recoverability to controller behavior

Dependencies: WS4-T02

Resources: `coordinator:scheduler`

Outcome:

- implement bounded mappings for automatic retry, agent replan, user input,
  operator attention, and nonrecoverable failure.

Acceptance:

- controller behavior is deterministic and versioned;
- agents do not infer retry behavior from untyped errors.

### WS4-T04 — Implement wait matching and satisfaction

Dependencies: WS4-T02, WS2-T08

Resources: `database:case-core`

Outcome:

- match time, human, API, external-status, and event/signal waits using
  schema-validated predicates and correlation keys;
- record the satisfying event or decision.

Acceptance:

- unauthorized or unrelated signals cannot satisfy a wait;
- approval timeout never implies approval.

### WS4-T05 — Materialize exactly one continuation

Dependencies: WS4-T04, WS3-T04

Resources: `database:worker-core`, `coordinator:scheduler`

Outcome:

- create one higher-generation work item/dispatch from the wait continuation
  template;
- write outbox after canonical commitment;
- handle duplicate timers, signals, and coordinator retries.

Acceptance:

- simultaneous timer and external signal create one continuation;
- no old attempt lease is revived.

### WS4-T06 — Add timer, wait, and continuation race tests

Dependencies: WS4-T05

Resources: none

Acceptance:

- virtual six-month wait consumes no live worker;
- two coordinators converge;
- stale timer/wait claims cannot publish replacement work.

### Gate 4 — Durable continuation ready

Dependencies: WS4-T06

## 14. Workstream WS5 — artifacts, exact context, and execution trace

### WS5-T01 — Require finalized bytes for canonical evidence

Dependencies: Gate 0

Resources: `artifact:storage-contract`, `database:context-core`

Outcome:

- remove hash-only placeholder artifact creation;
- require finalized, tenant-matched bytes and SHA-256 before evidence linking;
- preserve fenced upload/finalize behavior.

Acceptance:

- no committed evidence artifact can reference missing bytes;
- hash, size, media type, classification, and storage handle agree.

### WS5-T02 — Persist exact compiled-context artifacts

Dependencies: WS5-T01

Resources: `database:context-core`, `contract:source-registry`

Outcome:

- bind snapshot to manifest, execution, rendered artifact, hash, item versions,
  policy/binding versions, template/compiler/model/tokenizer versions, token and
  byte counts, and redaction result.

Acceptance:

- retrieved bytes equal what was sent;
- a snapshot never substitutes current mutable context for historical versions.

### WS5-T03 — Add model-call intent and result trace

Dependencies: WS5-T01, WS1-T02

Resources: `database:context-core`, `contract:operation-catalog`

Outcome:

- record immutable intent before provider dispatch;
- link request/response artifacts, provider/model, timing, usage, capture level,
  status, errors, and budget reference when available.

Acceptance:

- retries reuse one model-call intent;
- failed/cancelled calls record incurred provider usage;
- no prompt or response body enters ordinary event JSON.

### WS5-T04 — Add tool-call intent and result trace

Dependencies: WS5-T01, WS1-T02

Resources: `database:context-core`, `contract:operation-catalog`

Outcome:

- record tool version, grant, arguments artifact, result artifact, status,
  timing, and error;
- keep external effects on the governed action protocol.

Acceptance:

- credentials are represented only by secret/account references;
- unsafe effect retries cannot arise from tool-trace replay.

### WS5-T05 — Introduce checkpoint format v2

Dependencies: WS5-T01, WS5-T02

Resources: `database:context-core`

Outcome:

- store state artifact/hash, deterministic cursor, completed actions, pending
  waits/actions, context manifest/snapshot, route and compatibility versions,
  prior execution, and resume format;
- retain a bounded compatibility reader for v1 or fail with a stable error.

Acceptance:

- checkpoint never stores a Python stack or live transaction;
- incompatible agent/runtime/model/tool/policy versions fail or migrate
  explicitly.

### WS5-T06 — Define reasoning capture and transcript retention

Dependencies: WS5-T03

Resources: `contract:source-registry`

Outcome:

- define capture levels `none`, `metadata`, `redacted`, and `full`;
- store provider-exposed reasoning only as a separately classified artifact;
- define redaction, retention, legal-hold, and deletion commitments;
- forbid hidden-reasoning requirements and credential capture.

Acceptance:

- full capture is an explicit governed policy decision;
- event and log projections never expose transcript bodies implicitly.

### WS5-T07 — Add searchable transcript projections

Dependencies: WS5-T03, WS5-T04, WS5-T06

Resources: `database:context-core`

Outcome:

- index bounded structured metadata and authorized extracted text/JSON fields;
- retain original bytes as artifact truth;
- record extractor/index version and source hash.

Acceptance:

- reindexing never mutates source evidence;
- search applies tenant, classification, purpose, and retention authorization.

### WS5-T08 — Bind claim and execution to context and trace

Dependencies: WS3-T02, WS5-T02, WS5-T05

Resources: `database:worker-core`, `database:context-core`

Outcome:

- claim identifies authorized context/checkpoint inputs;
- execution start records exact manifest and snapshot;
- model/tool/evidence writes require the current attempt fence.

Acceptance:

- a stale attempt cannot publish trace evidence;
- a resumed execution links checkpoint, prior execution, current context, and
  new output.

### WS5-T09 — Add artifact/context/transcript restart tests

Dependencies: WS5-T07, WS5-T08

Resources: none

Acceptance:

- large prompt and response survive API/coordinator/object-store restart;
- byte hash and media type remain exact;
- cross-tenant and over-classification reads fail without existence leakage;
- retention/redaction behavior is explicit.

### Gate 5 — Exact evidence and context ready

Dependencies: WS5-T09

## 15. Workstream WS6 — canonical OpenAPI and generated clients

### WS6-T01 — Add standard generators in shadow output paths

Dependencies: Gate 0

Resources: `contract:generated-artifacts`

Outcome:

- port/adapt Cogit's pinned OpenAPI Generator Python configuration and templates;
- port/adapt the TypeScript generator and transport runtime;
- use AgentDb-generated OpenAPI as the only input;
- generate into temporary shadow trees without replacing current clients.

Likely sources:

- `C:\cogit\cogit-core\scripts\generate-python-client.sh`
- `C:\cogit\cogit-core\packages\agentdb-client-python\openapi-generator.yaml`
- `C:\cogit\cogit-core\packages\agentdb-client-python\templates`
- `C:\cogit\cogit-core\scripts\generate-ts-client.mjs`
- `C:\cogit\cogit-core\packages\agentdb-client-ts\src\runtime.ts`

Acceptance:

- generation is deterministic and pinned;
- disposable containers clean up on success and failure;
- generated code identifies AgentDb, not the provisional Cogit contract.

### WS6-T02 — Integrate all admitted source schemas and operations

Dependencies: Gate 1, Gate 2, Gate 3, Gate 4, Gate 5

Resources: `contract:source-registry`, `contract:operation-catalog`

Outcome:

- integrate the event, intake, case, queue, signal, wait, context, model/tool,
  checkpoint, artifact, and resume operations into one contract source;
- apply strict request bounds and additive response compatibility.

Acceptance:

- every implemented route has one operation;
- every operation has one implementation or explicit
  `capability_not_installed`;
- auth, idempotency, generation, and attempt-token requirements are accurate.

### WS6-T03 — Generate and test the Python client

Dependencies: WS6-T01, WS6-T02

Resources: `contract:generated-artifacts`, `release:manifest`

Outcome:

- generate typed Pydantic models and grouped APIs;
- preserve stable AgentDb errors and correlation IDs;
- support timeout, cancellation, binary artifact transfer, and safe retry
  configuration;
- preserve secret redaction.

Acceptance:

- nested request/response types do not degrade to unbounded `dict[str, Any]`
  where schemas are known;
- wheel builds and imports on supported Python versions;
- live API tests pass.

### WS6-T04 — Generate and test the TypeScript client

Dependencies: WS6-T01, WS6-T02

Resources: `contract:generated-artifacts`, `release:manifest`

Outcome:

- generate modular typed APIs;
- preserve abort/timeout behavior, stable errors, binary transfer, retries, and
  header/body redaction.

Acceptance:

- package builds under Node 22;
- live API and type-level fixtures pass;
- unsafe POST operations are not retried without an idempotency policy.

### WS6-T05 — Add fixtures and live contract parity

Dependencies: WS6-T03, WS6-T04

Resources: `contract:generated-artifacts`

Outcome:

- adapt useful Cogit fixture and Prism infrastructure to the AgentDb contract;
- make the packaged live API the release authority;
- test every runtime-used operation through both generated clients.

Acceptance:

- a mock example cannot make an unimplemented route appear production-ready;
- request/response validation agrees across runtime schemas, OpenAPI, clients,
  and live server.

### WS6-T06 — Flip canonical client outputs and release metadata

Dependencies: WS6-T05

Resources: `contract:generated-artifacts`, `release:manifest`

Outcome:

- replace the custom external-client outputs only after shadow parity passes;
- bind OpenAPI and client digests in the release manifest;
- build immutable wheel and npm tarball artifacts;
- document package/import names selected in WS0-T04.

Acceptance:

- regeneration is clean and deterministic;
- old custom clients remain available only as temporary rollback artifacts until
  Cogit cutover passes.

### Gate 6 — Client candidate ready

Dependencies: WS6-T06

## 16. Workstream WS7 — Cogit Agent SDK and Runtime migration

### WS7-T01 — Pin the AgentDb client candidate in Cogit

Dependencies: Gate 6

Resources: `cogit:python-client`, `cogit:typescript-client`

Outcome:

- consume the AgentDb release artifact by immutable version and digest;
- retain provisional clients under explicit compatibility names during cutover.

Acceptance:

- no copied generated tree is manually edited;
- dependency resolution cannot select the incompatible old `0.1.0` silently.

### WS7-T02 — Refactor runtime client construction and authentication

Dependencies: WS7-T01

Resources: `cogit:runtime-agentdb`

Outcome:

- construct principal/service, pool-worker, attempt, and artifact-transfer
  clients correctly;
- implement token refresh, timeout, retry, version compatibility, and error
  translation;
- keep credentials out of exceptions and logs.

Likely writes:

- `cogit-runtime/src/cogit_runtime/agentdb/config.py`
- `cogit-runtime/src/cogit_runtime/agentdb/client.py`

Acceptance:

- runtime refuses incompatible API/SDK surfaces;
- worker claim cannot supply tenant identity.

### WS7-T03 — Refactor claim translation and active attempt session

Dependencies: WS7-T02, WS3-T03

Resources: `cogit:runtime-agentdb`

Outcome:

- translate complete claims into SDK execution inputs;
- retain attempt token/generation only in the active session;
- expose case/task/run/intake/context/checkpoint identity to authorized runtime
  components.

Likely writes:

- `cogit-runtime/src/cogit_runtime/agentdb/session.py`
- `cogit-runtime/src/cogit_runtime/agentdb/translate.py`
- `cogit-runtime/src/cogit_runtime/agentdb/worker.py`

Acceptance:

- all parent shapes execute;
- no agent receives raw worker service credentials.

### WS7-T04 — Refactor heartbeat, park, settlement, and reconciliation

Dependencies: WS7-T03, Gate 4

Resources: `cogit:runtime-agentdb`

Outcome:

- map current operations and stable errors;
- treat waiting as checkpoint + wait + park rather than failure;
- handle stale fences as terminal loss of authority;
- reconcile ambiguous network outcomes using idempotency and reads.

Acceptance:

- runtime never reports success it cannot prove;
- transient transport failure cannot duplicate settlement.

### WS7-T05 — Connect artifact, context, model, tool, and event seams

Dependencies: WS7-T03, Gate 5

Resources: `cogit:runtime-agentdb`

Outcome:

- upload/finalize exact artifacts;
- create context manifests/snapshots;
- record model and tool traces;
- emit typed progress and evidence events;
- apply capture policy.

Likely writes:

- `cogit-runtime/src/cogit_runtime/agentdb/router.py`
- `cogit-runtime/src/cogit_runtime/reporter.py`
- `cogit-runtime/src/cogit_runtime/loop_host.py`

Acceptance:

- large content never falls back to hash-only evidence;
- operational logs remain separate from canonical events.

### WS7-T06 — Add portable coordination protocols to Cogit Agent SDK

Dependencies: Gate 2, Gate 4

Resources: `cogit:agent-sdk-contracts`

Outcome:

- define storage-neutral typed protocols for intake resolution, case lookup or
  creation, task/work creation, artifacts, progress, attention, waits,
  checkpoint, and park;
- preserve existing agents through additive defaults or an explicit SDK version
  bump.

Likely writes:

- `cogit-agent-sdk/src/cogit_agent_sdk/contracts.py`
- `cogit-agent-sdk/src/cogit_agent_sdk/seam_hooks.py`

Acceptance:

- the SDK does not import `agentdb_client`;
- no AgentDb token/header/path type appears in public agent contracts.

### WS7-T07 — Implement the coordination protocols in Cogit Runtime

Dependencies: WS7-T06, WS7-T02

Resources: `cogit:runtime-agentdb`

Outcome:

- implement orchestrator-authority operations through AgentDb;
- separate principal/coordinator authority from attempt authority;
- support pre-case triage and attach/create resolution.

Acceptance:

- an orchestrator agent can resolve an intake without receiving raw AgentDb
  credentials;
- executor agents cannot create unrelated cases unless explicitly authorized.

### WS7-T08 — Persist and restore Cogit loop state

Dependencies: WS7-T04, WS7-T05

Resources: `cogit:runtime-agentdb`

Outcome:

- serialize `AgentLoopState` and pipeline state into checkpoint v2 artifacts;
- restore from current canonical case/task/policy/action state and recorded
  checkpoint;
- link the new execution to prior execution and checkpoint.

Acceptance:

- process restart loses no canonical continuation state;
- resume does not reuse a stale attempt or promise identical model output.

### WS7-T09 — Remove duplicate production truth

Dependencies: WS7-T07, WS7-T08

Resources: `cogit:runtime-agentdb`

Outcome:

- disable runtime SQL/in-memory case, event, execution, wait, and checkpoint
  ownership in AgentDb production profile;
- disable the legacy platform execution mirror;
- retain local SQL only as an explicitly named development profile.

Acceptance:

- production startup fails closed if AgentDb authority is unavailable;
- no dual write occurs.

### WS7-T10 — Complete Cogit unit, type, and adapter tests

Dependencies: WS7-T09

Resources: none

Acceptance:

- `uv run pytest` passes in `cogit-agent-sdk` and `cogit-runtime`;
- Ruff and Pyright pass;
- tests cover retry, stale fence, redaction, wait/park, resume, and authority
  separation.

### Gate 7 — Cogit runtime candidate ready

Dependencies: WS7-T10

## 17. Workstream WS8 — real-stack proof, cutover, and release

### WS8-T01 — Verify Sprint 014 production prerequisites

Dependencies: Gate 6, Gate 7

Resources: `stack:standalone-compose`

Outcome:

- verify packaged API/coordinator commands, trusted auth, MinIO/S3 artifacts,
  scheduler families, telemetry, and restore tooling from Sprint 014.

Acceptance:

- applicable Sprint 014 Gates A, B, C, D, E, G, H, and I pass;
- failures are repaired in Sprint 014 ownership rather than worked around in
  Cogit.

### WS8-T02 — Build the real Cogit integration harness

Dependencies: WS8-T01

Resources: `stack:standalone-compose`

Outcome:

- start AgentDb, PostgreSQL, pg-boss, MinIO, OIDC fixture, coordinator, and a
  real Cogit worker;
- provision deterministic tenant, principals, agent version, installation,
  deployment, pool, and worker.

Acceptance:

- no Prism or in-memory AgentDb substitute participates in the proof.

### WS8-T03 — Prove intake, triage, and case resolution

Dependencies: WS8-T02

Resources: none

Acceptance:

- duplicate incoming delivery creates one intake and one triage commitment;
- orchestrator can ignore/quarantine, attach existing, or create new;
- arbitrary case granularity is preserved;
- initial work is atomic when requested.

### WS8-T04 — Prove execution trace and artifacts

Dependencies: WS8-T02

Resources: none

Acceptance:

- claim delivers exact authorized input/context;
- real Cogit execution records progress, model call, tool call, prompt, response,
  result, and events;
- restart preserves byte-identical artifacts;
- unauthorized transcript access fails.

### WS8-T05 — Prove long wait and continuation

Dependencies: WS8-T02

Resources: none

Acceptance:

- execution checkpoints and parks;
- six-month virtual wait holds no worker or queue lease;
- simultaneous timer and external signal produce one higher-generation
  continuation;
- Cogit restores loop state and current context.

### WS8-T06 — Prove fencing, retries, dead work, and cancellation

Dependencies: WS8-T02

Resources: none

Acceptance:

- same-worker claim redelivery is idempotent;
- competing/stale workers are rejected;
- attempt exhaustion creates dead work and attention;
- cancellation races produce one terminal commitment;
- redrive is explicit and auditable.

### WS8-T07 — Prove event reconstruction and security

Dependencies: WS8-T03, WS8-T04

Resources: none

Acceptance:

- multi-stream timelines contain one identity per fact;
- supported shadow rebuild matches source commitments;
- rebuild dispatches nothing;
- Tenant B cannot infer Tenant A's cases, events, artifacts, context, work, or
  identifiers.

### WS8-T08 — Run independent restart matrix

Dependencies: WS8-T03, WS8-T04, WS8-T05, WS8-T06

Resources: `stack:standalone-compose`

Acceptance:

- restart API, coordinator, Cogit worker, PostgreSQL, pg-boss, and MinIO at
  injected boundaries;
- every committed state is recovered;
- outbox/queue/action reconciliation converges without duplicate effects.

### WS8-T09 — Cut over Cogit and retire provisional authority

Dependencies: WS8-T07, WS8-T08

Resources: `cogit:python-client`, `cogit:typescript-client`,
`release:manifest`

Outcome:

- make released AgentDb clients the only production dependency;
- replace Cogit's hand-written OpenAPI with an immutable AgentDb export or
  compatibility wrapper;
- remove mock-era production paths;
- retain migration notes and rollback boundary.

Acceptance:

- no production code imports the old contract/client;
- rollback before the no-lossy-return boundary is documented;
- after AgentDb-only semantics are used, recovery is forward-fix or restore, not
  dual write.

### WS8-T10 — Publish final documentation and release evidence

Dependencies: WS8-T09

Resources: `release:manifest`

Outcome:

- document deployment, authentication, SDK installation, Cogit integration,
  case/intake/queue flow, event and artifact access, waits/resume, operations,
  restore, and migration;
- publish contract and client digests plus gate evidence.

Acceptance:

- a new operator can deploy the stack and run the vertical without repository
  knowledge;
- a new agent author can use portable Cogit protocols without AgentDb transport
  knowledge;
- a direct client author can use the generated SDK without reading SQL.

### Gate 8 — Release and integration complete

Dependencies: WS8-T10

## 18. Required verification commands

Agents select focused commands while working. Gate owners run the complete
relevant suites.

AgentDb:

```text
pnpm build
pnpm type-check
pnpm lint
pnpm format:check
pnpm test:unit
pnpm test:contract
pnpm test:postgres
pnpm test:object-store
pnpm test:stack
pnpm check:generated-contracts
pnpm verify:clean-build
```

Cogit Agent SDK:

```text
uv run pytest
uv run ruff check .
uv run pyright
```

Cogit Runtime:

```text
uv run pytest
uv run ruff check .
uv run pyright
```

Release:

```text
pnpm validate:packaged-runtime
pnpm verify:pristine
```

Commands may evolve with repository scripts. An agent must read the current
package configuration before substituting or omitting a gate.

## 19. Failure and rollback rules

- A contract mismatch blocks consumer migration; it is not handled with
  untyped dictionaries or silent coercion.
- A stale fence blocks the write; the runtime does not retry under old
  authority.
- Missing artifact bytes block canonical evidence; a hash-only placeholder is
  not accepted.
- Ambiguous case resolution creates attention or quarantine; it does not create
  duplicate cases silently.
- Missing context history returns an explicit historical-version error; current
  mutable state is not substituted.
- Unknown external-action outcome enters reconciliation; timeout is not proof of
  failure.
- Failed projection rebuild leaves the current projection untouched.
- A mixed-version deployment fails readiness before traffic.
- Cogit remains on the provisional client until AgentDb client parity and live
  integration pass.
- Once production uses AgentDb-only case resolution, multi-stream history,
  parked continuation, or trace artifacts, downgrade to the mock/local writer is
  unsafe. Use forward repair or restore.

## 20. Handoff instructions for the coordinating agent

1. Confirm this proposal is accepted and WS0-T01 has amended active authority.
2. Read both repositories' current status and preserve unrelated work.
3. Create a task ledger using the IDs in this document.
4. Reserve migrations and resource locks before dispatch.
5. Dispatch Wave 0 only.
6. Require Gate 0 evidence before starting product work.
7. Dispatch one leaf task per subagent and never overlap exclusive resources.
8. Integrate and test each workstream before opening the next dependency wave.
9. Generate contract artifacts only through the designated integration task.
10. Merge AgentDb authority/server/client work before Cogit consumer cutover.
11. Run real-stack gates without mocks.
12. Retire provisional clients and contracts only after Gate 8 prerequisites
    pass.
13. Record deviations, failed assumptions, and deferred work in the final
    release evidence.

This document is complete when it can be executed without rediscovering product
semantics, but it does not authorize agents to weaken repository protections,
invent missing decisions, or bypass the authority amendment required by Gate 0.
