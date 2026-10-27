# AgentDb Build Specification

**Status:** Active implementation specification
**Version:** 2.6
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

The accepted `cogit-library/docs/plans/pgboss-job-ownership.md` direction makes
pg-boss the sole job queue. `docs/db/pgboss-job-ownership-contract.md` records
the pinned package proof and the P0 contract. Its queue ownership rules
supersede any older instruction here to publish through a separate outbox,
claim an eligible core dispatch without a fetched pg-boss job, expire a core
worker lease, compute a retry time, or create a replacement job on timeout.

### Universal policy enforcement extension (accepted 2026-10-26)

The user authorized a configurable enforcement framework with invoice approval
as the initial protected action. Platform and organization (existing tenant)
policies accumulate with agent and verified-user restrictions. Platform policy
publication requires platform authority; organization publication requires its
own administrator. Extend the existing policy catalogue, preserving immutable
versions and all ordinary action permissions. No live invoice policy is activated
by this implementation.

Before the existing invoice action approval transition, resolve and evaluate
the complete current policy set within the authoritative service. Missing
coverage or unavailable authority holds the action. An explicit trusted empty
set is distinct from failed resolution. Exact review may be supplied by an
authorized human or designated reviewer agent, never self-review. Relevant
policy/fact/evidence changes invalidate affected clearances before the next
protected transition. Bind reservation to the stable business operation and
immutable payload; retries and unknown outcomes must not create another effect.

Use registered bounded checks and authenticated semantic evidence with explicit
temporal configuration. General expression engines and organization hierarchies
remain deferred. No routing confidence, financial threshold, deadline or
retention default becomes a business rule. Network/model evaluation stays
outside SQL transactions and its inputs are revalidated before commit.

Existing case/task/wait/timer state owns durable requirements and automatic
continuation. Expiry establishes elapsed time, never approval. Continuation
preserves exact checkpoint lineage and obtains fresh policy authority. The
fetched pg-boss transaction materializes and binds at most one eligible successor
before acknowledging delivery; no additional scheduler or canonical store.

The versioned `universal-policy.v1` contract is separate from the legacy admitted
`runtime.checkpoint.v1` contract. Authority-bearing decisions use strict bounded
schemas, exact operation binding and complete per-binding coverage. Published
legacy migrations and module artifacts remain immutable. The detailed contract
and three owners are recorded in
[the implementation context](parallel/universal-policy-enforcement/CONTEXT.md).

### 1.1 Cogit integration scope (accepted)

The accepted 2026-10-06 invoice-module-installation proposal additionally admits
optional approved first-party database packages. Agents declare exact package,
artifact, export and contract identities; a deployment operator installs them
before admission. AgentDb owns the immutable registry, tenant binding, migration
ledger, dispatcher, settings and policy snapshots, fencing, evidence loading and
resource catalog. Packages own their domain SQL, schemas, validators and evidence
semantics. Runtime callers cannot install packages or submit SQL.

Migrations through 167 remain immutable historical artifacts. Migrations 168–178
adopt existing invoice storage, revoke historical bypass entry points and route
domain operations through registered exports. Fresh tenant creation and logical
specialization never instantiate optional invoice tables. The deployment ABI,
approval boundary and compatibility rules are specified in
`docs/db/optional-database-modules.md`. This scope supersedes earlier fixed invoice
API or platform-owned invoice module descriptions without weakening their data,
proof or governance guarantees.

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

### 1.3 Lifecycle reconciliation (WS0-T03)

On 2026-09-04, lifecycle semantics for Cogit integration were reconciled and
recorded. §10.11 is binding for implementation. The evidence ledger and full
transition registry live in
`docs/proposals/evidence/agentdb-cogit-lifecycle-decisions.md`.

Implementation must follow the **accepted target** in §10.11. Where the
current database or API behavior differs, the evidence document lists the gap;
do not treat today's partial behavior as the final semantics.

### 1.4 Package ownership and client release policy (WS0-T04)

On 2026-09-04, package names, import paths, publisher ownership, pin phases,
and `0.1.0` collision rules were decided for Cogit integration. The evidence
ledger lives in
`docs/proposals/evidence/agentdb-cogit-package-ownership.md`. The operation
matrix (`docs/proposals/evidence/agentdb-cogit-operation-matrix.md`) documents
wire-level incompatibilities (INC-01..INC-10); this section binds **release
identity** only.

#### Sole publisher

AgentDb is the **sole publisher** of production HTTP client packages. Cogit
repositories may retain provisional generated trees and fixture packages for
mock, CI, and rollback until cutover gates pass; they must not publish
production wheels or npm tarballs under the canonical names below.

#### Canonical production packages

| Language   | Distribution name | Import / require | Source of truth                                                     |
| ---------- | ----------------- | ---------------- | ------------------------------------------------------------------- |
| Python     | `agentdb-client`  | `agentdb_client` | `@agentdb/contracts` → generated OpenAPI → standard generator (WS6) |
| TypeScript | `@agentdb/sdk`    | `@agentdb/sdk`   | same                                                                |

`@agentdb/contracts` is the semantic registry. It is an internal workspace
package, not a published HTTP client. OpenAPI (`docs/openapi.json`), both
generated clients, and `docs/release-manifest.json` digests are subordinate
release artifacts.

The interim custom Python tree under `clients/python/agentdb/` (import root
`agentdb`) is a **pre-standard-generator workspace artifact**. It must not be
published to a shared index. WS6-T06 replaces it with `agentdb_client` output
from the reconciled AgentDb OpenAPI.

#### Cogit provisional compatibility names

Until WS8-T09 retires them, Cogit-generated clients remain available only under
explicit **provisional** distribution names that cannot collide with canonical
packages on semver resolution:

| Role                                            | Provisional distribution            | Typical import today      | Retire after                                     |
| ----------------------------------------------- | ----------------------------------- | ------------------------- | ------------------------------------------------ |
| Python client (publication-query rehearsal)     | `cogit-agentdb-client-provisional`  | `agentdb_client`          | WS8-T09                                          |
| TypeScript client (publication-query rehearsal) | `@cogit/agentdb-client-provisional` | `agentdb-client` (module) | WS8-T09                                          |
| Contract fixtures / Prism mock                  | `agentdb-contract`                  | `agentdb_contract`        | mock/tests only; not production client authority |

Renaming Cogit package manifests to these provisional names is **WS7-T01**
implementation. Until then, path pins to Cogit trees are allowed for local
development but must be labeled provisional in lockfiles and documentation.

#### Resolving incompatible `0.1.0` behavior

PyPI and uv normalize `agentdb-client` and `agentdb_client` to one distribution
identity. Two incompatible Python artifacts currently share the `0.1.0` label
(AgentDb interim custom client vs Cogit OpenAPI-generated client — matrix
INC-08). To prevent semver-only ambiguity:

1. **Cogit provisional** packages stay at version `0.1.0` only under the
   provisional distribution names above; they are never republished as
   `agentdb-client`.
2. **AgentDb canonical** client is first published to a shared artifact store at
   **`0.2.0`** when Gate 6 passes (WS6-T06). The product/OpenAPI/SDK surfaces
   may still record `0.1.0` compatibility metadata; the **client package
   version** bumps to break the collision.
3. **Semver-only installs are forbidden** for either client in production
   lockfiles. Every consumer pin must include an immutable artifact digest (see
   below).
4. CI and release verification must reject dependency resolution that selects
   a client wheel or tarball without a matching SHA-256 in the release manifest
   or an explicitly allowlisted provisional rollback pin.

TypeScript has no npm name collision today (`@agentdb/sdk` vs Cogit
`agentdb-client`), but the same digest rule applies once AgentDb publishes
tarballs.

#### Pin phases (policy)

| Phase                            | When                             | Consumer behavior                                                                                                                              | Artifact                                                           |
| -------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| **A — provisional path**         | Now through Gate 5               | Cogit uses editable/path pins to its provisional trees; AgentDb uses workspace `@agentdb/sdk` and `clients/python/`                            | No shared-index client publish                                     |
| **B — candidate path or digest** | Gate 6 (WS6-T06) through WS7-T01 | Cross-repo development may path-pin an AgentDb checkout **or** consume a staged wheel/tarball with recorded digest                             | AgentDb-built candidate artifacts                                  |
| **C — immutable digest**         | WS7-T01 onward                   | Production lockfiles pin URL or registry coordinate **and** SHA-256; provisional packages retained only under compatibility names for rollback | `release-manifest.json` client digests (WS6 adds artifact entries) |
| **D — provisional retirement**   | WS8-T09                          | No production import of Cogit provisional clients or hand-written OpenAPI authority                                                            | AgentDb packages only                                              |

Recording digest pins in manifest files and Cogit lockfiles is **WS6/WS7
implementation**, not part of this policy task.

#### Deprecation and retirement boundaries

- **Now (Gate 0):** Cogit `packages/agentdb-client-*` and frozen
  `packages/agentdb-contract/openapi.yaml` are compatibility inputs only (see
  proposal §3.9).
- **WS6-T06:** AgentDb flips to standard-generated canonical outputs; interim
  `clients/python/agentdb/` retires from the release path.
- **WS7-T01:** Cogit renames provisional packages, pins AgentDb candidate by
  digest, and stops treating semver `0.1.0` as authoritative.
- **WS8-T09:** Production code must not import provisional clients or mock
  contract packages; rollback documentation may reference provisional artifacts
  only before the documented no-lossy-return boundary.

`cogit-agent-sdk` public contracts must not import `agentdb_client` (proposal
WS7-T06). Runtime owns AgentDb transport.

#### Policy vs later implementation

This section records **locked release identity and pin rules** only. It does
**not** authorize edits to package manifests, generators, release manifests, or
Cogit repositories. WS6 owns generator port, shadow parity, canonical output
paths, wheel/tarball build, and manifest digest fields. WS7 owns Cogit runtime
pin and adapter refactors. WS8 owns cutover and provisional retirement.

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
19. AgentDb is the sole publisher of production HTTP client packages named
    `agentdb-client` (Python, import `agentdb_client`) and `@agentdb/sdk`
    (TypeScript). Cogit provisional clients use explicit compatibility names
    (§1.4). Production client pins require immutable artifact digests; semver-only
    resolution of client packages is forbidden.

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

Runs the designated pg-boss supervisor and scheduler, and handles concrete
scheduled maintenance, action dispatch, and reconciliation jobs. Business
checks and provider logic remain in the existing handlers. The coordinator
does not independently decide job eligibility, retry timing, or worker expiry.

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
coordinator retain separate core and queue pools for ordinary operations.
Atomic core state plus queue enqueue/settlement uses **one** queue-role
connection and narrow core SECURITY DEFINER command grants. Two pools cannot
share a PostgreSQL transaction.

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

When client wheels and npm tarballs are published (Gate 6 onward), the release
manifest also records their SHA-256 digests alongside `generatedClients`
source digests. A consumer lockfile must pin both version and digest (§1.4).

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

The queue transaction roles may receive `USAGE` on `core` and `EXECUTE` on
explicitly enumerated SECURITY DEFINER bridge commands needed to atomically
admit or settle business work with pg-boss. They receive no direct DML on core
tables. A pg-boss role must never rely on a second pool's transaction for the
same atomic handoff.

Pool workers have no database role or credentials. The API verifies the
pool-worker credential, establishes a worker request context on the transaction
connection, and invokes the narrow claim/attempt commands. Queue-backed claim
and follow-up transactions use `agentdb_queue_api` with the grants above.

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

Case granularity is caller-defined. A case may represent any durable
coordination scope the deployment chooses (single item, collection, program,
conversation, or multi-year matter). AgentDb provides object-backed identity,
tasks, relationships, and completion policy—not a domain-specific case schema
such as invoice-per-case. Cross-case task dependencies remain deferred.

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

Action reads preserve current-attempt evidence. After successful reconciliation
clears the current attempt, they expose only the latest reconciliation attempt's
evidence when that attempt is completed, succeeded, and `applied`, bound to the
same tenant and action. They never combine historical attempts or fall back for
unknown, review, retry, or failed actions. Migration 198 repairs this projection
without changing response fields, artifact authorization, or compatibility
surface 194; the release manifest requires the additional migration.
Migration 199 also rejects direct queue-role admission and job binding for a
settled dispatch, including terminal imports that have no broker job.

### 10.9 Reliability support

- `idempotency_records`: request commitment and accepted result.
- `inbox_messages`: external message deduplication.
- `outbox_messages`: transactional delivery intent.
- `maintenance_claims`: bounded coordinator claim and fence.

### 10.10 Lifecycle transitions

- Run: `accepted → queued`; `queued → running | cancelled`; `running ↔
waiting`; `running | waiting → succeeded | failed | cancelled`.
  Cancellation cannot erase executions or uncertain actions.
- Work: `ready → queued → claimed → parked | settled | dead`. Queue expiry and
  redelivery are pg-boss transitions; the core lifecycle is business/audit
  state and never creates replacement work merely because its own clock ran out.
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

### 10.11 Lifecycle reconciliation (binding)

These policies close WS0-T03. The transition registry, current implementation
gaps, and evidence paths are in
`docs/proposals/evidence/agentdb-cogit-lifecycle-decisions.md`.

#### Projection rebuild

- Immutable truth: events, **event_objects** (multi-object links), stream entries,
  artifacts, checkpoints, action intents, context manifests, and compiled
  snapshots.
- **Rebuildable v1:** case, task, run lifecycle projections; participant,
  assignment, dependency, wait, and attention lifecycle fields; authorized
  timeline read models.
- **Not rebuildable:** work items, dispatches, attempts, executions, actions,
  outbox, inbox, and idempotency records. Rebuild never republishes queue work,
  model calls, tool calls, or external actions.
- Rebuild runs on the coordinator under fenced maintenance claims; shadow
  compare before swap.
- **Cutline:** rebuild requires event schema versions and stream heads at or
  above the registered minimum. History below the cutline fails explicitly with
  `capability_not_installed` or `validation_failed`; it is not silently skipped.

#### Work lineage (WS3-T04)

Work items gain lineage fields owned by WS3-T04:

- `root_work_item_id` (wire `rootWorkItemId`) — stable identity of the logical
  work lineage (required on create).
- `supersedes_work_item_id` (wire `supersedesWorkItemId`) — optional
  predecessor in the same lineage.
- `settlement_kind` (wire `settlementKind`) — bounded enum recorded when work
  becomes `settled`:
  `succeeded`, `failed`, `cancelled`, `superseded`, `continued`.

Semantic work uses lifecycle **`settled`** for all terminal semantic outcomes,
including cancellation and supersession; `settlement_kind` distinguishes
intent. Continuation and cancellation therefore do not overload lifecycle with
ambiguous terminal states.

#### Task settlement (policy v1)

When work with a linked `task_id` settles, evaluate **all required logical work
lineages** for that task (grouped by `root_work_item_id`) in the same transaction
under the case lock:

1. In policy v1, every distinct `root_work_item_id` linked to the task is required.
   A later optional-work policy must be explicit and versioned.
2. Evaluate only the **current leaf** of each lineage (the row not superseded by
   a successor). Historical dead, failed, cancelled, continued, or superseded
   rows remain evidence but do not override an explicitly authorized redrive.
3. **Precedence:** a current leaf with terminal non-retryable failure, `dead`,
   or `settlement_kind = cancelled` outranks success. If any required current
   leaf has one of those outcomes, the task becomes `failed` even if another
   lineage succeeded.
4. **Success:** transition task from `in_progress` or `waiting` to `completed`
   only when every required lineage's current leaf has
   `settlement_kind = succeeded`.
5. **Retryable failure or expiry:** do not terminalize the task while a lineage
   has retryable non-terminal work.
6. Emit `task.settled`. Invoke dependency unblocking (§ dependency) when the
   task becomes terminal. Manual `tasks.transition` remains for tasks without
   work linkage.

**Current gap:** work settle does not yet update tasks automatically; lineage
fields are not yet on `work_items`.

#### Explicit case completion

Unchanged: only `cases.complete` closes a case. Policy v1 checks required
tasks, mandatory waits, open attention, uncertain actions, completer authority,
and expected version. Task, run, execution, or work success never closes a case.

**Current state:** completion command and policy v1 are implemented.

#### Wait continuation

Terminal waits (`satisfied` or `expired`) do not create work in the client
command. The coordinator materializes exactly one **successor lineage** work
item under **wait and case lock**:

1. Acquire wait row and case lock; use deterministic idempotency/source
   identity `(tenant, wait_id, 'wait.continuation')` — event lookup alone is
   not a race-safe dedupe rule.
2. Transition predecessor **parked** work to `settled` with
   `settlement_kind = continued` (or `superseded` when replaced without
   execution).
3. Create exactly one successor `work_item` with higher generation,
   `supersedes_work_item_id` pointing at the predecessor, shared
   `root_work_item_id`, dispatch, and outbox record.
4. Obsolete predecessor dispatch; never reactivate old attempt.

Park during a wait releases attempt and transport leases.

**Current gap:** wait terminalization exists; continuation materialization and
lineage settlement do not.

#### Dead work and redrive

When attempt exhaustion reaches the **server policy v1** retry budget (default
five expirations counted per `root_work_item_id` lineage), work becomes `dead`,
dispatch becomes `obsolete`, attention is requested, and `work.dead` is appended.
The budget is **not** caller- or tenant-configurable without a new versioned
retry policy. Redrive is an explicit authorized command that creates a new work
item with the same `root_work_item_id`, a higher generation, and
`supersedes_work_item_id` pointing at the dead current leaf. It never mutates the
dead row; task settlement evaluates the new current leaf.

**Current gap:** expiry requeues work; `dead` is never assigned.

#### Same-worker claim replay and attempt credentials

Migration `000068__scheduler_security_hardening.sql` establishes the accepted
credential model:

1. **First claim** for a dispatch generates a random 256-bit token secret,
   stores `hash_attempt_token(secret)` in `work_attempts.token_hash`, and
   returns the secret **once** in the claim response.
2. **Idempotency records must not persist bearer plaintext.** Stored claim
   idempotency bodies omit the `token` field (or replace it with a redacted
   placeholder). This is an intentional exception to exact idempotency response
   replay for secrets (§11).
3. **Same-worker replay** (idempotency replay or redelivery while the attempt
   remains active for that worker) preserves `attemptId` and `generation` but
   **atomically rotates** to a fresh random token/hash and invalidates the prior
   token. The response returns the new secret once.
4. **Reject:** different worker on an active attempt; stale or obsolete
   dispatch; expired lease without coordinator expiry handling.

Verification compares `hash_attempt_token(presented_token)` to stored
`token_hash` via `core.verify_attempt_credential`.

Complete claim context (case, task, input, context snapshot) extends the
response without changing the credential model.

**Current gap:** `000068` stores the token in the idempotency result and rejects
same-worker redelivery without an idempotency key instead of rotating; target
behavior above is binding for WS3-T03.

#### Dependency unblocking

Each `task_dependencies` edge carries a bounded **`condition_kind`** (wire
`condition`):

- `completed` — predecessor must be `completed`.
- `terminal` — predecessor must be `completed` or `cancelled` (default where
  compatibility with today's insert-time blocking requires it).

When a predecessor becomes terminal, evaluate each `blocked` successor under
case lock. If the condition is unsatisfied (for example, predecessor
`cancelled` but edge requires `completed`), **do not unblock**; create an
attention item explaining the unsatisfied dependency. Emit `task.unblocked` only
when the condition is satisfied. Cycle and cross-case edges remain rejected at
insert.

**Current gap:** blocking on dependency insert only; no typed condition column.

Case cancel is a compound command: cancel eligible waits and timers; obsolete
undispatched work; supersede active attempts; cancel non-terminal tasks; cancel
prepared or awaiting-approval actions; route `dispatching` or `unknown` actions
to reconciliation instead of `cancelled`; cancel non-terminal runs tied to the
case. Append `case.cancellation.propagated` with bounded disposition details.
Stale workers cannot settle after cancellation commits.

**Current gap:** cancel updates the case row only.

#### Uncertain actions

Follow §10.8 and §15. Possibly applied effects become `unknown`, never
`cancelled`. Case completion stays blocked while uncertain actions remain.
Case cancel routes uncertain actions to reconciliation. Resume blocks while
uncertain linked actions remain.

**Current state:** action lifecycle and completion guard are implemented. Cancel
propagation and resume blocking gaps remain.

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
`permission_denied` while retaining the idempotency record.

**Secret exception:** for `worker.claims`, idempotency records store
`attemptId`, `generation`, and dispatch metadata but **never** the attempt token
plaintext. Idempotency replay for claims returns the stored metadata and issues
a **fresh rotated token** via the same path as same-worker redelivery (§10.11).
This is the only intentional deviation from byte-identical idempotency response
replay.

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
current attempt and returns a one-time random attempt credential (§10.11).
Same-worker replay preserves attempt identity but rotates the token. Every
subsequent worker mutation revalidates worker identity, work state, attempt ID,
token hash, generation, and expiry.

Completion stores result evidence, updates run/work projections, evaluates
linked task settlement when applicable (§10.11), appends events, and
acknowledges transport idempotently.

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

Wait continuation is coordinator-owned (§10.11). Client wait satisfaction or
timer expiry terminalizes the wait only; the coordinator materializes at most
one continuation work item per wait.

Task settlement runs on work complete or fail when `work_items.task_id` is set
(§10.11). Case cancel propagates as a compound command (§10.11).

## 14. Queue and coordinator behavior

- Every executable job is first enqueued in pg-boss. A worker claim fetches a
  real job from a server-selected queue authorized for its pool and tenant.
  The caller cannot choose another tenant's queue or job. Core dispatch rows
  may remain as audit/projection data, but cannot independently grant work.
- Persist the real pg-boss job ID separately from the stable business key.
  Bind the attempt token to the fetched job and its delivery generation.
  Validate the current pg-boss row and deadlines atomically before heartbeat,
  evidence writes, action preparation, settlement, or cancellation. The exact
  transaction/column contract is in `docs/db/pgboss-job-ownership-contract.md`.
- Save business admission or a stage result and enqueue its pg-boss job or
  successor in one short same-database transaction through the supported
  pg-boss `{ db }` option. Never hold this transaction during external I/O.
- pg-boss owns concurrency, heartbeat, expiration, retry limit, retry delay,
  cancellation, and dead-letter handling. A total of three attempts maps to
  `retryLimit: 2`. Exhausted delivery remains visible for business review.
- Waiting and approval review save business state and complete the current
  delivery. A later event creates one new job using a durable transition key.
  Redelivery first checks the durable outcome. Queue completion alone never
  proves an external financial effect.
- The coordinator runs pg-boss supervision and schedules on its designated
  instance. Maintenance, provider dispatch, uncertain-effect reconciliation,
  and projection rebuild consume concrete pg-boss jobs. No independent core
  timer, retry, expiry, replacement-dispatch, or queue-publication loop remains
  active after cutover.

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
- `POST /v1/admin/installations/{installationId}/retain`
- `POST /v1/admin/installations/{installationId}/retire`
- `POST /v1/admin/deployments`
- `POST /v1/admin/pools`
- `POST /v1/admin/pools/{poolId}/workers`

The platform publication operator retains an exact `(tenantId, installationId,
deploymentId)` cohort before selecting a successor. Retention preserves the old
immutable version for already-pinned work. Retirement disables only a retained
cohort after all its runs, work, processing and actions are terminal. Both commands
require an idempotency key and reuse the guarded database lifecycle functions;
neither grants workers or tenant callers publication authority.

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
- Publish HTTP clients only under the canonical names in §1.4; bind published
  artifact digests in the release manifest; forbid semver-only client pins in
  production (§1.4).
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

- [x] Implement cases, tasks, participants, assignments, dependencies, waits,
      attention, and timers (baseline commands and tables).
- [x] Implement park, expiry, replacement, checkpoint, and resume (baseline).
- [x] Add explicit case completion and reopen.
- [ ] Implement deterministic task settlement, dependency unblocking, wait
      continuation, dead work, redrive, and cancellation propagation per §10.11.

Exit: a virtual six-month case waits without an active process or lease, resumes
under a replacement worker, preserves its timeline, and completes only when its
requirements pass. Cogit integration completes the §10.11 gaps in M6.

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

### M6 — Cogit integration (after Gate 0; Sprint 014 gates consumers only)

Execute the admitted scope in §1.2 through the accepted Cogit integration
proposal.

**Sequencing:**

- After **Gate 0** (authority, lifecycle decisions, package ownership, migration
  map), workstreams **WS1–WS6 may proceed independently** where resource locks
  permit parallel implementation.
- **Sprint 014** deliverables gate only tasks that **consume** production
  packaging, authentication, object storage, coordinator scheduling,
  observability, or restore outputs. They do not serialize independent WS1–WS6
  schema or contract work that respects the migration ownership map.
- **WS8** owns all production proof: real-stack acceptance, cutover, and release
  gates. No production claim is complete until WS8 passes.

- [ ] Deliver intake, normalized signals, model/tool trace evidence, complete
      claim context, and Cogit runtime integration as vertical behavior.
- [ ] Reconcile one contract authority and generated Python and TypeScript
      clients per §1.4 (canonical names, `0.2.0` first publish, digest pins).
- [ ] Prove real-stack restart, replay, tenant isolation, and cutover gates
      (WS8).

Exit: the proposal definition of done and WS8 production gates pass without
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
25. Work settle with a linked task updates task lifecycle per §10.11 without
    closing the case.
26. Predecessor task completion unblocks `blocked` successors exactly once under
    concurrency.
27. Wait satisfaction or expiry materializes exactly one continuation work item;
    duplicate timer or signal delivery does not create two continuations.
28. Exhausted work becomes `dead` with attention; redrive creates a new work
    item; stale workers cannot settle after case cancellation propagates.
29. Same-worker claim replay preserves attempt identity but returns a **fresh
    rotated token**; the prior token is invalid; a different worker cannot claim
    an active attempt; claim idempotency records never store token plaintext.

### Context, artifacts, and actions

30. Context manifests contain only authorized, classified, byte/item-budgeted
    inputs and reproduce exact canonical UTF-8 bytes and hash.
31. Large content uses a hash-verified artifact; expired/replaced upload leases
    cannot finalize and fenced cleanup cannot delete a live replacement.
32. No provider call occurs before committed action intent.
33. Timeout after possible dispatch becomes `unknown`.
34. Non-idempotent retry is blocked until reconciliation proves `not_applied`.
35. Provider-operation uniqueness deduplicates across principals; stale action
    attempts and duplicate callbacks cannot record two outcomes.
36. Compensation is a new authorized action.
37. Seeded credential, token, personal-data, artifact-body, and
    chain-of-thought sentinels do not appear in logs, errors, traces, or
    ordinary event payloads.

### Recovery

38. Outbox failpoints converge to one semantic dispatch and one deterministic
    live queue job.
39. Missing/duplicate/quarantined jobs converge through an immutable
    replacement dispatch with `supersedes_dispatch_id`.
40. `AGENTDB_RECOVERY_MODE=freeze` blocks all dispatch paths until every §19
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
- all **40** acceptance scenarios pass;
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
