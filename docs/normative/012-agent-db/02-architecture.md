# AgentDb Architecture

> [!IMPORTANT]
> **Historical implementation/provenance input — superseded.**
> The [AgentDb Canonical Specification](../agent.db%20--%20full%20spec.md) is
> the sole normative semantic authority.

**Status:** Historical architecture input

---

## 1. Architectural position

AgentDb is the durable coordination, evidence, and product-data platform for
Cogit agents.

It is not:

- an LLM execution loop;
- a prompt framework;
- a workflow DSL;
- a second Cogit SaaS schema;
- a per-agent database;
- an ORM shared with every consumer;
- a public abstraction over pg-boss tables.

The AgentDb API and SDK contracts are public. Database tables and pg-boss
internals are not.

---

## 2. Governing principles

1. **One durable authority.** Platform identity, cases, tasks, work, runs,
   executions, actions, evidence, and product state have one canonical record.
2. **Core is protected.** Only AgentDb migrations alter `core`.
3. **Tenant modules are governed.** Module objects live in one opaque tenant
   schema and use a globally unique physical prefix.
4. **Agents are API clients.** Agent containers receive scoped HTTP credentials,
   not PostgreSQL credentials.
5. **Transport is not semantics.** pg-boss transports references; `core` owns
   semantic state.
6. **Facts precede projections.** Events record what occurred; projections
   record what AgentDb currently believes.
7. **Attempt identity fences writes.** A lease timeout alone is insufficient.
8. **Intent precedes effect.** External side effects have durable intent and
   reconciliation state before provider invocation.
9. **Cases outlive executions.** Completion is explicit and policy-driven.
10. **Local and hosted are deployment profiles.** They run the same migrations,
    API contract, and recovery rules.
11. **Database integrity plus API authorization.** PostgreSQL enforces
    structural and tenant invariants; the API establishes authenticated
    principal, capability, case-role, artifact, and attempt context.

---

## 3. Layer model

```mermaid
flowchart TB
    User[UsersAndExternalSystems]
    SaaS[HostedCogitFacade]
    Runtime[CogitRuntime]
    SDK[CogitAgentSDK]
    API[AgentDbAPI]
    Coordinator[AgentDbCoordinator]
    Core[(core)]
    Tenant[(tenant_t_opaque)]
    Queue[(pgboss)]
    Artifacts[(ObjectStorage)]
    Telemetry[OpenTelemetryAndPhoenix]

    User --> SaaS
    User --> API
    SaaS --> API
    Runtime --> SDK
    SDK --> API
    API --> Core
    API --> Tenant
    API --> Queue
    Coordinator --> Core
    Coordinator --> Queue
    API --> Artifacts
    Runtime --> Telemetry
    API --> Telemetry
    Coordinator --> Telemetry
```

### 3.1 PostgreSQL owns

- tenant, principal, agent, version, installation, deployment, and entitlement
  identity;
- case, task, participant, work, attempt, run, execution, wait, action, and
  artifact identity;
- optimistic versions and transition preconditions;
- event ordering and immutable evidence;
- direct tenant anchors and forced RLS;
- task dependency integrity and cycle checks;
- idempotency records;
- module installation and migration history;
- outbox/inbox and maintenance claims;
- current projections that can be rebuilt from facts where specified.

PostgreSQL does not own:

- model invocation;
- prompt construction;
- tool implementation;
- arbitrary workflow interpretation;
- remote process termination;
- HTTP authentication protocol;
- product UI.

### 3.2 AgentDb API owns

- authentication and credential validation;
- tenant/principal mapping;
- case-role, capability, grant, classification, and separation-of-duty
  authorization;
- request and attempt context;
- public `/v1` command/query routes;
- JSON Schema validation and generated OpenAPI;
- idempotency-key behavior;
- correlation and causation identifiers;
- queue-name authorization and transport brokering;
- artifact upload/download authorization;
- approved tenant-module invocation.

The API must not:

- execute the agent loop;
- contain tenant-specific business rules;
- run long-lived model calls in request handlers;
- duplicate database transition rules;
- hide post-success writes after reporting success.

### 3.3 AgentDb coordinator owns

- transactional outbox publication;
- pg-boss schedules and maintenance;
- queue dispatch reconciliation;
- timer and wait wakeups;
- inbox/signal reconciliation;
- stale semantic-attempt expiry;
- ambiguous action reconciliation dispatch;
- retention and erasure batches;
- projection rebuilds;
- operational metrics and alerts.

The coordinator uses token-fenced, bounded maintenance functions. It receives no
general direct-DML privilege over tenant data.

### 3.4 Cogit Runtime owns

- one agent definition's model/tool loop;
- in-process prompt and tool state;
- conversion from AgentDb work to `RunRequest`;
- checkpoint production;
- event/artifact reporting;
- heartbeats and settlement through the AgentDb client;
- process-level cancellation cooperation.

Runtime does not own durable SQL, platform migrations, semantic queue state, or
case completion.

### 3.5 Agent repositories own

- prompts and action implementations;
- agent configuration defaults;
- module declarations and signed migration bundles;
- module command/query implementations;
- domain-specific renderers and artifact producers;
- tests specific to the agent/module.

They do not own platform IDs, leases, tenant identity, or core DDL.

### 3.6 Hosted Cogit owns

- login and identity-provider integration;
- marketplace/discovery and installation UX;
- billing/subscription administration;
- deployment and demo UX;
- operator administration;
- facade/proxy routes where product URLs must remain stable.

These product concerns use canonical AgentDb `core` tables and contracts. They
do not justify a second platform schema.

---

## 4. Physical database topology

```text
core
  AgentDb-owned platform tables, functions, views, triggers, and catalogs

tenant_t_<opaque>
  tenant-owned business tables/functions installed by approved modules

pgboss
  pg-boss-owned transport tables

public
  no application ownership; CREATE revoked from PUBLIC
```

### 4.1 Why one core schema

Identity, product, case, runtime, context, evaluation, and integration are
logical planes. Making each a physical schema adds:

- grant and migration complexity;
- cross-schema dependency ordering;
- extra compatibility surfaces;
- pressure to assign one concern to multiple authorities.

For the first implementation, these planes are table families and catalogs
inside `core`. They may be split only through a later measured migration.

### 4.2 Opaque tenant schemas

Each `core.tenants` row contains an AgentDb-generated `schema_name` such as:

```text
tenant_t_4f7d9a0cc38b4d29a857d4fd65347d23
```

The name:

- is not derived from a display slug;
- is immutable after activation;
- is never accepted directly from an untrusted request;
- is resolved through the tenant row;
- is used only by the module executor and approved API functions.

### 4.3 Tenant module object names

Every object created by module `mod_7f3a2c` is named:

```text
tenant_t_... . mod_7f3a2c__<logical_name>
```

Tables, indexes, constraints, sequences, views, functions, triggers, and custom
types all follow this rule. The physical prefix—not a friendly package name—is
the collision boundary.

### 4.4 `public`

Fresh AgentDb installations:

- revoke `CREATE` on `public` from `PUBLIC`;
- contain no AgentDb application table in `public`;
- do not expose pg-boss through compatibility views.

During hosted migration, existing SaaS `public.*` tables may coexist
temporarily. They are migration sources and compatibility projections only.
They are not a permanent fourth namespace.

---

## 5. Standalone deployment

Minimum local bundle:

```mermaid
flowchart LR
    Agent[AgentRuntime] --> API[AgentDbAPI]
    API --> DB[(PostgreSQL17)]
    Coordinator[Coordinator] --> DB
    API --> Storage[LocalArtifactStore]
    Coordinator --> Queue[(pgbossInSameDB)]
```

Services:

- `agentdb-postgres`;
- one-shot `agentdb-migrate`;
- `agentdb api`;
- `agentdb coordinator`;
- local filesystem or S3-compatible artifact adapter.

Local single-tenant mode is configuration, not a different data model:

- the same tenant columns and RLS remain;
- a static local API key may authenticate the one tenant;
- events, attempts, action intent, and module governance remain mandatory;
- SQLite is not an AgentDb-compatible deployment.

---

## 6. Hosted deployment

Recommended hosted shape:

```mermaid
flowchart LR
    Browser[CogitWeb] --> Backend[CogitBackend]
    Backend --> AgentDb[AgentDbAPI]
    AgentWorker[AgentRuntime] --> AgentDb
    AgentDb --> DB[(AgentDbPostgreSQL)]
    AgentDb --> Blob[(ArtifactStorage)]
    Coordinator[AgentDbCoordinator] --> DB
```

Cogit Backend should proxy/facade AgentDb rather than mounting AgentDb code into
the NestJS process. This preserves:

- independent release cadence;
- one OpenAPI contract;
- language independence;
- local/hosted parity;
- separate least-privilege credentials;
- migration ordering independent of product deploys.

Hosted Cogit may use the same PostgreSQL cluster or a dedicated AgentDb cluster.
If separate, correctness must never rely on cross-database joins. Lifecycle
events and resource mappings are explicit.

---

## 7. Request trust boundary

Every mutating request follows this sequence:

1. Authenticate the presented credential.
2. Resolve the principal, tenant, agent installation, and capability grants.
3. Begin a database transaction.
4. Call `core.begin_request(...)` with server-derived identity and correlation.
5. If worker-originated, validate the current attempt and opaque token.
6. Authorize case role, requested operation, artifact classification, tool
   grant, and separation-of-duty policy.
7. Invoke one security-definer core command or approved module command.
8. Commit canonical state and outbox atomically.
9. Return the committed resource/version.

RLS protects against accidental cross-tenant SQL. It does not contain a leaked
all-tenant API credential. The API's database role must therefore have only
function execution privileges and no broad table DML.

### Optional direct SQL access

Optional read-only tenant SQL access:

- uses one tenant-bound role;
- resolves tenant from protected `session_user` mapping, not caller-set GUC;
- receives approved views/functions only;
- has no `core` or `pgboss` write capability;
- cannot install modules.

---

## 8. Canonical flows

### 8.1 Asynchronous query to work

```mermaid
sequenceDiagram
    participant Client
    participant API
    participant Core
    participant Coordinator
    participant Queue
    participant Runtime

    Client->>API: POST /v1/queries
    API->>Core: create run work dispatch outbox
    Core-->>API: committed run handle
    API-->>Client: 202 Accepted
    Coordinator->>Core: claim outbox
    Coordinator->>Queue: send preassigned job id
    Coordinator->>Core: mark published
    Runtime->>API: claim authorized queue
    API->>Queue: fetch
    API->>Core: begin fenced work attempt
    API-->>Runtime: work plus opaque token
    Runtime->>API: events artifacts heartbeat
    Runtime->>API: settle attempt
    API->>Core: settle semantic work
    Client->>API: GET run events result
```

### 8.2 External side effect

```mermaid
sequenceDiagram
    participant Runtime
    participant API
    participant Core
    participant Provider
    participant Coordinator

    Runtime->>API: prepare action
    API->>Core: persist intent and policy snapshot
    Runtime->>API: begin action attempt
    API->>Core: status dispatching plus deadline
    API-->>Runtime: token and provider idempotency key
    Runtime->>Provider: invoke
    Provider-->>Runtime: result or timeout
    Runtime->>API: settle action attempt
    API->>Core: succeeded failed or unknown
    Coordinator->>Core: claim ambiguous actions
    Coordinator->>API: dispatch reconciliation work
```

No provider call occurs before durable `dispatching` state exists.

---

## 9. Technology baseline

- PostgreSQL 17.
- pg-boss current 12.x release after a compatibility and least-privilege spike.
- Node.js 22 for the API/coordinator reference implementation because pg-boss
  is native to Node.
- Fastify or an equivalent schema-first server.
- Plain versioned SQL migrations with checksums and an advisory migration lock.
- OpenAPI generated from the public contract and used to generate Python and
  TypeScript clients.
- Object storage for large bodies; PostgreSQL stores metadata, hash, URI,
  policy, and provenance.
- OpenTelemetry for metrics/traces; Phoenix may inspect model traces but is not
  canonical evidence.

The implementation language remains a prototype decision. The protocol and
database contracts are normative.

---

## 10. Consequences

### Positive

- one canonical identity and lifecycle model;
- agent portability between local and hosted environments;
- reuse of SDK vocabulary;
- queue transport remains replaceable behind AgentDb;
- deterministic crash recovery;
- clearer security and audit boundary;
- domain modules do not pollute core.

### Costs

- a trusted API boundary must be engineered and operated;
- pg-boss/domain reconciliation is unavoidable;
- per-tenant schema provisioning requires tooling;
- SaaS and runtime migrations are substantial;
- action ambiguity must be modeled instead of hidden;
- compatibility projections require a controlled retirement period.

These costs are accepted because the alternative is multiple writers and
irreconcilable lifecycle semantics.
