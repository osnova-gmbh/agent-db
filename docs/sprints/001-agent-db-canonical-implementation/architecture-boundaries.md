# AgentDb package architecture contract

**Status:** Mandatory for every Sprint 001 ticket  
**Authority:** Subordinate to the canonical AgentDb specification; mandatory where the specification permits implementation choice  
**Goal:** Keep AgentDb publishable as a coherent package with stable public contracts, one-way dependencies, and replaceable infrastructure adapters.

## 1. Architectural position

AgentDb is a durable coordination and evidence package. It owns canonical persistence, authenticated command/query access, background coordination, generated public contracts, and integration adapters. It does not own agent loops, prompt rendering, tool implementation, provider-specific business workflows, product login/billing, or raw binary storage.

The package architecture must preserve these distinctions:

- semantic specification versus executable wire contract;
- current projection versus immutable history;
- canonical domain state versus queue transport state;
- application orchestration versus deterministic database invariants;
- public SDK/API surface versus server internals;
- ports versus replaceable infrastructure adapters;
- core platform tables versus tenant-installed typed modules;
- production behavior versus test/deployment composition.

## 2. Logical package boundaries

The exact workspace/package names are established by `A-001`, but they must implement the following logical boundaries as separate workspace packages in Sprint 001. A later combination requires measured justification, machine-enforced intra-package zones, and an explicit architectural decision.

| Logical boundary   | Owns                                                                                                                                                                                                                                     | May expose                                                                                                                                       | Must not own or expose                                                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `contracts`        | Versioned request/response DTOs, error vocabulary, event envelopes, SDK JSON Schema, generated OpenAPI, compatibility fixtures, contract versions/checksums                                                                              | Generated schemas, stable wire types, additive compatibility helpers                                                                             | Database rows, SQL clients, queue/vendor types, process configuration, secrets, runtime implementations                                              |
| `application`      | Use-case orchestration and outbound port interfaces for core commands/queries, queue transport, artifacts, clock/IDs, and telemetry                                                                                                      | Port interfaces and use-case entry points                                                                                                        | HTTP framework types, PostgreSQL/`pg-boss` clients, provider SDKs, duplicate lifecycle/state-transition rules                                        |
| `database`         | Forward migrations, roles/grants, RLS, canonical SQL command/query functions, request-scoped transaction handling, immutable evidence, projections, inbox/outbox/timers, process-capability-specific database adapters                   | API request-unit-of-work/command/query adapters, coordinator maintenance adapter, migration/verification factories                               | HTTP routing, authentication parsing, queue supervision, model/tool execution, vendor queue tables as contracts                                      |
| `api`              | HTTP authentication, principal resolution, request validation, trusted request-context derivation, effective authorization, command/query invocation, normalized errors, idempotency headers, queue brokering, bounded artifact transfer | Reusable `/v1` server/router factory and health/readiness handlers                                                                               | Executable process wiring, agent loops, hidden workflows, direct protected-table DML, migration DDL, retry scheduler, hidden writes after a response |
| `coordinator`      | Outbox publication, due timers/continuations, queue supervision, retries/dead letters/redrive, stale-attempt detection, reconciliation, retention, rebuilds, bounded maintenance                                                         | Reusable coordinator factory and health handlers                                                                                                 | Executable process wiring, user HTTP API, agent execution, prompt/tool logic, unfenced canonical mutations                                           |
| `queue-pgboss`     | The pinned `pg-boss` public-API adapter, queue-only credentials, transport normalization                                                                                                                                                 | API and coordinator queue-port implementations plus version-specific conformance fixtures                                                        | Canonical work/attempt truth, business authorization, direct exports of vendor table shapes                                                          |
| `artifact-store`   | Object-store adapter, envelope metadata integration, streaming limits                                                                                                                                                                    | Separate API transfer and coordinator retention/deletion port implementations using opaque handles and hashes, plus adapter conformance fixtures | Canonical artifact/evidence records, shared fakes, raw credentials in contracts, business authorization decisions                                    |
| `sdk`              | Generated public clients, camelCase aliases, stable errors, pagination/idempotency helpers                                                                                                                                               | Supported language-facing AgentDb API                                                                                                            | Server internals, SQL, queue clients, privileged credentials, local shared coordination state                                                        |
| `runtime-adapters` | Worker-side claim/heartbeat/record/park/settle adapters and private local recovery integration                                                                                                                                           | SDK-compatible runtime interfaces                                                                                                                | Canonical shared state, server retries, direct protected-table writes, public contract redefinition                                                  |
| `module-kit`       | Signed module manifest format, module authoring contracts, catalog descriptors, migration bundle validation                                                                                                                              | Module authoring APIs and validators                                                                                                             | Runtime DDL authority, direct installation, a second generic core, agent-specific canonical schemas                                                  |
| `observability`    | Redacted metrics/tracing adapters and correlation propagation                                                                                                                                                                            | Telemetry port implementation                                                                                                                    | Canonical truth, authorization decisions, raw prompts/secrets/artifact bodies                                                                        |
| `deployment`       | Composition roots, configuration, process entry points, credentials wiring, images, Compose/production examples                                                                                                                          | `api`, `coordinator`, `migrate`, `verify`, optional judge/executor commands                                                                      | Domain semantics or reusable business logic                                                                                                          |
| `test-support`     | Deterministic fakes, builders, contract fixtures, fault injection, architecture assertions                                                                                                                                               | Test-only utilities                                                                                                                              | Production runtime dependencies or alternate implementations of canonical rules                                                                      |

## 3. Allowed dependency direction

```mermaid
flowchart LR
    Runtime[runtime-adapters] --> SDK[sdk]
    SDK --> Contracts[contracts]
    API[api] --> Application[application]
    API --> Contracts
    Coordinator[coordinator] --> Application
    Application --> Contracts
    Database[database] --> Application
    Queue[queue-pgboss] --> Application
    Artifacts[artifact-store] --> Application
    Telemetry[observability] --> Application
    Modules[module-kit] --> Contracts
    Database --> Modules
    Deployment[deployment] --> API
    Deployment --> Coordinator
    Deployment --> Database
    Deployment --> Queue
    Deployment --> Artifacts
    Deployment --> Telemetry
    Deployment --> Modules
    Tests[test-support] --> Contracts
    Tests --> Application
```

Rules:

1. `contracts` imports no server, persistence, queue, provider, or deployment package.
2. `application` depends only on `contracts` and its own port definitions. It never imports a concrete adapter.
3. Infrastructure adapters depend inward on application ports; the application never depends outward on adapters.
4. `api` may import `contracts` directly for executable HTTP validation and generated OpenAPI types; `contracts` never imports `api`.
5. `api` and `coordinator` are sibling inbound adapters. They never import each other's internals.
6. API/coordinator packages export reusable factories only. `deployment` alone owns executable process entry points, concrete adapter wiring, and credentials.
7. `sdk` depends on generated contracts only. Server packages never import SDK implementation code to obtain canonical behavior.
8. `runtime-adapters` use the SDK/public API and never import server packages.
9. `module-kit` defines and validates installable bundles. The deployment-only migrator applies signed platform/module migrations; the restricted migration executor applies exactly one approved immutable governed-schema revision. The authorities and credentials are never interchangeable.
10. Production packages never depend on `test-support`.
11. Cross-package imports use declared public exports. Deep imports into another package's `internal` files are prohibited.
12. The package graph must remain acyclic and be enforced by an automated architecture test.

## 4. Contract ownership

### 4.1 Semantic and wire contracts

- The canonical specification owns identities, invariants, lifecycle semantics, and responsibility boundaries.
- `contracts` owns executable payload shapes, methods, headers, stable errors, event envelopes, compatibility fixtures, and checksums.
- Generated SDK JSON Schema and OpenAPI must agree. A consumer must not hand-author a second representation.
- Database/Python `snake_case` names do not leak into camelCase HTTP contracts.
- Database row types are private persistence details and are never exported as public DTOs.

### 4.2 Application ports

The application boundary may define only capability-oriented, process-specific ports:

- `ApiRequestUnitOfWorkPort` to bind trusted request context, API command/query capabilities, and one database connection/transaction;
- `ApiCoreCommandPort` for tenant/public-administration canonical mutations allowed to the API role;
- `ApiCoreQueryPort` for authorized bounded reads allowed to the API role;
- `CoordinatorCommandPort` for the distinct fenced maintenance/reconciliation functions allowed to the coordinator role;
- `ApiQueuePort` for only the fetch/touch/complete/fail broker operations allowed to API queue credentials;
- `CoordinatorQueuePort` for startup, schedule, retry, dead-letter, redrive, and reconciliation operations allowed to coordinator queue credentials;
- `ApiArtifactTransferPort` for authorized, bounded body put/get operations only;
- `CoordinatorArtifactRetentionPort` for separately authorized, claimed, audited retention deletion and object-store reconciliation;
- `TelemetryPort` for redacted non-authoritative telemetry;
- deterministic clock/ID ports where tests require control.

Ports use AgentDb contract/application types, not PostgreSQL, `pg-boss`, cloud-provider, or HTTP-framework types.

The request unit of work accepts already authenticated/resolved identity and guarantees this sequence on one database connection: begin transaction, call `begin_request(...)`, perform in-transaction authorization/policy checks, invoke the command/query, then commit on success or roll back on any failure. Bound command/query capabilities cannot escape the callback/request scope or be reused from another connection.

No command port is a generic repository. Canonical state transitions, expected-version checks, idempotency, fencing, immutable evidence, events, and outbox/timer writes remain enforced atomically by database commands. Application code must not reconstruct those rules in memory. API and coordinator adapters receive non-overlapping role grants and cannot obtain each other's port capabilities through casts or configuration.

### 4.3 Queue contract

Queue payloads contain transport identity and bounded routing metadata, not canonical business state. `work_items`, `work_attempts`, and `queue_dispatches` remain canonical database records. Vendor job IDs and payloads remain private to the queue adapter.

### 4.4 Artifact contract

Public/application contracts exchange opaque artifact handles, hashes, sizes, media types, classifications, and provenance. Raw bodies stream through the artifact adapter and never become ordinary database strings, queue payloads, errors, logs, or traces.

### 4.5 Module contract

Tenant modules are signed/versioned bundles containing migrations, checksums, typed object/catalog definitions, command/query contracts, seeds, and tests. A module may depend on the module-kit/contracts surface; it may not import API/coordinator/database internals or create another generic core.

Public `install_module`/upgrade/disable commands own request validation, policy/approval state, immutable revision/status records, and scheduling of approved work. They never apply DDL. Signed platform/module migrations run only through the deployment-only `agentdb_migrator`. Agent-proposed governed-schema revisions run only through `agentdb_migration_executor`, which revalidates one exact approved immutable revision and its base versions. Each path refreshes the catalog and records evidence before activation; failed or partially applied DDL cannot report an installed/active module or schema revision.

## 5. Process and transaction responsibilities

- The API authenticates and resolves identity, then uses the request unit of work so `begin_request(...)`, authorization, and command/query execution share one transaction and connection. It performs no protected-table DML.
- A canonical mutation commits projection changes, immutable evidence/events, idempotency, and required outbox/timer rows in one PostgreSQL transaction.
- Queue/provider calls are not included in a false distributed transaction. Semantic intent commits first; transport/provider completion follows through explicit outbox and reconciliation behavior.
- The coordinator mutates canonical state only through fenced maintenance/command interfaces.
- The deployment-only migrator owns signed platform/module DDL. The judge is read-only. The restricted executor applies only one exact approved immutable governed-schema revision. Both record results before activation; runtime processes perform no DDL.
- The SDK/runtime own agent execution and model/tool work; API/coordinator processes never execute the agent loop.

## 6. Public versus internal surfaces

Public compatibility surfaces are limited to:

- generated `/v1` HTTP/OpenAPI contracts;
- supported SDK clients and exported types;
- stable error/event envelopes;
- signed module authoring contracts;
- documented deployment commands and health/readiness behavior.

Everything else is internal unless explicitly promoted through a versioned contract. In particular, SQL table layouts, `pgboss` rows, adapter configuration, provider responses, internal orchestration types, and migration helper functions are not compatibility promises.

Each publishable package must:

- declare an explicit export map;
- keep internal modules unreachable through public exports;
- document its supported entry points;
- build and test independently;
- expose no credential-bearing configuration object through contracts;
- map adapter-specific failures to stable application/contract errors at the boundary.

## 7. Change rules for tickets

Before editing, every task agent must identify:

1. the owning boundary;
2. the public contract, port, or internal interface being changed;
3. downstream consumers;
4. generated artifacts affected;
5. whether the change is additive or breaking.

Then apply these rules:

- Make the change in one owning boundary whenever possible.
- If work spans boundaries, keep leaf implementation tickets boundary-local and use an integration ticket only for composition/contract verification.
- Do not move a responsibility merely to avoid adding a proper port.
- Do not add a shared `utils`, generic repository, service locator, global mutable singleton, or catch-all client package.
- Do not import another package's internal files.
- Do not place provider/vendor types in application or public contracts.
- Do not duplicate a lifecycle rule in API/coordinator code when the database command owns it.
- Do not modify generated artifacts by hand.
- A required boundary change updates this document and the canonical change log before implementation.

## 8. Required architecture verification

The foundation and CI tasks must enforce:

- package dependency graph is acyclic;
- every import follows the allowed direction;
- every package export resolves only to declared public files;
- `contracts` has no infrastructure/runtime dependencies;
- `application` imports no concrete adapters;
- `api` may import `contracts`, while the reverse edge fails;
- `api` and `coordinator` do not import each other's internals;
- SDK/runtime packages import no server internals;
- production packages import no `test-support`;
- generated contract drift fails CI;
- database roles/credentials match process boundaries;
- direct protected-table DML outside database migrations/commands fails review/tests;
- vendor queue table/types do not appear in public contracts;
- API and coordinator port/credential capabilities remain non-overlapping;
- API artifact transfer and coordinator retention/deletion capabilities remain non-overlapping, and deletion requires a claimed, audited retention path;
- request context and command/query execution use one connection and transaction;

Any exception requires an explicit architectural decision and a dedicated follow-up task. Convenience is not an exception.

## 9. Canonical stage, profile, and gate authority

Canonical delivery assignment is governed by immutable policy
`agentdb-stage-policy/1.0.0`, SHA-256
`f92b90f45c3e58f51ddd8abf7f71d3c22354b25e3fefaa660c13f06387df1e7e`, in
`tasks/phase-0/evidence/001t-stage-policy-seed.json`. The Phase A–G directory
letter is a storage location only. Package ownership and dependency direction
remain architectural constraints, while the policy's Stage 0–7, profile,
optionality, and gate assignment controls dispatch and release ordering.

Every executable ticket has one stage, one named profile/track, one
mandatory/optional state, and one owning Stage gate. Gate dependencies are
monotonic: a Stage gate may consume only work assigned to its own stage and
completed earlier-stage evidence. A ticket that spans stages or mixes baseline
and optional physical behavior must be split by its semantic owner; it must
never acquire two stages or use a directory move as an assignment override.

The baseline profile owns the mandatory semantic catalog, signed checksummed
manifest, and negative proof that unaccepted optional physical contracts are
absent and return `capability_not_installed`. Optional ingestion/analytics,
learning, reference/domain modules, advanced capabilities, and governed
evolution enter the Stage 6 positive path only after their exact signed profile
is accepted. Runtime DDL and undeclared profile activation remain prohibited.

Every downstream ticket operation produced by `001U`, `001V-A`–`001V-G`,
`001W`, `001C`, or `001D` carries the policy version, stage, profile, gate ID,
and rationale. Deletes also preserve the removed assignment and identify a
replacement or an explicit no-replacement reason. `001A` may normalize the
protected-schema spelling after `001W`, but it preserves every assignment and
records a separate checksummed ledger.

The seed file and directory layout are not final membership authority. `001D`
alone materializes final `gateMemberships` and `requiredLeaves` from the
post-`001C` tree and ordered operation ledgers. `001X` subsequently replays and
validates that result, emits the final stage map, and rebuilds all derived
READMEs, registries, counts, and gate lists.
