# Proposal 012: agent.db

> [!IMPORTANT]
> **Historical implementation/provenance input — superseded.**
> The [AgentDb Canonical Specification](./agent.db%20--%20full%20spec.md) is
> the sole normative semantic authority. This document is retained to explain
> earlier implementation decisions and must not override specification 1.1.

**Status:** Historical input — superseded

**Author:** Engineering  
**Date:** 2026-08-20  
**Scope:** Portable platform persistence, agent coordination, tenant modules, local/hosted parity, and migration from current Cogit persistence

**Related:** [Proposal 006](./006-executable-resident-agent-contract.md) ·
[Proposal 007](./007-runtime-operational-foundation.md) ·
[Proposal 008](./008-cogit-agent-template-v0.md) ·
[Proposal 009](./009-resident-agent-validation-slice.md) ·
[Proposal 010](./010-sdk-contract-hardening.md)

---

## Normative specification set

This document is the decision summary and implementation entry point. The
complete specification is normative as one set:

1. [Research and current state](./012-agent-db/01-research-and-current-state.md)
2. [Architecture](./012-agent-db/02-architecture.md)
3. [Canonical schema](./012-agent-db/03-schema.md)
4. [Database contracts and security](./012-agent-db/04-database-contracts-and-security.md)
5. [Coordination and long-running cases](./012-agent-db/05-coordination-and-long-running-cases.md)
6. [Compatibility and migration](./012-agent-db/06-compatibility-and-migration.md)
7. [Packaging and roadmap](./012-agent-db/07-packaging-and-roadmap.md)

These documents consolidate and supersede the AgentDb research proposal in the
Interview Analyzer repository. They preserve its research, architecture,
schema, database-contract, coordination, compatibility, and delivery work while
applying the decisions made in Proposal 012:

- AgentDb is the only durable platform database;
- `core` replaces `agent_core`;
- runtime-owned SQL is removed rather than retained as a private mirror;
- no permanent Cogit-SaaS-specific schema exists;
- tenant modules cannot alter `core` and use collision-proof physical prefixes;
- model queries are submitted as durable asynchronous work.

---

## 1. Decision summary

`agent.db` is the one durable platform database and coordination product used by
Cogit agents in both standalone and hosted deployments.

It is delivered as a separate repository and release, included in `cogit-core`
as the `agent-db/` git submodule. It contains:

- the canonical PostgreSQL schema and migrations;
- the AgentDb HTTP API;
- the `pg-boss` coordinator;
- the tenant-module migration executor;
- generated OpenAPI and client packages;
- local Compose and production deployment bundles;
- compatibility and migration tooling.

The target PostgreSQL installation has three namespaces:

```text
core
  AgentDb-owned platform identity, product, coordination, evidence,
  governance, and module-registry tables

tenant_<opaque_id>
  tenant-owned business and agent-module tables

pgboss
  vendor-owned queue transport tables
```

There is no durable `cogit-runtime` database, no `cogit_rt_*` namespace, and no
separate `cogit_saas` application schema. Current Cogit SaaS tables are migrated
into the canonical model; they do not remain as a second platform model.

Agent processes receive no direct PostgreSQL credentials. They interact with
AgentDb through authenticated SDK/API contracts.

---

## 2. Motivation

Three persistence systems have evolved independently:

1. Cogit SaaS PostgreSQL contains tenants, users, agents, deployments, tools,
   cases, executions, schedules, data sources, and product configuration.
2. `cogit-runtime` creates private `cogit_rt_*` runs, events, sessions, cases,
   queues, approvals, artifacts, and outbox tables.
3. OSNOVA Attractor evolved from per-repository Factory SQLite into Foundation
   `public.*`, Factory `factory.*`, and `pgboss.*` PostgreSQL schemas.

Each system discovered valid requirements, but their persistence boundaries now
overlap. Runs, events, queues, cases, retries, learnings, and execution evidence
exist more than once with different meanings.

The consequence is not merely duplicated storage. It creates multiple possible
authorities, incompatible local and hosted behavior, ambiguous recovery, and an
unclear answer to where an agent's durable work lives.

`agent.db` resolves the authority question:

> AgentDb is the canonical durable platform. Runtime hosts execute work; agents
> implement behavior; tenant modules store typed business data.

---

## 3. Governing principles

1. **One durable platform.** Local agents and hosted Cogit use the same AgentDb
   schema, API, migrations, queue semantics, and identity model.
2. **Core is protected.** Only AgentDb releases may migrate `core`. Agents and
   tenant modules cannot create, alter, or directly write core tables.
3. **Tenant data belongs to the tenant.** Typed business data lives in the
   tenant's opaque schema, not in an agent-owned database.
4. **Agents use capabilities, not database ownership.** Agent identity and
   authorization are resolved by AgentDb on every command.
5. **A case outlives every execution.** Cases, tasks, work, attempts, runs, and
   executions are distinct identities.
6. **A work item is not a queue job.** Semantic work is stored in `core`;
   `pg-boss` transports references to that work.
7. **Events record facts.** Events are append-only and cannot substitute for
   action intent, current-state projections, or queue work.
8. **External effects require durable intent.** Side-effecting operations use
   action and action-attempt records with idempotency and reconciliation.
9. **No synchronous model-generation API.** Queries are submitted as durable
   asynchronous work and return an execution handle.
10. **No silent local variant.** SQLite and process memory may be used by tests,
    but they are not AgentDb-compatible deployment modes.

---

## 4. Ownership boundaries

### 4.1 AgentDb owns

- tenant, principal, user-account, service, and agent identities;
- agent definitions, immutable versions, installations, and deployments;
- capabilities, tools, policy versions, grants, and entitlements;
- cases, tasks, work items, queue dispatches, and work attempts;
- runs, executions, execution steps, events, and checkpoints;
- sessions/agent instances and conversational continuity;
- artifacts, context manifests, evaluations, and evidence links;
- waits, signals, attention requests, decisions, and handoffs;
- action intent, attempts, reconciliation, and compensation state;
- schedules, timers, inbox, outbox, idempotency, and audit;
- module definitions, versions, installations, and migration history;
- tenant isolation, retention, and schema compatibility.

### 4.2 Cogit Runtime owns

- loading and hosting one agent implementation;
- the model/tool loop;
- translating claimed work into agent input;
- emitting progress and results through AgentDb;
- heartbeating and settling the current work attempt;
- ephemeral in-process state only.

Cogit Runtime owns no durable SQL tables, migrations, queue, outbox, case store,
or execution ledger.

### 4.3 Agent repositories own

- prompts and model policy declarations;
- actions and tool implementations;
- typed input/output contracts;
- deterministic domain logic;
- module dependencies;
- optional signed tenant-module migration bundles;
- eval definitions and fixtures.

Agent code does not manage run IDs, queue leases, retries, tenant records, core
events, or schema upgrades.

### 4.4 Hosted Cogit owns

Hosted Cogit is a product and control surface over AgentDb:

- authentication and user experience;
- marketplace, subscriptions, quotas, and billing behavior;
- agent creation, publication, installation, and deployment workflows;
- administrative operations and support tooling.

These concerns use canonical `core` resources. They do not create a second
Cogit-specific database model.

---

## 5. Physical topology

### 5.1 `core`

`core` is the only Cogit-owned shared schema.

Every tenant-scoped row contains `tenant_id` directly and is protected by forced
row-level security. Internal identifiers are UUIDs. Existing CUID/text IDs are
retained only as migration aliases or explicit external references.

Core migrations are:

- immutable and forward-only in production;
- checksummed;
- executed by a dedicated migrator role;
- protected by a PostgreSQL advisory migration lock;
- applied before API/coordinator rollout;
- rejected when the database version is newer than the running service.

No agent, runtime, module, or general API role has `CREATE`, `ALTER`, `DROP`, or
table-owner privileges in `core`.

### 5.2 Tenant schemas

Each tenant receives one schema named from an opaque immutable identifier:

```text
tenant_t_<opaque_token>
```

The name is generated by AgentDb and never derived from unsanitized tenant,
customer, repository, or agent names.

Tenant schemas contain typed business data installed by governed modules. They
do not contain duplicate core tables for tenants, users, agents, cases, work,
events, or executions.

### 5.3 `pgboss`

`pgboss` remains a separate vendor namespace in the same PostgreSQL database.
This is an implementation boundary, not a separate business-data plane.

AgentDb does not depend on pg-boss table structure as a public contract.
Separate queue roles may use only the pinned library's required operations.

---

## 6. Tenant module model

### 6.1 Module identity

Every published module receives an immutable globally unique `module_id`.

Human-readable publisher/name coordinates are metadata and registry keys. They
do not determine physical object names.

Example:

```text
module_id: mod_7f3a2c
publisher: osnova
name: process-management
version: 1.2.0
```

### 6.2 Collision-free objects

Every module-owned PostgreSQL object is prefixed by its immutable module ID:

```text
tenant_t_ab12.mod_7f3a2c__process_models
tenant_t_ab12.mod_7f3a2c__process_model_versions
tenant_t_ab12.mod_7f3a2c__create_process_model(...)
```

The prefix applies to tables, views, functions, indexes, sequences, and custom
types. Unprefixed module objects are rejected.

Two developers may both define a logical table named `process_models`; their
different module IDs make the physical names collision-free.

Agents that intentionally share the same domain data depend on the same module
ID and contract rather than creating parallel private copies.

### 6.3 Module installation

A module package contains:

```text
module.yaml
contracts/
migrations/
  001_initial.sql
  002_add_document_version.sql
```

The AgentDb module executor:

1. verifies publisher, signature, module ID, version, and checksums;
2. resolves the target tenant schema and assigned object prefix;
3. acquires a tenant/module advisory lock;
4. validates that SQL cannot target `core`, `pgboss`, another tenant schema, or
   objects outside the assigned prefix;
5. applies the migration transactionally where PostgreSQL permits;
6. records the migration and module installation in `core`;
7. grants only the module's declared command/query capabilities.

Agent processes do not execute module DDL.

Local installations may automatically approve trusted local modules. Hosted
installations require platform approval before a module version becomes
installable.

### 6.4 Core references

Tenant module rows may refer to core identities such as `case_id`,
`artifact_id`, or `principal_id`.

The module installer may receive narrowly allowlisted `REFERENCES` privileges
for approved core tables. It receives no core DML or DDL privileges. Where a
cross-schema foreign key is inappropriate, AgentDb validates the referenced
identity through the module command boundary.

---

## 7. Core semantic model

This section defines identities and relationships, not final column-level DDL.

### 7.1 Identity and product

- `tenants`
- `principals`
- `user_accounts` and tenant memberships
- `agent_definitions`
- `agent_versions`
- `agent_installations`
- `agent_deployments`
- `resource_refs`
- `capabilities`
- `tools` and `tool_versions`
- `agent_tool_grants`
- `policy_versions`
- subscription, entitlement, quota, and usage records

An agent definition identifies a publishable product/code lineage. An agent
version is immutable. An installation binds a definition to a tenant. A
deployment identifies a runnable endpoint/version/configuration.

### 7.2 Cases and objectives

- `case_types`
- `cases`
- `case_participants`
- `case_access_grants`
- `case_state_versions`
- `case_events`
- `tasks`
- `task_dependencies`

A case is a durable business lifecycle. A task is an objective within a case.
Closing an execution or task never implicitly closes its case.

### 7.3 Run and execution hierarchy

Factory history exposes a useful distinction that the current SDK/runtime does
not yet express consistently:

- a **run** is one submitted top-level or child orchestration with budget,
  cancellation, selected agent/version, and terminal result;
- an **execution** is one bounded activity period by one agent/service within a
  work attempt;
- a run may contain one execution for a simple resident agent or many
  executions for delegated/multi-agent work.

Candidate resources:

- `runs`
- `executions`
- `execution_steps`
- `execution_events`
- `execution_event_objects`
- `checkpoints`
- `agent_instances`

The final run/execution SDK vocabulary remains an explicit open decision.

### 7.4 Work and transport

- `work_items`
- `queue_dispatches`
- `work_attempts`

`work_items` hold semantic intent and user-visible status.
`queue_dispatches` link work generations to transport jobs.
`work_attempts` record authenticated claims with opaque fencing tokens.

Every worker-originated mutation is checked against the current attempt token.
A stale worker cannot update the case, append accepted evidence, execute an
action, or settle work.

### 7.5 Context, evidence, and evaluation

- `artifacts`
- `artifact_links`
- `context_items`
- `context_links`
- `context_manifests`
- `compiled_context_snapshots`
- `evaluations`

Large transcripts, model messages, files, stdout/stderr, tool payloads, and BPMN
documents are stored in object storage. PostgreSQL stores identity, metadata,
hash, URI, provenance, classification, and relationships.

### 7.6 Waiting and decisions

- `wait_conditions`
- `signals`
- `attention_items`
- `decisions`
- `handoffs`

Long waits do not retain a worker or queue lease. A satisfied wait creates new
work under the same case/run lineage.

### 7.7 Safe side effects

- `actions`
- `action_attempts`

An action records durable intent before an external effect is attempted. An
attempt may finish as succeeded, failed, or unknown. Unknown effects require
reconciliation; absence of completion never proves non-execution.

### 7.8 Integration and audit

- `schedules`
- `timers`
- `inbox_messages`
- `outbox_messages`
- `idempotency_records`
- `audit_events`
- `module_definitions`
- `module_versions`
- `tenant_module_installations`
- `module_migration_runs`

Domain state and its outbox message are committed in one transaction. The
coordinator sends the pre-identified job through pg-boss and reconciles
interrupted dispatch.

---

## 8. API and execution contract

### 8.1 Public interaction

`QueryRequest` and `QueryResult` remain useful semantic contracts. Synchronous
model generation does not.

Target interaction:

```text
POST /v1/queries
  QueryRequest
  -> 202 ExecutionHandle

GET /v1/runs/{run_id}
GET /v1/runs/{run_id}/events
GET /v1/runs/{run_id}/result
POST /v1/runs/{run_id}/cancel
```

The exact resource name may change with the run/execution vocabulary decision,
but the behavior is fixed:

- submission is durable before returning success;
- model work is asynchronous;
- status, events, result, cancellation, and retries are platform-managed;
- the agent implementation does not create or manage its own run record.

The existing synchronous `POST /query` path is removed across SDK, runtime,
template, and agents.

### 8.2 Worker interaction

Runtime workers:

1. claim authorized work through AgentDb;
2. receive work, context, run/execution identity, and attempt token;
3. heartbeat the semantic attempt and pg-boss job;
4. execute the agent;
5. append typed progress and evidence;
6. settle, park, or fail the attempt idempotently.

Queue jobs carry references and bounded routing metadata, not the complete
business payload.

### 8.3 Modules

Module APIs are declared contracts, not generated unrestricted CRUD.

AgentDb validates tenant, principal, installation, case role, capability,
module version, and argument schema before invoking a module command/query.

---

## 9. Local and hosted deployment

### 9.1 Standalone

The local AgentDb bundle contains:

```text
postgres
migrate
api
coordinator
artifact storage or filesystem adapter
```

The first local agent:

1. discovers `AGENTDB_URL`;
2. starts a pinned local AgentDb bundle when none is configured;
3. waits for core and pg-boss migrations;
4. creates or resolves the local tenant and principal;
5. installs required trusted modules;
6. registers its agent definition/version/installation/deployment;
7. receives scoped credentials;
8. starts its runtime worker.

Additional local agents connect to the same AgentDb installation, verify
compatibility, install only missing module versions, and register distinct
agent identities.

### 9.2 Hosted

Hosted Cogit pins and deploys the same AgentDb release. It adds authentication,
UI, billing, publication, and operations through core contracts.

Hosted mode does not:

- maintain a parallel tenant/agent/execution database;
- mirror AgentDb into Cogit-specific tables;
- give agent containers database credentials;
- silently apply unapproved module migrations.

---

## 10. Lessons adopted from Factory DB

### 10.1 Adopt

- distinguish task, work item, queue dispatch, work attempt, run, and execution;
- use pg-boss only as transport;
- checkpoint after bounded work;
- use optimistic checkpoint versions;
- reconcile at startup before workers claim new work;
- run watchdogs for orphaned semantic work;
- make finalization idempotent;
- persist action intent before side effects;
- store exact context/evidence references for evaluation and replay.

### 10.2 Keep in a Factory tenant module

- repositories and workspaces;
- sprints, sprint groups, and planned sprints;
- branches, merges, and delivery records;
- runtime/build profiles;
- specification requirements and run plans;
- product builds and cycles;
- code snapshots and reference repositories;
- Factory-specific learnings, proposals, and self-sprints.

These objects use the Factory module's assigned physical prefix in the tenant
schema.

### 10.3 Do not copy

- per-repository SQLite as shared coordination;
- duplicate Foundation and Factory run/event/queue tables;
- `base_id` as tenant identity;
- legacy composite primary keys;
- queue tables acting as transport;
- inline unbounded transcripts and command output;
- direct agent database access;
- application-only tenant filtering without forced RLS;
- non-transactional domain-write-then-queue-send behavior.

---

## 11. Migration from current Cogit systems

### 11.1 Cogit SaaS

Current `public` tables are classified and migrated into:

- canonical core identities and platform resources;
- tenant module records;
- artifacts/object storage;
- compatibility aliases used only during cutover.

Migration rules:

- one authoritative writer per resource type;
- no indefinite dual-write;
- preserve existing IDs as external references where necessary;
- use temporary compatibility views/routes only during migration;
- remove obsolete `public` tables after validation and cutover;
- do not create a permanent `cogit_saas` schema.

### 11.2 Cogit Runtime

Runtime SQL persistence is retired:

- stop creating `cogit_rt_*`;
- migrate required historical execution/evidence records;
- replace `RuntimeStore` SQL implementations with AgentDb clients/adapters;
- replace `SqlCoordinator` with AgentDb queue/work APIs;
- remove local case completion and local queue authority;
- remove SQLite as a runtime deployment mode.

Proposal 007's runtime-owned durable store and Proposal 009's two persistence
planes are superseded by this proposal.

### 11.3 Factory/Foundation

Foundation and Factory records are mapped by semantics, not copied table for
table:

- generic work, execution, event, checkpoint, attention, action, and artifact
  records move to core contracts;
- Factory business concepts move to a governed tenant module;
- import provenance remains migration tooling;
- duplicate projections become rebuildable views or are retired;
- the legacy Factory SQLite/PostgreSQL backends cease being coordination
  authorities after cutover.

---

## 12. Repository and package shape

Proposed submodule:

```text
cogit-core/
  agent-db/                  # git submodule, separate repository/release
  cogit-agent-sdk/
  cogit-runtime/
  cogit-agent-template/
  cogit-saas-migrate/
```

Proposed AgentDb repository:

```text
agent-db/
  compose.yaml
  migrations/
    core/
    compatibility/
  src/
    api/
    coordinator/
    migrator/
    modules/
    db/
    queue/
  contracts/
    openapi/
    json-schema/
  clients/
    python/
    typescript/
  docker/
    postgres/
    service/
  tests/
    contract/
    integration/
    security/
    recovery/
    migration/
```

AgentDb versioning is independent of Cogit SaaS deployment. `cogit-core` pins a
known compatible submodule release for coordinated development.

---

## 13. Security baseline

Required database roles:

- owner;
- core migrator;
- API;
- coordinator;
- pg-boss owner/migrator;
- pg-boss API/coordinator;
- tenant-module migrator;
- backup/restore;
- health/readiness.

Required controls:

- forced RLS on every tenant-scoped core table;
- transaction-local tenant/principal/agent/attempt context set by AgentDb;
- no broad core table DML grants to agents or modules;
- separate core and pg-boss connection pools and credentials;
- module migration SQL validation and object-prefix enforcement;
- append-only evidence and audit backstops;
- attempt-token fencing for all worker-originated writes;
- idempotency keys on commands and external actions;
- secret references rather than plaintext credentials;
- cross-tenant, stale-token, migration-escape, and module-collision tests.

---

## 14. Delivery slices

### Slice A: repository and executable contract

- create the `agent-db` repository/submodule;
- publish initial OpenAPI and schema contract;
- provide PostgreSQL, migrator, API, and coordinator Compose services;
- create core migration/version infrastructure and roles.

### Slice B: identity and durable asynchronous query

- tenants, principals, agent definitions/versions/installations/deployments;
- runs, executions, events, artifacts;
- `POST /v1/queries` and run status/result/event endpoints;
- one local agent registers and completes a durable query.

### Slice C: work coordination

- tasks, work items, queue dispatches, fenced attempts;
- pg-boss outbox dispatch;
- heartbeat, park, settle, retry, dead-letter, startup reconciliation;
- runtime worker adapter using AgentDb exclusively.

### Slice D: long-running cases and governance

- cases, participants, state versions/events;
- waits, signals, attention, decisions, handoffs;
- actions and reconciliation;
- cancellation and explicit case completion.

### Slice E: tenant modules

- module catalog, signing, versioning, migration executor, and grants;
- collision-proof object naming;
- process-management module proof;
- Factory module proof.

### Slice F: migration and hosted publication

- migrate Cogit SaaS identities/executions into core;
- retire runtime SQL persistence and synchronous query;
- connect hosted Cogit to AgentDb;
- publish the BPMN process agent through the durable query and artifact APIs.

---

## 15. Acceptance criteria

The proposal is implemented only when:

1. A fresh local agent can start a complete AgentDb installation and obtain a
   local tenant/agent identity.
2. A second agent reuses the same installation without recreating core or
   pg-boss tables.
3. Local and hosted deployments pass the same API contract suite.
4. No production runtime creates `cogit_rt_*` or another private durable store.
5. Queries are durable and asynchronous; no synchronous model-generation route
   remains.
6. Two independently published modules may both define `process_models`
   without physical object collisions.
7. A module migration cannot create, alter, drop, or write a core object.
8. A stale work attempt cannot append accepted evidence or settle work.
9. Domain state and queue dispatch survive process/database restart without
   duplicate accepted outcomes.
10. Tenant RLS and module grants prevent cross-tenant and cross-module access.
11. Cogit SaaS uses canonical AgentDb identities and executions rather than a
    mirrored application schema.
12. Factory can use core coordination while retaining sprints/repositories in
    its tenant module.

---

## 16. Open decisions

The following require dedicated follow-up decisions:

1. Final distinction and naming of `run`, `execution`, and `agent_instance`
   across SDK and API.
2. Exact core table/column DDL and transition matrices.
3. Module package signing, publisher identity, and hosted approval workflow.
4. Safe SQL validation/execution strategy for tenant-module migrations.
5. Allowlisted cross-schema foreign keys versus API-validated references.
6. Artifact storage abstraction for local filesystem, a cloud blob store, and other
   S3-compatible providers.
7. Migration strategy for existing credentials and plaintext secret rows.
8. AgentDb service implementation language and generated-client ownership.
9. Hosted migration order for current Cogit authentication and product tables.
10. Retention, export, and erasure rules across core, tenant modules, and
    artifact storage.

These questions may refine the implementation. They do not reopen the locked
decisions in Sections 1–6.
