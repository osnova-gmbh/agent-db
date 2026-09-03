# AgentDb Build Specification

**Status:** Active implementation specification
**Version:** 2.1
**Execution model:** Direct development with normal CI
**Replaces:** The Sprint 001 ticket graph as an execution plan

## 1. Authority

This is the only document required to implement the next usable AgentDb release.

The former Sprint 001 task tree is archived requirements input. Do not execute
its 1,055 product tickets, dependency graph, stages, gates, trace tickets,
factory labels, or scheduler instructions. They repeatedly split the same
behavior into schema, command, API, integration, QA, trace, and gate tickets.

The canonical Specification 1.1 remains useful background for product meaning,
but this document controls implementation scope and delivery order. Features
explicitly deferred here are not required for this release even if older
documents describe them as mandatory.

For a product-meaning dispute that this document neither specifies nor
explicitly defers, Specification 1.1 adjudicates the meaning. It does not add
undeclared release scope.

When code, old tickets, or older documents disagree with this specification:

1. preserve data integrity, tenant isolation, idempotency, and fencing;
2. follow this document's simpler model and scope;
3. record a short decision in this document if the choice changes public
   behavior;
4. do not create another planning system or ticket expansion.

### 1.1 Cogit integration scope (accepted)

On 2026-09-04, `docs/proposals/agentdb-cogit-integration-sprint.md` was
accepted as the execution plan for additional release scope required to make
AgentDb the durable coordination store for Cogit agents. That proposal
supplements this specification; it does not replace it and does not restore the
archived Sprint 001 factory execution graph, ticket corpus, scheduler, or repair
workflow.

Authority order for implementation work:

1. this build specification controls release scope, locked decisions, and
   delivery order;
2. `docs/sprints/014-agentdb-production-readiness/014-agentdb-production-readiness.md`
   controls standalone packaging, authentication, object storage, process
   composition, observability, restore, and release reproducibility;
3. the accepted Cogit integration proposal controls task decomposition and
   cross-repository cutover sequencing for the admitted scope in §1.2;
4. Specification 1.1 adjudicates product meaning only when this document is
   silent.

Sprint 014 remains a prerequisite for Cogit integration production gates. Do
not duplicate Sprint 014 deliverables inside the Cogit integration workstreams.

### 1.2 Admitted Cogit integration scope

The following capabilities are required for this release and are no longer
deferred:

1. **Case intake** — durable inbox receipt, typed case intake, pre-case
   triage, resolution, linking, and compound case-start commands; not
   channel-specific ingress adapters or resolution pipelines.
2. **Normalized signals** — immutable signal-type versions, normalized signal
   instances, typed ingestion with deduplication, recoverability mapping, and
   wait-matching signals including external-status and event/signal predicates;
   not a general decisions, handoffs, communications, recurring-schedule, or
   evaluation registry.
3. **Model and tool trace evidence** — durable model-call and tool-call trace
   records, exact prompt, response, tool-argument, and result artifact
   commitments, checkpoint format v2, and reasoning capture governed by
   explicit policy; not quota, occupancy, entitlement, or model-budget
   reservations.
4. **Complete claim context** — worker claim responses that return authorized
   routing identity, exact input, compiled context snapshot with provenance,
   resumable checkpoint data, and attempt-scoped bearer tokens suitable for
   generic Cogit workers.
5. **Cogit runtime integration** — refactor `cogit-runtime` and portable
   coordination seams in `cogit-agent-sdk` to consume the released AgentDb
   generated clients and become the sole production writer for cases, work,
   attempts, executions, waits, checkpoints, canonical events, context, and
   artifacts; not legacy Cogit backfill, dual-system cutover, or provisional
   `QueueItem` compatibility projections.

Every admitted feature must preserve the locked decisions in §4, the simplicity
rules in §5, and vertical-delivery discipline. Admitted scope does not
authorize arbitrary client event append, autonomous schema mutation, or a
second production contract authority.

## 2. Product

AgentDb is a PostgreSQL-backed coordination service for durable agent work.

It provides:

- tenant and principal isolation;
- governed agent definitions and immutable versions;
- asynchronous query submission and run tracking;
- durable cases and tasks;
- queue-backed work with fenced attempts;
- immutable events and evidence;
- waits, resumable checkpoints, and deterministic recovery;
- context and artifact references;
- safe external actions using intent-before-effect;
- a versioned HTTP API and worker SDK.

AgentDb is not:

- an agent loop, model runtime, or prompt framework;
- a general workflow language;
- a CRM, ERP, billing system, or marketplace;
- a generic EAV database;
- a replacement for object storage;
- a new queue implementation;
- a system for autonomous production schema mutation;
- a second source of identity or billing truth;
- a store for hidden chain-of-thought.

## 3. Release goal

The release is complete when a client can:

1. create or resolve a tenant principal;
2. select an installed immutable agent version;
3. submit an idempotent asynchronous query;
4. receive a run ID;
5. have a worker claim the resulting work exactly once at a time;
6. record an execution, evidence, and result;
7. survive retries, worker replacement, and service restart;
8. retrieve the run through its access grant;
9. coordinate the same work inside a long-running case;
10. prepare and reconcile an external action without duplicate effects.

The release must prove that a second tenant cannot observe or mutate any part of
that flow.

## 4. Locked decisions

These decisions are not open during implementation:

1. PostgreSQL 17 is the canonical shared database.
2. Node.js 22 is the supported server runtime.
3. `core` is the protected application schema.
4. pg-boss is transport only; it is never canonical work or case state.
5. Large bodies live in object storage; PostgreSQL stores metadata and hashes.
6. Runtime processes perform no DDL.
7. Runtime roles receive no direct DML on protected tables.
8. Every tenant row carries `tenant_id` and uses forced RLS.
9. Tenant identity comes from trusted authentication, never request payloads.
10. Events are immutable history; typed rows are current projections.
11. A case, run, task, work item, queue dispatch, attempt, and execution are
    different identities.
12. No production execution exists without a current fenced attempt.
13. External effects require committed intent before provider dispatch.
14. An uncertain external effect becomes `unknown` and must be reconciled.
15. The public contract is generated from one source and uses camelCase JSON.
16. AgentDb has exactly six release compatibility surfaces: product, schema,
    API, queue, OpenAPI, and SDK. The release manifest binds them; `release` is
    not a seventh component.
17. Optional capabilities return `capability_not_installed`; they do not leave
    half-created baseline tables.
18. Factory issue automation, sprint scheduling, repair workflows, and
    generated ticket DAGs are not part of product development.

## 5. Simplicity rules

- Build vertical behavior, not one file or table at a time.
- Add a table only when a release behavior needs durable state.
- Add an abstraction only after at least two real implementations need it.
- Keep lifecycle transitions in explicit SQL commands or small domain
  functions. Do not build a generic state-machine engine for the first release.
- Keep policy checks explicit. Do not build a policy language or evaluator
  registry for the first release.
- Use one event model and one stream-position model instead of separate event
  systems per entity.
- Use parameterized tests for repeated authorization, idempotency, fencing, and
  crash-boundary behavior.
- Do not duplicate a requirement as separate schema, command, route, trace,
  integration, and gate work.
- Do not refactor working packages merely to achieve a preferred package count.
- Do not create a new roadmap, ticket corpus, compiler, scheduler, or factory.

## 6. System shape

AgentDb has six runtime responsibilities:

### 6.1 PostgreSQL

Owns canonical state, constraints, tenant isolation, command atomicity,
idempotency, event history, outbox records, and fencing.

### 6.2 API

Authenticates callers, resolves tenant and principal identity, validates HTTP
contracts, opens one database transaction, establishes request context, invokes
commands or queries, and maps results to stable errors.

The API does not:

- write protected tables directly;
- run migrations;
- execute agent loops;
- perform hidden writes after responding;
- own retry or timer loops.

### 6.3 Coordinator

Publishes the outbox, creates queue jobs, releases due timers, expires stale
attempts, reconciles queue state and uncertain actions, and performs bounded
maintenance.

Every coordinator batch is claimed with a lease and fencing generation. A stale
coordinator cannot acknowledge work claimed by its replacement.

### 6.4 Queue adapter

Uses one pinned pg-boss version through its public API. Queue jobs contain only
opaque routing IDs and bounded metadata. Business payloads and authorization
state stay in AgentDb.

### 6.5 Object-store adapter

Stores immutable bodies by opaque key. Put, get, verify, and delete operations
are tenant-, purpose-, classification-, and hash-aware. Credentials never enter
public contracts.

### 6.6 SDK and worker adapter

Expose query submission, run reads, claim, heartbeat, park, settle, execution
recording, and artifact transfer through the HTTP API. Workers do not receive
protected database credentials.

Pool workers authenticate with configured service credentials. They do not
supply tenant identity when claiming. AgentDb derives the tenant and routing
context from the claimed canonical dispatch, then creates a transaction-local
attempt context.

## 7. Repository structure

Use the existing workspace and package boundaries where they already work.
Conceptually, code belongs to:

- contracts: schemas, OpenAPI, DTOs, errors, compatibility fixtures;
- database: migrations, roles, RLS, commands, queries, inbox/outbox;
- server: API, coordinator, application orchestration, adapters;
- SDK: public and worker-facing clients;
- deployment: process entry points, configuration, Compose, migrate, verify.

Existing narrower packages may remain. New cross-package dependencies must
point inward toward contracts and application interfaces. Public packages must
not export SQL clients, pg-boss types, provider SDK types, secrets, or internal
row types.

## 8. Deployment

The first release supports one standalone topology:

- one PostgreSQL 17 service;
- one one-shot migrator;
- one API process;
- one coordinator process;
- one S3-compatible object store;
- one or more workers using the API.

The existing single service image may expose:

- `agentdb api`;
- `agentdb coordinator`;
- `agentdb migrate`;
- `agentdb verify`.

API, coordinator, and migrator use separate credentials. The API and
coordinator each use separate core and queue pools.

Hosted shared, regulated dedicated, local shortcuts, schema judge, migration
executor, and legacy cutover modes are deferred.

## 9. Database foundation

### 9.1 Migrations

- Migrations are forward-only and checksummed.
- An advisory lock allows one migrator.
- `core.schema_migrations` records immutable applied migration identity.
- `core.component_versions` records the six release compatibility surfaces.
- Editing an applied migration or checksum fails startup and verification.
- The API and coordinator verify compatibility but never apply DDL.
- Fresh installation and repeated migration are deterministic.

The release manifest contains:

- `product`: AgentDb semantic release version;
- `schema`: highest applied core migration and aggregate checksum;
- `api`: HTTP compatibility major and contract digest;
- `queue`: pg-boss package/schema compatibility version;
- `openapi`: SHA-256 of the generated OpenAPI document;
- `sdk`: generated SDK compatibility major and package version.

Versions use SemVer except the migration identity and SHA-256 digests. Product,
schema, API major, and queue incompatibility block API/coordinator readiness.
OpenAPI or SDK digest drift fails verification and release publication.

### 9.2 Roles

The role set is:

- `agentdb_owner`: no-login owner of `core`;
- `agentdb_migrator`: deployment login that may become `agentdb_owner`;
- `agentdb_extension_owner`: no-login owner of approved extensions;
- `agentdb_queue_owner`: no-login owner of `pgboss`;
- `agentdb_queue_migrator`: deployment-only pg-boss migrator;
- `agentdb_api`: API command/query execution;
- `agentdb_coordinator`: bounded maintenance and reconciliation;
- `agentdb_queue_api`: minimal queue fetch/touch/complete/fail;
- `agentdb_queue_coordinator`: queue send/schedule/maintenance;
- `agentdb_health`: version and readiness probes.

No runtime role may be a table owner, superuser, `BYPASSRLS`, all-data reader,
or member of an owner role. `PUBLIC` receives no application table access and
no execution on protected functions.

Pool workers have no database role or credentials. The API verifies the
pool-worker credential, establishes a worker request context on
`agentdb_api`, and invokes the narrow claim/attempt commands.

### 9.3 Request context

Human, agent, and ordinary service callers authenticate with configured OIDC
JWTs. `core.principal_identities` uniquely binds normalized `(issuer, subject)`
to one principal and records revocation. Tenant access comes from active
membership, not a token claim or request field. The bootstrap platform
administrator is an explicitly configured issuer/subject binding and must be
replaced or supplemented through an audited administration command.

Every tenant command runs on one connection and in one transaction:

1. authenticate the caller;
2. resolve tenant and principal from trusted identity;
3. begin transaction;
4. call `core.begin_request`;
5. set transaction-local tenant, principal, request, correlation, and optional
   attempt context;
6. authorize and execute one or more bounded commands;
7. commit on success or roll back on any error.

Missing, revoked, stale, mismatched, or caller-forged context fails closed.

Non-tenant entry points are explicit:

- platform administrators use a platform request context with no tenant;
- pool workers authenticate first, then claim derives tenant from dispatch;
- coordinator claims derive tenant from the claimed canonical row;
- provider callbacks verify provider-specific signatures, resolve a unique
  provider operation, then derive tenant from the action.

Public client and SDK request bodies never accept authoritative `tenantId` or
`principalId`.

### 9.4 Common row rules

- IDs are UUIDs.
- Times are UTC `timestamptz`.
- Mutable projections have `version`, `created_at`, and `updated_at`.
- Commands use expected-version compare-and-set.
- Tenant foreign keys include `tenant_id` where practical.
- Important natural keys have explicit unique constraints.
- JSONB is bounded and schema-validated; it does not replace typed identity,
  ownership, lifecycle, ordering, or relationships.
- Immutable records reject runtime update and delete.

### 9.5 Release compatibility

`core.component_versions`, `/version`, the release manifest, generated OpenAPI,
and generated SDK metadata represent the same six surfaces. A verifier compares
their normalized values. Missing surfaces, duplicate surfaces, unknown required
surfaces, digest mismatch, or incompatible major versions fail release.

## 10. Minimal data model

This is the release data model. Additional tables require a demonstrated need.

### 10.1 Identity and access

- `tenants`: lifecycle and isolation boundary.
- `workspaces`: collaboration and domain scope; one active default per tenant.
- `principals`: user, agent, or service identity.
- `principal_identities`: unique OIDC issuer/subject bindings and revocation.
- `memberships`: tenant/workspace role and validity.
- `capability_grants`: explicit scoped authority.

Tenant lifecycle is `provisioning`, `active`, `suspended`, `deleting`, or
`deleted`. Only active tenants may accept new work. Lifecycle updates use
expected version and monotonically increasing external revision when externally
synchronized.

A tenant remains `provisioning` until its default workspace, baseline types,
role grants, RLS checks, and compatibility records exist. Every active tenant
has exactly one active default workspace; that workspace cannot be suspended
until a replacement is committed atomically.

### 10.2 Agent publication and routing

- `publishers`: governed global publisher identity.
- `agent_definitions`: stable `(publisher_id, stable_key)` identity.
- `agent_versions`: immutable executable and manifest digest version.
- `agent_installations`: tenant binding to one definition/version and one agent
  principal.
- `deployment_pools`: shared capacity pinned to one definition/version.
- `agent_deployments`: active route from installation to compatible pool.
- `pool_workers`: platform worker identities accepted by a pool.

Published version content is immutable. Deprecation and retirement change
selection state, not historical content. A deployment must match its
installation, version, definition, and pool.

This release uses trusted platform-administrator publication with mandatory
SHA-256 commitments for the manifest and executable artifact. Signature
verification and publisher key rotation are deferred until publication crosses
an external trust boundary. Install and route always reverify the committed
digests.

### 10.3 Objects and relationships

- `object_types`: stable registered first-class types.
- `object_type_versions`: immutable subtype and governance contract.
- `objects`: selected first-class identity and governance envelope.
- `object_relationships`: typed, temporal links between objects.

Typed domain tables own current state. `objects` must not contain a generic
business-state blob. Cases and runs are object-backed. Join rows, queue rows,
stream positions, and telemetry are not objects.

Baseline types include tenant, workspace, agent definition, installation, case,
run, task, artifact, and action. An object pins an immutable type version.
Typed rows use composite tenant/type/object constraints so a row cannot claim a
different object subtype.

### 10.4 Events

- `event_types`: stable registered event meanings.
- `event_type_versions`: immutable event payload contracts.
- `events`: immutable event envelope.
- `event_objects`: immutable multi-object attribution.
- `event_streams`: stream identity and current sequence/hash head.
- `event_stream_entries`: event position in a stream.

One accepted mutation may append an event to tenant audit, case, run, and
execution streams in the same transaction. Stream locks are acquired in stable
order. An event may appear once per stream. Source timestamps are evidence, not
ordering authority.

Each event records:

- event ID, stable type, and immutable type version;
- tenant or platform scope;
- actor and effective principal;
- occurred and accepted times;
- correlation and causation;
- bounded payload or artifact reference;
- `record_hash` and pinned canonicalization version;
- idempotency/source identity.

Corrections append a new event or attribution assertion. History is never
rewritten.

Event commitments use `agentdb-event-v1`:

```text
record_hash =
  SHA-256(UTF-8("agentdb.event.record.v1\0") ||
          RFC8785(event-record-without-hash-fields))

stream_hash =
  SHA-256(UTF-8("agentdb.event.stream.v1\0") ||
          previous_hash_bytes ||
          record_hash_bytes ||
          stream_id_uuid_bytes ||
          position_uint64_be)
```

The genesis previous hash is 32 zero bytes. The event record schema and UUID
byte order are committed fixtures. Node, PostgreSQL, and any shipped SDK
implementation must produce byte-identical golden vectors.

### 10.5 Runs and work

- `runs`: asynchronous orchestration requested by a caller.
- `run_access_grants`: the only writable run ACL.
- `work_items`: semantic dispatchable work.
- `queue_dispatches`: deterministic mapping from work to queue transport.
- `work_attempts`: one fenced claim.
- `executions`: one agent-loop execution under an attempt.
- `checkpoints`: immutable resumable state.

Required separation:

```text
run → work item → queue dispatch → attempt → execution
```

A query creates a run and work but no execution. Claim creates an attempt.
Starting an execution requires the current attempt token and generation.

Work parent shapes are exactly:

- run-only, with routing copied from the run;
- task-only, which requires the task's case and server-resolved task
  installation route;
- run plus task, where run, task, and case belong to the same tenant and route.

Case-only and parentless work are invalid. Routing identity is immutable.
Queries always create a run: a case-aware query therefore creates run-plus-task
work, never task-only work. Task-only work is created by an explicit case/task
resume command.

`run_access_grants` is the exclusive run ACL. Permissions are `run.read`,
`run.events`, `run.result`, `run.cancel`, and `run.grant`. Generic object or
relationship grants never authorize run access. Reads apply both grant checks
and classification redaction.

### 10.6 Cases and coordination

- `cases`: long-lived business lifecycle.
- `case_participants`: current authorized participants and roles.
- `tasks`: durable objectives inside a case.
- `task_assignments`: accountable actor history.
- `task_dependencies`: cycle-free dependency edges.
- `waits`: durable time or explicit human/API waits.
- `attention_items`: unresolved judgment or operator work.
- `timers`: one durable wakeup occurrence.

A case outlives its runs and attempts. Task or execution success never closes a
case. Completion is an explicit command that checks deterministic completion
requirements. Waiting holds no worker, process, transaction, or queue lease.

### 10.7 Context and artifacts

- `artifacts`: immutable metadata and object-store reference.
- `artifact_uploads`: short-lived fenced allocation/finalization lease.
- `artifact_links`: typed evidence links.
- `context_items`: versioned context unit with provenance and authority class.
- `context_manifests`: immutable authorized selection.
- `context_manifest_items`: ordered exact item versions.
- `compiled_context_snapshots`: exact rendered input hash and versions.

Context precedence is fixed:

1. typed current state;
2. explicit command guards and immutable case/event commitments;
3. user request and operating instructions;
4. immutable evidence;
5. preferences;
6. summaries and hypotheses.

Lower levels cannot override higher levels. Context selection applies access,
classification, purpose, and token/byte budgets. Large content is referenced,
not copied into ordinary database strings.

Inline event/context content is limited to 64 KiB of UTF-8. Larger content uses
an artifact. Artifact bytes are committed by SHA-256. Upload flow is allocate
lease, upload to object storage without business-row locks, finalize under the
current lease/fencing generation, then append metadata and event atomically.
Expired or replaced uploads cannot finalize; orphan cleanup is fenced.

The baseline classification levels are `public`, `internal`, `confidential`,
and `restricted`, ordered in that sequence. Artifacts, context, and sensitive
events pin the classification registry version used at acceptance. The first
release uses explicit redaction rules; the full policy/profile engine is
deferred.

### 10.8 External actions

- `actions`: current lifecycle of one intended external effect.
- `action_intents`: immutable request and idempotency identity.
- `action_attempts`: fenced dispatch or reconciliation attempt.

Every action has stable provider-operation identity:
`(tenant_id, provider, credential_account, operation, idempotency_key)`. The
tuple is unique and resolves callbacks to exactly one action regardless of
initiating principal. Provider adapter and operation type come from a
versioned code registry. `capability_grants` supply scoped permission and risk
class; a general tool catalog is deferred.

Action lifecycle:

```text
prepared → awaiting_approval | dispatching
awaiting_approval → approved | rejected | cancelled
approved | retry_authorized → dispatching | cancelled
dispatching → succeeded | failed | unknown
unknown → reconciliation_required
reconciliation_required → succeeded | failed | retry_authorized | unknown
```

Cancellation is allowed only before dispatch. A possibly dispatched effect
becomes `unknown`, never `cancelled`. `retry_authorized` means reconciliation
proved the prior effect was not applied. Compensation is a new action linked to
the original.

### 10.9 Reliability support

- `idempotency_records`: request commitment and accepted result.
- `inbox_messages`: external message deduplication.
- `outbox_messages`: transactional delivery intent.
- `maintenance_claims`: bounded coordinator claim and fence.

### 10.10 Lifecycle transitions

- Run: `accepted → queued`; `queued → running | cancelled`; `running ↔
waiting`; `running | waiting → succeeded | failed | cancelled`.
  Cancellation cannot erase executions or uncertain actions.
- Work: `ready → queued → claimed → parked | settled | dead`. Expired claims
  return semantic work to `queued` with a replacement dispatch and higher
  generation.
- Attempt: `active → parked | succeeded | failed | expired | superseded`.
  Terminal attempts never reactivate.
- Execution: `running → succeeded | failed | interrupted`. A production
  execution always has a non-null current `work_attempt_id`; each replacement
  attempt may create a new execution.
- Case: `open ↔ waiting`, then `completed | cancelled`. Reopen increments
  `cases.version`, appends a reopen event, and returns to `open` without
  deleting history.
- Task: `blocked → ready`; `ready → in_progress | cancelled`; `in_progress ↔
waiting`; `in_progress | waiting → completed | failed | cancelled`.
- Wait: `pending → satisfied | expired | cancelled`.
- Outbox: `pending → publishing → published | dead`; an expired publishing
  lease returns to pending with a higher generation.
- Action follows the transitions in §10.8.

Transition guards are explicit commands with expected-version checks. A generic
state-machine engine is not required.

## 11. Transaction invariants

Every state-changing command must:

1. validate request context;
2. check authorization and current lifecycle;
3. resolve idempotency before mutable defaults or routing;
4. lock in this global order: idempotency; identity/membership; routing;
   case/run/action roots; child rows; stream heads; outbox;
5. compare expected versions and fencing tokens;
6. update current projections;
7. append immutable evidence and events;
8. create outbox or timer intent when required;
9. commit all changes atomically.

An identical idempotency replay returns the original accepted result. Reusing
the key with different caller-controlled input returns
`idempotency_conflict`.

HTTP mutations use the `Idempotency-Key` header. Scope is tenant or platform,
effective principal, operation, and key. The record stores:

- a SHA-256 commitment to canonical raw request input before mutable defaults;
- a SHA-256 commitment to accepted resolved input;
- accepted status, response body, and resource IDs;
- creation and expiry, with a minimum 24-hour retention.

Concurrent identical requests serialize on the record. Replay reauthorizes
current access before disclosing stored resources. A revoked grant returns
`permission_denied` while retaining the idempotency record. Claim-token replay
is permitted only to the same authenticated worker and may issue a newly signed
equivalent bearer token for the same active attempt; bearer tokens are never
stored in plaintext.

Provider and queue calls occur after commit. They never run while holding
business-row locks.

Every worker-originated mutation—including evidence, artifact finalization,
checkpoint, wait, action preparation, park, and settlement—revalidates worker,
attempt ID, token hash, fencing generation, active state, and expiry.

## 12. Query-to-result vertical

`POST /v1/queries` is asynchronous.

The request includes:

- `Idempotency-Key` header;
- query or input artifact;
- optional authorized installation selection;

The caller cannot select tenant, deployment, pool, entitlement, queue name,
pricing, attempt, or execution.

In one transaction, query acceptance:

1. resolves one active authorized installation, immutable version, deployment,
   and pool;
2. rejects zero routes as `route_not_found`;
3. rejects multiple routes as `ambiguous_route`;
4. creates an object-backed run;
5. grants the submitter run access;
6. creates one run-only work item and deterministic queue dispatch;
7. appends acceptance events;
8. writes the queue-publication outbox record;
9. returns `202` with run ID and links.

No execution is created during acceptance.

The coordinator publishes the dispatch. A worker claim atomically creates the
current attempt and returns a signed bearer token. An identical same-worker
claim replay may return an equivalent token for that still-active attempt.
Every subsequent worker mutation revalidates worker identity, work state,
attempt ID, token hash, generation, and expiry.

Completion stores result evidence, updates run/work projections, appends
events, and acknowledges transport idempotently.

## 13. Cases, tasks, waits, and resume

Minimum case commands:

- create, read, transition, cancel, complete, and reopen case;
- add or remove participant;
- create, assign, transition, and relate tasks;
- create, satisfy, expire, or cancel wait;
- request or resolve attention;
- create checkpoint.

Task dependency insertion checks cycles under a case lock. Cross-case task
dependencies are deferred.

Each case pins a baseline completion-policy version. Version 1 requires:

- no required task is non-terminal or terminal-failed;
- no mandatory wait remains pending;
- no attention item remains open;
- after M4, no linked action is `dispatching`, `unknown`, or
  `reconciliation_required`;
- the caller has case-complete authority;
- expected case version matches.

Case-aware query submission is introduced here, after cases exist. It validates
case participation and creates run-plus-task work. A task resume command may
create task-only work using the parent shapes in §10.5.

Resume:

1. validate checkpoint format and compatibility;
2. read current canonical case/task state and explicit command guards;
3. after M4, block until every uncertain linked action is reconciled;
4. create new work, dispatch, and outbox intent;
5. let claim create the attempt;
6. let execution start create an execution linked to the checkpoint and prior
   execution;
7. use current typed state plus pinned evidence; after M4, build the bounded
   context manifest and compiled snapshot.

Resume does not promise identical model output. It promises safe continuation
from durable truth.

## 14. Queue and coordinator behavior

- Queue job ID is deterministic from `queue_dispatch_id`.
- Duplicate publication is harmless.
- Fetching a job does not itself create canonical attempt state.
- A fetched job may be quarantined, marked obsolete, or replaced without
  creating an attempt. Replacement creates a new dispatch with
  `supersedes_dispatch_id`; it never mutates the old dispatch identity.
- Claim validates semantic dispatch before creating an attempt.
- Stale or replaced attempts cannot heartbeat, write evidence, settle, or
  trigger actions.
- Heartbeat first revalidates domain attempt state, then touches transport.
- Park commits checkpoint/wait state before transport completion and releases
  the active lease.
- Settle commits semantic result before transport completion.
- Redelivery of parked or settled work returns an idempotent disposition.
- Exhausted work becomes dead and creates attention.
- Missing or duplicate queue jobs reconcile from semantic dispatch state.
- A coordinator crash after outbox commit republishes safely.
- A worker crash after claim allows expiry and a higher fencing generation.
- No non-idempotent external effect is retried merely because queue delivery
  repeated.

## 15. Safe external actions

The required protocol is:

1. validate capability, subject state, risk, policy, adapter, and input;
2. persist immutable intent and stable provider-operation identity;
3. obtain approval when required;
4. revalidate immediately before dispatch;
5. let the coordinator claim a fenced dispatch attempt and set action to
   `dispatching`;
6. commit;
7. let the coordinator call the provider adapter;
8. record response evidence and terminal result;
9. if dispatch may have happened but the result is unknown, mark `unknown`;
10. reconcile through a separately fenced attempt before retry;
11. retry only after proof of `not_applied`;
12. create compensation as a separately authorized action.

Callbacks enter through the inbox, deduplicate on provider identity, and settle
the same action under lock. Case cancellation never labels a possibly applied
effect as cancelled.

An installed provider adapter declares authentication, idempotency, callback
verification, and status-lookup capabilities. Non-idempotent operations without
status lookup are rejected. Callback authentication failure records no domain
mutation.

## 16. HTTP API

`@agentdb/contracts` is the single runtime-schema source for request, response,
event, error, and pagination types. OpenAPI and SDK types are generated from it.

Authentication classes are:

- `public`: no authentication and no sensitive details;
- `platformAdmin`: configured platform administrator;
- `tenantAdmin`: OIDC principal with tenant administration capability;
- `client`: active OIDC principal and membership;
- `poolWorker`: configured pool-worker credential;
- `attempt`: pool-worker credential plus current attempt token and generation;
- `providerCallback`: verified provider signature.

Public operations:

- `GET /health`
- `GET /ready`
- `GET /version`

Platform and tenant administration:

- `POST /v1/admin/tenants`
- `POST /v1/admin/tenants/{tenantId}/activate`
- `POST /v1/admin/tenants/{tenantId}/suspend`
- `POST /v1/admin/tenants/{tenantId}/restore`
- `POST /v1/admin/workspaces`
- `POST /v1/admin/tenants/{tenantId}/default-workspace`
- `POST /v1/admin/principals/resolve`
- `POST /v1/admin/memberships`
- `POST /v1/admin/memberships/{membershipId}/revoke`
- `POST /v1/admin/capability-grants`
- `POST /v1/admin/capability-grants/{grantId}/revoke`

Publication and routing:

- `POST /v1/admin/publishers`
- `POST /v1/admin/agent-definitions`
- `POST /v1/admin/agent-definitions/{definitionId}/versions`
- `POST /v1/admin/installations`
- `POST /v1/admin/deployments`
- `POST /v1/admin/pools`
- `POST /v1/admin/pools/{poolId}/workers`

Client execution:

- `POST /v1/queries`
- `GET /v1/runs/{runId}`
- `GET /v1/runs/{runId}/events`
- `GET /v1/runs/{runId}/result`
- `POST /v1/runs/{runId}/cancel`
- `POST /v1/runs/{runId}/grants`
- `POST /v1/runs/{runId}/grants/{grantId}/revoke`

Worker execution:

- `POST /v1/worker/claims`
- `POST /v1/worker/attempts/{attemptId}/heartbeat`
- `POST /v1/worker/attempts/{attemptId}/park`
- `POST /v1/worker/attempts/{attemptId}/complete`
- `POST /v1/worker/attempts/{attemptId}/fail`
- `POST /v1/worker/attempts/{attemptId}/executions`
- `POST /v1/worker/executions/{executionId}/evidence`
- `POST /v1/worker/executions/{executionId}/checkpoints`
- `POST /v1/worker/executions/{executionId}/actions`
- `POST /v1/worker/executions/{executionId}/finish`

Cases:

- `POST /v1/cases`
- `GET /v1/cases/{caseId}`
- `GET /v1/cases/{caseId}/timeline`
- `POST /v1/cases/{caseId}/transitions`
- `POST /v1/cases/{caseId}/complete`
- `POST /v1/cases/{caseId}/cancel`
- `POST /v1/cases/{caseId}/reopen`
- `POST /v1/cases/{caseId}/participants`
- `POST /v1/cases/{caseId}/tasks`
- `POST /v1/tasks/{taskId}/transitions`
- `POST /v1/tasks/{taskId}/assignments`
- `POST /v1/tasks/{taskId}/dependencies`
- `POST /v1/cases/{caseId}/waits`
- `POST /v1/waits/{waitId}/satisfy`
- `POST /v1/waits/{waitId}/cancel`
- `POST /v1/cases/{caseId}/attention`
- `POST /v1/attention/{attentionId}/resolve`

Artifacts and context:

- `POST /v1/artifact-uploads`
- `POST /v1/artifact-uploads/{uploadId}/finalize`
- `GET /v1/artifacts/{artifactId}`
- `GET /v1/artifacts/{artifactId}/content`
- `POST /v1/context-items`
- `POST /v1/context-manifests`
- `POST /v1/context-manifests/{manifestId}/compile`

External actions:

- `POST /v1/actions`
- `GET /v1/actions/{actionId}`
- `POST /v1/actions/{actionId}/approve`
- `POST /v1/actions/{actionId}/reject`
- `POST /v1/actions/{actionId}/cancel`
- `POST /v1/actions/{actionId}/request-reconciliation`
- `POST /v1/actions/{actionId}/compensate`
- `POST /v1/provider-callbacks/{provider}`
- `POST /v1/admin/recovery/unfreeze`

Client and administration mutations require `Idempotency-Key`; state
transitions also require `expectedVersion`. Worker mutations use attempt token,
generation, and worker request ID. Provider callbacks use provider delivery and
operation identity. Creates return `201`, query acceptance returns `202`, reads
and accepted transitions return `200`, and authorization-safe missing resources
return `404`. List endpoints use `limit` plus opaque `after` cursor. The exact
body fields and bounds are committed in generated OpenAPI before the route is
implemented. Generic table CRUD and arbitrary event append are forbidden.

Client action routes prepare, approve, cancel, compensate, or enqueue a
reconciliation request; they never call providers. Worker action preparation is
attempt-authenticated. Only the coordinator claims and executes dispatch or
reconciliation attempts. Recovery unfreeze is `platformAdmin` and is available
only while recovery freeze is configured.

## 17. Contract rules

- Define request and response schemas once.
- Generate OpenAPI and SDK types from that source.
- Commit generated artifacts and fail CI on drift.
- JSON fields are camelCase.
- Datetimes are RFC 3339 UTC.
- Unknown additive response fields are tolerated.
- Pagination uses bounded keyset cursors.
- Authorization errors do not reveal cross-tenant existence.

Stable error codes:

- `authentication_required`
- `permission_denied`
- `tenant_scope_violation`
- `not_found`
- `version_conflict`
- `idempotency_conflict`
- `stale_attempt`
- `invalid_transition`
- `policy_denied`
- `approval_required`
- `validation_failed`
- `route_not_found`
- `ambiguous_route`
- `completion_requirements_unmet`
- `action_reconciliation_required`
- `capability_not_installed`

Every error includes a safe message, correlation ID, retryability, and bounded
structured details.

## 18. Security

- Force RLS with both `USING` and `WITH CHECK` on every shared tenant table.
- Index direct RLS columns.
- Derive tenant and principal context from trusted authentication.
- Require business authorization in addition to tenant equality.
- Keep platform publication administration separate from tenant authority.
- Restrict security-definer functions to a trusted search path, qualified
  object names, bounded inputs, no arbitrary SQL, and no `PUBLIC` execution.
- Store secret-manager handles, never raw provider credentials.
- Redact tokens, credentials, personal data, artifact bodies, and context
  content from logs.
- Encrypt traffic and production storage.
- Deny runtime DDL and protected-table DML.
- Test every command family with two tenants and missing context.
- Run grants do not bypass event redaction or artifact classification.

## 19. Observability and recovery

Record metrics and structured logs for:

- API latency, errors, and authorization denial;
- outbox backlog and publication retries;
- queue lag, claim, heartbeat, expiry, dead work, and redrive;
- stale attempt and fencing rejection;
- long-running cases and waits;
- unknown actions and reconciliation;
- artifact and context failures;
- migration and component-version drift.

Committed state must survive API, coordinator, worker, queue, and database
process restarts.

Before production use:

- document backup and restore commands;
- test an isolated PostgreSQL restore;
- verify referenced object-store content by hash;
- start restored systems with dispatch and external actions frozen;
- reconcile uncertain actions and queue/outbox state before unfreezing.

`AGENTDB_RECOVERY_MODE=freeze` is the startup freeze. In this mode the API
serves reads and reports `dispatchFrozen: true` from `/ready`, but rejects new
queries, worker claims, action dispatch, and timer release with `503`. An
audited platform-admin unfreeze command succeeds only when:

- no expired publishing/maintenance lease remains;
- each pending semantic dispatch has zero or one live queue job;
- published outbox messages have matching delivery evidence;
- every `dispatching` or `unknown` action has a recorded reconciliation
  disposition.

Automated PITR, multi-region recovery, external integrity anchoring, compliance
profiles, and measured tenant-sharding envelopes are later production programs.

## 20. Deferred features

Do not implement these in the first release:

- organizations, teams, business hierarchies, and their memberships;
- per-tenant `tenant_t_<opaque>` domain schemas and tenant module execution;
- external publisher signing keys, signature verification, and key rotation;
- quota, occupancy, entitlement, pricing, and model-budget reservations;
- generic tool and tool-version catalog;
- generic policy-expression engine;
- generic state-machine engine;
- proposal/version competition framework;
- dynamic schema judge, scratch environment, or migration executor;
- agent-proposed production schema changes;
- signed tenant module marketplace or starter CRM/ERP modules;
- ingestion pipeline and derived analytics;
- learning, experiment, or rollout automation;
- vector, graph, text-to-SQL, or dynamic interface generation;
- optional direct SQL access;
- legacy Cogit or AI Org backfill and dual-system cutover;
- hosted public gateway, marketplace UI, or billing;
- Factory domain module or legacy Factory schema migration;
- multi-region deployment and automatic sharding;
- external stream integrity anchors;
- arbitrary cross-case dependency graphs;
- plural-owner policy engine;
- full classification and retention profile engines;
- channel-specific intake adapters and ingress resolution pipelines;
- decisions, handoffs, communications, recurring schedules, and evaluation
  registries;
- Cogit legacy SDK routes and `QueueItem` compatibility projections.

Admitted Cogit integration scope is defined in §1.2 and executed through the
accepted proposal. Do not list admitted features here.

Deferred features have no migrations, routes, SDK methods, jobs, configuration,
Compose services, or release-manifest advertisement. Unknown unadvertised
routes return `404`. `capability_not_installed` applies only when a deployed
profile explicitly advertises an optional operation but its adapter is absent.

## 21. Implementation milestones

Work in this order. Each milestone is a vertical increment, not a source for new
tickets.

### M0 — Verify the existing foundation

- [ ] Restore a clean install using Node 22, pnpm, Docker, and PostgreSQL 17.
- [ ] Verify migrations, checksums, roles, extensions, separate pools, service
      entry points, and health/readiness probes.
- [ ] Update repository entry-point guidance to make this document active,
      remove hard-coded Specification 1.1/Slice A authority checks, and retire
      factory/sprint-DAG workflow tests from product CI.
- [ ] Migrate existing component-version and `/version` output to the six
      compatibility surfaces in §9.1.
- [ ] Keep working foundation code; remove only proven duplication.
- [ ] Make `pnpm verify` compare pre/post worktree state and move the
      initially-clean assertion to `pnpm verify:pristine`.

Exit: fresh install, repeated migration, service startup/shutdown, and current
product CI suites pass. Verification compares pre/post worktree state and fails
only when it dirties the tree; `verify:pristine` requires an initially clean
tree.

### M1 — Tenant, security, objects, and events

- [ ] Implement tenant/principal/workspace identity and `begin_request`.
- [ ] Implement forced RLS and role-negative tests.
- [ ] Implement objects, relationships, immutable events, stream entries,
      idempotency, inbox, and outbox.
- [ ] Add administration and event read APIs.
- [ ] Establish `@agentdb/contracts`, generated OpenAPI, and SDK drift checks.

Exit: two tenants can independently create and read objects; cross-tenant
read/write/inference fails; projection, event, and outbox commit atomically.

### M2 — Publication and asynchronous run vertical

- [ ] Implement publisher, definition, immutable version, installation,
      deployment, pool, and worker routing.
- [ ] Implement minimum artifact upload/linking needed by versions, query input,
      evidence, and results.
- [ ] Implement `POST /v1/queries`, runs, grants, work, dispatches, attempts,
      executions, and results.
- [ ] Integrate pg-boss through the outbox and worker claim API.

Exit: one query reaches one compatible worker, survives restart, and returns a
grant-protected result without duplicate semantic run/work records. A replaced
attempt may legitimately have its own execution.

### M3 — Cases and long-running coordination

- [ ] Implement cases, tasks, participants, assignments, dependencies, waits,
      attention, and timers.
- [ ] Implement park, expiry, replacement, checkpoint, and resume.
- [ ] Add explicit case completion and reopen.

Exit: a virtual six-month case waits without an active process or lease, resumes
under a replacement worker, preserves its timeline, and completes only when its
requirements pass.

### M4 — Context, artifacts, and safe actions

- [ ] Complete object-store-backed artifact lifecycle and cleanup.
- [ ] Implement bounded context selection, manifests, and compiled snapshots.
- [ ] Implement intent-before-effect actions, approval, unknown state,
      reconciliation, and compensation.

Exit: the system can reconstruct exact authorized input and evidence, and a
provider timeout cannot cause an automatic duplicate effect.

### M5 — Release hardening

- [ ] Complete generated-contract drift checks.
- [ ] Run the full tenant-negative and role-negative matrix.
- [ ] Test process and database restart recovery.
- [ ] Test backup restore with queue/outbox/action reconciliation frozen.
- [ ] Add named operational metrics and runbooks.
- [ ] Publish the six-surface release manifest.

Exit: all acceptance scenarios below pass in CI and `pnpm verify` does not
modify the pre-existing working tree. Clean CI additionally runs
`pnpm verify:pristine`.

### M6 — Cogit integration (after Sprint 014 prerequisite)

Execute the admitted scope in §1.2 through the accepted Cogit integration
proposal. Sprint 014 packaging, authentication, object storage, coordinator
scheduling, observability, and restore gates must pass first.

- [ ] Deliver intake, normalized signals, model/tool trace evidence, complete
      claim context, and Cogit runtime integration as vertical behavior.
- [ ] Reconcile one contract authority and generated Python and TypeScript
      clients.
- [ ] Prove real-stack restart, replay, tenant isolation, and cutover gates.

Exit: the proposal definition of done and Wave 5 cutover gates pass without
partial installation of deferred subsystems.

## 22. Acceptance suite

Implement these as a small number of parameterized test files. Do not create one
ticket or one test file per bullet.

The acceptance harness provides a fake clock, transaction failpoints before
each commit boundary, deterministic provider and queue fakes, two seeded
tenants, and unique sentinel secrets. Assertions compare HTTP status/body,
canonical row counts, stream positions, queue job IDs, and sanitized telemetry.

### Installation and contracts

1. Fresh install and repeated migration produce identical normalized catalogs,
   grants, checksums, and component versions.
2. Modified applied migration, a missing six-surface key, digest drift, or an
   incompatible product/schema/API/queue version blocks readiness or release.
3. OpenAPI, SDK types, and server schemas have no drift.
4. Runtime roles cannot perform DDL or protected-table DML.

### Tenancy and authorization

5. Tenant B receives authorization-safe `404`/empty pages and unchanged counts
   when reading, listing, relating, or mutating Tenant A IDs.
6. Missing or forged request context fails closed.
7. Suspended tenants cannot submit or claim new work.
8. Run grants are the exclusive ACL; object grants do not authorize runs, and
   revoked grants hide run/event/result/artifact data even on idempotent replay.

### Events and atomicity

9. A failpoint at each transaction boundary proves projection, event, stream,
   and outbox either all commit or all roll back.
10. Concurrent append allocates unique ordered positions and matches committed
    `agentdb-event-v1` record/stream golden hashes.
11. Event and attribution updates/deletes fail; correction appends.
12. Identical idempotency replay returns the original result; changed input
    conflicts.

### Query and execution

13. Query acceptance creates run, grant, work, dispatch, events, and outbox but
    no attempt or execution.
14. Route resolution returns exactly one route or fails before durable work.
15. Concurrent pool-worker claim without caller tenant input derives the
    dispatch tenant and creates one current attempt.
16. After replacement, every stale worker command family fails, including
    evidence, artifacts, checkpoints, waits, actions, park, and settle.
17. Completion records one result and settles transport idempotently.
18. Stopping and restarting API, coordinator, worker, queue-adapter clients,
    and PostgreSQL at injected boundaries reconstructs run status, timeline,
    and result.

### Cases and waits

19. Task or execution success does not close a case.
20. Concurrent case transition has one winner and one version conflict.
21. Task dependency cycles are rejected.
22. A fake-clock six-month wait retains no worker/attempt/queue lease and
    resumes from current truth after one due timer.
23. Explicit completion returns `completion_requirements_unmet` until every
    fixed §13 requirement passes.
24. Reopen preserves and supersedes the prior outcome.

### Context, artifacts, and actions

25. Context manifests contain only authorized, classified, byte/item-budgeted
    inputs and reproduce exact canonical UTF-8 bytes and hash.
26. Large content uses a hash-verified artifact; expired/replaced upload leases
    cannot finalize and fenced cleanup cannot delete a live replacement.
27. No provider call occurs before committed action intent.
28. Timeout after possible dispatch becomes `unknown`.
29. Non-idempotent retry is blocked until reconciliation proves `not_applied`.
30. Provider-operation uniqueness deduplicates across principals; stale action
    attempts and duplicate callbacks cannot record two outcomes.
31. Compensation is a new authorized action.
32. Seeded credential, token, personal-data, artifact-body, and
    chain-of-thought sentinels do not appear in logs, errors, traces, or
    ordinary event payloads.

### Recovery

33. Outbox failpoints converge to one semantic dispatch and one deterministic
    live queue job.
34. Missing/duplicate/quarantined jobs converge through an immutable
    replacement dispatch with `supersedes_dispatch_id`.
35. `AGENTDB_RECOVERY_MODE=freeze` blocks all dispatch paths until every §19
    reconciliation predicate passes, then an audited unfreeze restores work.

## 23. Validation commands

Use the repository's existing scripts. At minimum, every milestone must pass:

```text
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test:unit
pnpm test:contract
pnpm test:postgres
pnpm test:object-store
pnpm test:stack
```

The release must pass:

```text
pnpm verify
pnpm verify:pristine
```

Focused tests may run during development, but skipped Docker, PostgreSQL,
queue, restart, or end-to-end validation is not release evidence.

## 24. Definition of done

AgentDb is done for this specification when:

- milestones M0 through M6 are complete;
- all 35 acceptance scenarios pass;
- the standalone deployment starts from an empty volume;
- generated contracts match implementation;
- tenant and role negative tests pass;
- query, run, case, work, context, artifact, and action verticals survive
  restart;
- admitted Cogit integration scope in §1.2 is complete per the accepted
  proposal;
- no deferred subsystem has been partially installed;
- normal CI and `pnpm verify` pass;
- the implementation can be understood from this document, the generated API
  contract, migrations, and code without consulting the old ticket tree.
