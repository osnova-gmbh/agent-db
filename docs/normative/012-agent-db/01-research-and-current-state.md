# AgentDb Research and Current State

> [!IMPORTANT]
> **Historical implementation/provenance input — superseded.**
> The [AgentDb Canonical Specification](../agent.db%20--%20full%20spec.md) is
> the sole normative semantic authority.

**Status:** Historical research input

**Date:** 2026-08-20  
**Evidence cutoff:** Repository state inspected on 2026-08-20

---

## 1. Executive finding

AgentDb is not a greenfield database design. It consolidates requirements that
already exist across four systems:

1. Cogit SaaS PostgreSQL;
2. `cogit-agent-sdk` and its kernel client contracts;
3. `cogit-runtime` and its private SQL store/queue;
4. OSNOVA Attractor's Foundation, Factory DB, and Factory v2 specifications.

Each system discovered part of the required model. None is an acceptable
canonical platform by itself:

- Cogit SaaS contains product identity and partial case/execution state but no
  general fenced work protocol or long-running case model.
- The SDK contains useful wire types but lacks attempt fencing, task/work
  identities, and several durable-case resources.
- The runtime contains an overlapping database and SQL queue whose semantics
  are not safe as shared platform coordination.
- Factory DB contains valuable execution and recovery ideas, but its implemented
  schema is software-factory-specific and shaped by SQLite migration.

The correct direction is to preserve compatible SDK vocabulary, adopt the
strongest invariants from Factory v2 and the Interview Analyzer research, and
make AgentDb the single durable authority.

---

## 2. Sources reviewed

### Cogit repositories

- `cogit-saas-migrate/apps/backend/prisma/schema.prisma`
- `cogit-saas-migrate/apps/backend/prisma/migrations/`
- `cogit-saas-migrate/apps/backend/src/infrastructure/database/`
- `cogit-agent-sdk/src/cogit_agent_sdk/types/`
- `cogit-agent-sdk/src/cogit_agent_sdk/client/`
- `cogit-runtime/src/cogit_runtime/`
- `cogit-agent-template/`
- Proposals 006–010 and business-agent persistence brainstorms

### External research repositories

- `C:\AI\_experiments\interview-analyzer\docs\proposals\001-agent-db`
- `C:\AI\_experiments\osnova-attractor\foundation`
- `C:\AI\_experiments\osnova-attractor\factory`
- `C:\AI\_experiments\osnova-attractor\docs\factory-v2`

The external sources remain historical evidence. This specification set is the
canonical Cogit proposal after the decisions in Proposal 012.

---

## 3. Long-running work requirements

The long-running case requirements establish the following non-negotiable
properties:

- a case may live for months or years;
- the process alternates between short executions and durable waits;
- the database, not an in-memory agent process, owns lifecycle continuity;
- case truth is not equivalent to prompt context or a folder of files;
- agents may be upgraded, replaced, or delegated without losing the case;
- every accepted fact, decision, action, and artifact remains attributable;
- terminal execution does not imply terminal case;
- completion is an explicit deterministic policy decision;
- reopening records who reopened the case, why, and what prior outcome is
  superseded;
- cancellation prevents new dispatch but preserves evidence.

This requires distinct identities for:

```text
Case
  └─ Task
      └─ Work item
          ├─ Queue dispatch
          └─ Work attempt
              └─ Run / execution
```

Collapsing these identities produces incorrect retry, completion, and audit
semantics.

---

## 4. Cogit SaaS database today

### 4.1 Physical layout

The checked-in Prisma schema contains 25 models and 14 enums in PostgreSQL's
default `public` schema. It has no Prisma multi-schema declaration.

Current functional groups include:

- tenants and users;
- mutable agents and configuration;
- schedules;
- tools, per-agent configuration, and plaintext secret rows;
- mail connections and plaintext secret rows;
- data sources and files;
- interactions;
- deployments and widget branding;
- email processing;
- cases;
- agent executions and execution steps;
- activity logs and cron configuration;
- parent/sub-agent relationships.

There is no separate billing model in the current Prisma schema.

### 4.2 Tenant isolation

Current isolation uses:

- direct `tenantId`/`tenant_id` columns on parent tables;
- indirect join policies on child tables;
- transaction-local `app.current_tenant_id`;
- application calls wrapped in a Prisma transaction;
- `ENABLE ROW LEVEL SECURITY`, with `FORCE ROW LEVEL SECURITY` on many but not
  all tenant tables;
- security-definer lookup functions for selected pre-authentication and
  cross-tenant operations.

Strengths worth preserving:

- request-scoped tenant context;
- forced RLS as defense in depth;
- direct tenant keys on operational rows;
- negative isolation tests.

Weaknesses to correct:

- broad `app_user` table CRUD;
- several operational tables use RLS without `FORCE`;
- system jobs require exceptional bypass paths;
- join-derived tenant policies increase complexity;
- an internal all-tenant credential remains high impact;
- current secret values are stored directly as strings;
- application checks, not fenced database commands, own several transitions.

AgentDb retains transaction-local context and forced RLS but introduces narrower
roles, command functions, case/capability authorization, and worker fencing.

### 4.3 Current cases

The current `cases` table is a source-processing record:

- natural key `(tenant_id, source_type, source_id)`;
- one `processed_by_agent_id`;
- retry count and retry timestamps;
- statuses `PENDING`, `PROCESSING`, `SUCCEEDED`, `RETRYING`, `FAILED`;
- no normalized participants;
- no tasks or task dependencies;
- no waits, signals, decisions, action ledger, or immutable state versions.

This is useful migration data, but it is not the target long-running case.

### 4.4 Current execution and scheduling

`agent_executions` and `agent_execution_steps` provide a useful compatibility
surface for:

- agent, tenant, session, trigger, and status;
- input/output summaries;
- usage and outcome;
- fan-out parent/child execution relationships;
- typed execution steps.

The scheduling model includes:

- one schedule per agent;
- interval and next-run timestamps;
- fan-out cursor state;
- `active_execution_id` and lease expiry.

The current fan-out and retry mechanisms do not carry semantic attempt tokens.
A stale worker can therefore race with a newer worker unless application code
happens to prevent it.

### 4.5 Current inbound and presentation product paths

The SaaS schema also contains migration-relevant product behavior that is not
just generic case/execution state:

- `EmailProcessing` stores inbound body, attachments, mutable processing/retry
  state, mail connection, and case link;
- `EmailProcessingExecutionLog` stores processing history;
- case sources include `EMAIL`, `NFON`, and `TELEGRAM`;
- `Tenant.configuration` contains feature/integration configuration, including
  infrastructure-facing values;
- `Tenant.emailProcessingEnabled` gates the email path;
- `AgentEmailTemplate` and `AgentScreenTemplate` hold presentation templates and
  screen action definitions;
- `AgentDataSource` links agents to data sources;
- `Agent.token` is a long-lived credential in addition to tool/mail secrets.

These require explicit migration. Raw inbound material becomes immutable
artifact/intake evidence; routing becomes a case-resolution decision; connector
and data-source state becomes governed tenant-module data; presentation
templates become bounded deployment/module artifacts; credentials move to
scoped hashes or secret references.

### 4.6 Migration quality observations

The Prisma migration history contains:

- useful RLS and partial-index migrations;
- data-only agent/tool migrations;
- duplicate or restored stub migrations;
- table-policy drift such as nullable clauses remaining after columns became
  non-null;
- partial indexes that Prisma cannot represent in the schema file.

AgentDb migrations therefore cannot be generated by simply translating the
current Prisma model. The migration source is the union of actual DDL,
constraints, data semantics, and target invariants.

---

## 5. Cogit Agent SDK today

The SDK already provides compatible building blocks:

- immutable request `Context`;
- `Case`;
- `QueueItem`;
- `RunRequest`, `RunResult`, and `RunEvent`;
- execution and step records;
- artifacts, evaluations, actions, attention, decisions, and handoffs;
- `CogitClient` namespaces and a kernel endpoint map;
- camelCase JSON aliases over snake_case Python fields.

Important gaps:

- queue claims return no opaque attempt/fencing token;
- worker-originated commands cannot prove they belong to the current attempt;
- task and semantic work identities are incomplete;
- case version and participant resources are incomplete;
- waits/signals and reconciliation states are incomplete;
- platform `park` behavior is not consistently implemented;
- `QueryRequest` is tied to a synchronous `POST /query` route.

Required direction:

- preserve request/result shapes where useful;
- add attempt token, task/work, case version, participant, wait/signal, and
  reconciliation contracts;
- make HTTP behavior authoritative through generated OpenAPI;
- make query submission durable and asynchronous;
- retain camelCase wire compatibility.

---

## 6. Cogit Runtime today

### 6.1 Useful runtime capabilities

`cogit-runtime` already implements:

- FastAPI hosting around one agent;
- the shared SDK model/tool loop;
- server and worker CLI roles;
- action exposure and approval parking;
- queue-to-run translation;
- pipeline checkpoints;
- cancellation and event reporting;
- SQL migrations and startup recovery;
- black-box evaluation scaffolding.

These remain useful as the AgentDb worker adapter.

### 6.2 Overlapping persistence

The runtime currently creates `cogit_rt_*` tables for:

- runs and events;
- sessions;
- attention and decisions;
- outbox;
- cases;
- queue items;
- execution steps;
- artifacts and feedback;
- evaluations, learnings, and experiments.

This duplicates AgentDb responsibilities. Proposal 012 removes this database
instead of preserving it as a local mirror.

### 6.3 Local SQL queue findings

The current SQL queue is not suitable for shared platform coordination:

- claim selects a pending row and then updates it without
  `FOR UPDATE SKIP LOCKED`;
- no current-attempt pointer or fencing token exists;
- completion does not prove claimant identity;
- deduplication keys are not consistently database-enforced;
- delayed availability is not consistently persisted/claimed;
- queue completion discards semantic outcome;
- HTTP asynchronous runs bypass this queue and use process-local tasks;
- the production worker selects local SQL coordination when a SQL runtime store
  exists.

The queue is therefore an implementation scaffold, not a reusable AgentDb
transport.

### 6.4 Case semantic conflict

The runtime `CaseService` currently marks a case succeeded or failed when one
execution completes. That conflicts with cases containing multiple tasks,
agents, waits, decisions, and actions.

AgentDb owns case completion. Runtime reports execution outcomes only.

---

## 7. OSNOVA Attractor and Factory DB

### 7.1 Implemented layers

Attractor currently has:

1. Foundation PostgreSQL `public.*` tables managed by Prisma;
2. Factory PostgreSQL `factory.*` tables managed by raw SQL;
3. `pgboss.*` managed by pg-boss;
4. legacy/default per-repository Factory SQLite.

Foundation includes 12 models:

- bases;
- sessions;
- run projections;
- pipelines and pipeline runs;
- pipeline checkpoints;
- queue audit;
- sandbox snapshots;
- global learnings and prompt overrides;
- configuration;
- operator events.

The Factory migration contains 35 `factory.*` tables despite one proposal
stating 34. They include:

- sprints, groups, tasks, results, evaluations;
- events and conversations;
- orchestrators and user questions;
- planned work and a Factory queue;
- learnings, summaries, proposals, and self-sprints;
- runtime profiles, merge records, specification requirements, and run plans;
- product builds, cycles, code snapshots, and reference repositories;
- import provenance for historical SQLite databases.

### 7.2 Why the implemented schema is not AgentDb core

The PostgreSQL Factory schema intentionally mirrors SQLite:

- `base_id` participates in composite primary keys;
- legacy local IDs are preserved;
- Factory and Foundation duplicate runs, events, queues, and learnings;
- tenant isolation is application-level `base_id`, not forced RLS;
- there are no PostgreSQL enum, view, trigger, or append-only backstops;
- large transcripts/stdout/prompts are stored inline;
- several uniqueness/idempotency constraints are incomplete;
- Factory remains SQLite by default unless PostgreSQL is selected explicitly.

These shapes are migration evidence and a tenant-module source, not core DDL.

### 7.3 Reusable implemented behavior

Strong implementation patterns include:

- pg-boss worker pools and delayed scheduling;
- one pipeline node per queue job;
- compare-and-swap checkpoint versions;
- startup reconciliation before worker registration;
- orphan watchdog sweeps;
- delayed redispatch;
- idempotent pipeline finalization;
- explicit delivery/evaluation gates.

Known gaps include:

- queue audit is not transactionally wired to pg-boss;
- no complete transactional outbox;
- some singleton/idempotency options are not used;
- job expiration can overlap a still-running subprocess;
- some recovery behavior remains SQLite-only;
- PostgreSQL tests rely heavily on mocked clients.

### 7.4 Factory v2 conceptual contribution

Factory v2 makes distinctions AgentDb should retain:

- top-level run;
- optional sprint;
- task;
- graph activation;
- semantic work item;
- queue dispatch;
- work attempt;
- agent definition/configuration;
- agent instance;
- bounded execution;
- tool call;
- action/action attempt;
- immutable event;
- signal and decision;
- checkpoint;
- context manifest and compiled snapshot.

Factory v2 also establishes:

- intent before effect;
- `unknown` external-action outcomes and reconciliation;
- semantic work independent of queue backend;
- protected platform objects separate from governed business workspace;
- no runtime-agent DDL in protected schemas.

Its proposed many-schema layout is not adopted physically. The conceptual
planes become table families inside `core`; Factory business objects become a
tenant module.

---

## 8. Queue technology research

pg-boss is selected as transport because it already supplies:

- atomic fetch/locking;
- delayed availability;
- priority;
- retry/backoff;
- expiration;
- dead-letter routing;
- singleton/deduplication options;
- schedules;
- retention.

pg-boss does not supply:

- case/task/work semantics;
- authenticated attempt identity;
- domain-level fencing;
- exactly-once external effects;
- remote termination of arbitrary worker subprocesses;
- evidence, action, or completion policy.

The Attractor 10.3.x pin is not adopted automatically:

- 10.3.x lacks suitable public manual-job touch behavior;
- later versions fix singleton/stately activation issues;
- AgentDb must spike the current 12.x API, grants, caller-supplied job IDs,
  heartbeat, dead-letter, and migration behavior before pinning.

---

## 9. Research conclusions

1. AgentDb must be a standalone product/repository and a pinned `cogit-core`
   submodule.
2. One AgentDb installation is the canonical durable authority locally and
   when hosted.
3. `core` contains shared platform truth; tenant schemas contain governed
   module/business data; `pgboss` is vendor transport.
4. Agents and runtimes receive no direct database credentials.
5. Core and tenant-module writes occur through authenticated API contracts.
6. A case, task, work item, queue dispatch, attempt, run, execution, session,
   and action are not interchangeable.
7. pg-boss should be reused rather than reimplementing a polling SQL queue.
8. Attempt fencing must protect every worker-originated state change.
9. External effects require action intent, attempt identity, and reconciliation.
10. Runtime SQL and synchronous model-query execution are retired.
11. Current Cogit SaaS tables are migration sources, not a permanent parallel
    schema.
12. Factory generic coordination ideas belong in core; software-factory
    vocabulary belongs in a collision-proof tenant module.
13. Local and hosted deployments must pass the same API, migration, security,
    and recovery contract suites.

---

## 10. Superseded assumptions

This specification supersedes the following earlier assumptions:

- runtime-local SQL remains a private durable mirror;
- platform failure should be buffered in a runtime-owned outbox;
- a local agent has a private coordination database;
- current Cogit SaaS remains the permanent identity/execution authority and
  merely mirrors AgentDb;
- tenant modules may create unprefixed objects;
- synchronous `POST /query` is an acceptable default interaction;
- Factory's `base_id` is a reusable tenant boundary;
- the existing runtime SQL queue can become the platform queue by wiring it
  into HTTP asynchronous runs.
