# Sprint 014 — AgentDb Production Readiness

**Status:** Planned
**Created:** 2026-09-03
**Owner:** Unassigned
**Goal:** Turn the tested PostgreSQL coordination foundation into one
deployable, authenticated, observable, and restorable standalone AgentDb
release.

## 1. Authority and use

Read these sources in order:

1. `docs/agentdb-build-spec.md` controls release scope, locked product
   decisions, and the definition of done.
2. This document controls only the production-readiness remediation described
   below.
3. `docs/normative/agent.db -- full spec.md` adjudicates product meaning only
   when the active build specification is silent.
4. The accepted `docs/proposals/agentdb-cogit-integration-sprint.md` execution
   plan covers Cogit coordination integration scope admitted in build
   specification §1.2. It supplements this sprint; it does not replace Sprint
   014 deliverables or reopen Sprint 001.

This is the complete Sprint 014 project document. Do not expand it into a task
tree, issue factory, scheduler manifest, or duplicate roadmap. Implementation
may use small pull requests, but their scope and exit criteria come from the
vertical delivery slices in this document.

Sprint 014 does not reopen the archived Sprint 001 execution graph and does not
replace Sprint 013's historical records.

Admitted Cogit integration scope in build specification §1.2 is implemented
through the accepted proposal after Sprint 014 prerequisites pass. Sprint 014
owns production composition, authentication, object storage, coordinator
scheduling, observability, restore, and release reproducibility only.

## 2. Problem statement

AgentDb has a substantial database implementation but is not yet a usable
standalone service.

The current repository includes:

- a PostgreSQL 17 image and protected `core` schema;
- a migration head of `000068__scheduler_security_hardening`, with reserved
  sparse slots;
- tenant isolation, forced RLS, role separation, idempotency, immutable events,
  fenced attempts, outbox delivery, cases, waits, artifacts, context, actions,
  and recovery-freeze commands;
- HTTP route implementations, coordinator functions, pg-boss adapters,
  generated contract artifacts, and an SDK;
- passing product CI and live PostgreSQL integration coverage.

The assessed 2026-09-03 checkout passed 59 database-integration tests across 16
files. That result proves meaningful SQL and adapter behavior. It does not prove
that the repository ships a production service.

The release remains blocked because:

- `@agentdb/deployment` composition roots return `configured: false`;
- API and coordinator process entry points start pools and probes but do not
  start the product API or coordinator;
- the HTTP edge trusts identity headers instead of validating OIDC JWTs and
  service credentials;
- the artifact adapter defaults to a temporary local directory and the HTTP
  flow has no production object-store upload transport;
- the Compose profile contains PostgreSQL only;
- coordinator responsibilities are implemented as callable functions but are
  not all scheduled by a shipped process;
- generated OpenAPI schemas and SDK values are too permissive for a stable
  external contract;
- telemetry has names and an in-memory recorder but no production exporter;
- the backup test creates a dump but does not restore it into a separate empty
  installation and prove safe unfreeze;
- normal CI does not execute the complete clean-worktree release gate.

## 3. Sprint outcomes

Sprint 014 must deliver all of the following:

1. A single service image with working `agentdb api`, `agentdb coordinator`,
   `agentdb migrate`, and `agentdb verify` commands.
2. A standalone Compose topology that starts from an empty volume and reaches
   healthy API and coordinator processes after one-shot migration.
3. Trusted OIDC authentication for human and ordinary service callers, plus
   explicit service authentication for pool workers and provider callbacks.
4. A durable S3-compatible artifact implementation with a complete
   allocate/upload/finalize/read/verify/delete lifecycle.
5. A bounded coordinator scheduler that runs every required maintenance family
   with leases, fencing, backoff, and graceful shutdown.
6. Concrete OpenAPI request and response schemas and generated, typed SDK
   clients that match runtime behavior.
7. Exported metrics and structured, redacted logs suitable for local and
   production operation.
8. A real isolated backup/restore drill that starts frozen, verifies database
   and artifact integrity, reconciles uncertain work, and safely unfreezes.
9. A release gate that runs the actual packaged topology and satisfies the
   applicable acceptance scenarios in `docs/agentdb-build-spec.md`.

## 4. Locked decisions

### 4.1 Product and authority boundaries

- PostgreSQL 17 remains canonical state.
- The `core` schema remains protected.
- pg-boss remains transport only.
- Runtime processes perform no DDL and receive no direct protected-table DML.
- SQL commands, constraints, RLS, idempotency, and fencing remain authoritative
  for state transitions.
- Workers use the HTTP API and never receive protected PostgreSQL credentials.
- The six compatibility surfaces remain product, schema, API, queue, OpenAPI,
  and SDK.
- Deferred features in build specification §20 remain absent; admitted Cogit
  integration scope in §1.2 is implemented only through the accepted proposal
  and does not duplicate Sprint 014 ownership.

### 4.2 Operational naming

Names must distinguish the Docker resource from the PostgreSQL database:

- PostgreSQL database: `agentdb`.
- Stable local database container: `agentdb-db-1`.
- Stable local Compose project: `agentdb`.
- Disposable integration projects: `agentdb-test-<suite>-<unique-id>`.
- Disposable client generators: `agentdb-clientgen-ts` and
  `agentdb-clientgen-python`.

T2144 replaced these names with the naming module
(`packages/deployment/src/docker/naming.ts`, `docs/runbooks/install.md`): new installs use
database `db`, and every Docker name is derived from the stack name.

The stable developer profile may set `container_name: agentdb-db-1`. Test and
CI profiles must not hardcode a shared container name because isolated or
parallel runs would collide.

All managed containers and volumes must carry labels identifying:

- repository;
- purpose;
- owning test or command;
- creation timestamp;
- whether automated cleanup is permitted.

Client-generation commands must use disposable containers, remove them on
success or failure, and never leave containers in `Created` state. Existing
OpenAPI Generator containers are development artifacts, not runtime
dependencies.

### 4.3 Security

- Production identity never comes from an unsigned `x-agentdb-*` identity
  header.
- OIDC configuration uses explicit issuer, audience, algorithms, JWKS source,
  clock-skew bound, and refresh behavior.
- Tenant and principal are resolved server-side from authenticated identity and
  active membership.
- Worker and provider authentication use separate configured credentials and
  cannot impersonate tenant callers.
- Test-only identity adapters must be structurally unavailable in production
  composition.
- Secrets, tokens, credentials, artifact bodies, personal data, and hidden
  reasoning never enter logs, errors, ordinary events, or queue payloads.

### 4.4 Deployment and durability

- The first release supports only the standalone topology from build
  specification section 8.
- API, coordinator, migrator, and queue migration use distinct credentials.
- API and coordinator each retain separate `core` and `pgboss` pools.
- The object store is S3-compatible; PostgreSQL stores metadata, opaque handles,
  byte lengths, and SHA-256 commitments.
- A missing provider adapter, object store, authentication configuration, or
  required compatibility surface fails startup or readiness. It never silently
  succeeds.

## 5. Scope

### 5.1 Runtime composition and commands

Replace the unconfigured composition roots with explicit production
composition.

Deliver:

- one configuration loader with typed values, strict validation, and redacted
  diagnostics;
- `agentdb api` wiring for product HTTP, operational probes, database unit of
  work, authentication, artifact transfer, telemetry, and graceful shutdown;
- `agentdb coordinator` wiring for coordinator commands, queue adapter,
  artifact retention, providers, telemetry, scheduling, and graceful shutdown;
- `agentdb migrate` wiring for roles, approved extensions, core migrations,
  queue migrations, and compatibility publication under deployment-only
  authority;
- `agentdb verify` wiring for role grants, migration checksums, extensions,
  component versions, queue compatibility, object-store access, and recovery
  state;
- startup ordering that performs no runtime DDL;
- signal and Windows shutdown behavior covered through the same stop path.

Exit checks:

- each command runs from the packaged image;
- API and coordinator fail closed when required configuration is missing;
- API serves both probes and `/v1/*` routes;
- coordinator performs real work rather than exposing probes only;
- runtime credentials cannot run migration or protected DML.

### 5.2 Trusted authentication and authorization

Deliver:

- an OIDC JWT verifier using configured issuer and audience policy;
- bounded JWKS caching, refresh, key-rotation, and failure behavior;
- normalized `(issuer, subject)` principal lookup with revocation checks;
- server-side tenant membership resolution;
- explicit bootstrap platform-administrator binding;
- separate pool-worker service authentication;
- signed and replay-protected provider callback verification;
- removal of production trust in identity and tenant headers;
- OpenAPI security schemes and documented authorization requirements;
- replacement of the application-layer no-op authorization port with either a
  real policy check or a narrower interface that truthfully delegates named
  authorization to database commands.

Exit checks:

- forged identity or tenant headers have no authority;
- wrong issuer, audience, algorithm, key, service credential, callback
  signature, or revoked identity fails closed;
- authenticated Tenant B cannot observe, mutate, or infer Tenant A resources;
- workers claim without caller-supplied tenant identity.

### 5.3 Contracts and generated clients

Deliver:

- concrete request and response schemas for every shipped HTTP operation;
- bounded strings, collections, JSON bodies, cursors, and error details;
- generated OpenAPI security declarations;
- generated TypeScript and Python clients with typed inputs, outputs, and
  errors;
- non-2xx handling that preserves stable AgentDb error codes and correlation
  IDs;
- deterministic generation scripts that run in labeled disposable containers
  or a pinned local toolchain;
- drift checks across source contracts, server parsers, OpenAPI, both clients,
  and the release manifest.

Exit checks:

- generated schemas do not use unconstrained empty objects for known resources;
- generated clients pass contract tests against the running packaged API;
- client generation leaves no Docker container or dirty generated output;
- incompatible drift blocks release.

### 5.4 Durable artifact storage

Deliver:

- an S3-compatible adapter implementing put, get, verify, delete, and
  reconciliation;
- a local MinIO service for standalone Compose and tests;
- an authenticated upload path using bounded streaming or short-lived
  pre-signed operations;
- server-side hash and length verification during finalization;
- tenant, purpose, classification, media type, and lease enforcement;
- fenced orphan cleanup that cannot delete a live replacement;
- object-store startup and readiness checks;
- test adapters that use the public upload flow instead of direct
  `store.write()` calls.

Exit checks:

- artifact bytes survive API, coordinator, and object-store restart;
- wrong hash, size, tenant, classification, expired lease, or stale fence is
  rejected;
- a restored database detects missing or corrupt referenced bytes;
- production composition cannot default to a temporary directory.

### 5.5 Coordinator scheduler and provider safety

Deliver one bounded scheduler covering:

- outbox publication and retry;
- due timer release;
- stale attempt expiry and replacement;
- queue job observation, quarantine, replacement, and redrive;
- external action dispatch;
- uncertain-action reconciliation;
- artifact-orphan cleanup;
- bounded maintenance and compatibility checks.

Every family must define:

- claim query and batch limit;
- lease duration and fencing generation;
- retry and backoff policy;
- timeout behavior;
- success and failure acknowledgement;
- metrics and safe structured logs;
- shutdown behavior;
- recovery-freeze behavior.

Provider dispatch must fail closed when no adapter is registered. Absence of a
provider must never synthesize a successful external effect.

Exit checks:

- two coordinators may run concurrently without duplicate semantic effects;
- a stale coordinator cannot acknowledge replacement work;
- every scheduler family stops dispatching while recovery freeze applies;
- crashes at each external boundary converge after restart;
- shutdown leaves no abandoned in-process claim.

### 5.6 Standalone deployment

Deliver:

- one digest-pinned Node 22 service image;
- one standalone Compose definition for PostgreSQL, MinIO, migrator, API, and
  coordinator;
- health checks and dependency ordering based on readiness rather than sleeps;
- named volumes for PostgreSQL and object-store data;
- separate generated local credentials with no committed secret values;
- TLS termination and encrypted production connection configuration;
- resource labels and scoped cleanup commands;
- operator commands for start, status, logs, verify, stop, and destructive
  reset.

`reset` must require an explicit confirmation flag when it would remove
persistent volumes. Test cleanup may remain automatic only for resources
labeled as disposable.

Exit checks:

- an empty host reaches ready state with one documented command;
- the stable local PostgreSQL container is displayed as `agentdb-db-1`;
- the database reported by PostgreSQL is `agentdb`;
- startup migration completes before API and coordinator readiness;
- restarting containers preserves canonical state and artifact bytes;
- runtime images contain no development credentials or mutable database state.

### 5.7 Observability and operational safety

Deliver:

- a production telemetry adapter, initially OpenTelemetry or Prometheus
  compatible;
- structured JSON logs with service, version, request ID, correlation ID,
  operation, outcome, and safe duration;
- metrics required by build specification section 19;
- bounded cardinality and a reviewed attribute allowlist;
- readiness diagnostics that distinguish core database, queue, object store,
  authentication metadata, compatibility, and recovery freeze;
- runbooks for startup failure, migration drift, queue backlog, stale attempts,
  unknown actions, artifact mismatch, and recovery freeze;
- tests seeded with sentinel secrets and sensitive content.

Exit checks:

- required metrics are observable outside process memory;
- secrets and sensitive sentinels do not appear in logs, metrics, traces, HTTP
  errors, or queue payloads;
- readiness is unavailable when a mandatory dependency is incompatible;
- operators can identify the failing dependency without receiving credentials
  or tenant data.

### 5.8 Backup, restore, and release validation

Deliver:

- documented PostgreSQL backup and object-store backup commands;
- an automated isolated restore test using a second empty volume and namespace;
- release-manifest capture beside backup evidence;
- artifact hash verification after restore;
- startup in `AGENTDB_RECOVERY_MODE=freeze`;
- queue, outbox, timer, attempt, and uncertain-action reconciliation before
  unfreeze;
- an audited unfreeze through the packaged API;
- post-unfreeze proof that existing reads and new work behave correctly;
- a release workflow that runs the clean-worktree gate.

Automated PITR and multi-region recovery remain deferred, but the design must
not block their later addition.

Exit checks:

- the test restores rather than merely creating a dump;
- restored canonical row counts, stream heads, hashes, grants, component
  versions, and artifact commitments match the source;
- no external action or semantic work is duplicated;
- `pnpm verify` and `pnpm verify:pristine` pass in their defined environments;
- normal CI runs the actual packaged end-to-end topology.

## 6. Explicitly out of scope

Sprint 014 does not implement:

- hosted multi-tenant control planes or a public gateway;
- multi-region failover, automatic sharding, or automated PITR;
- a generic policy or workflow language;
- agent loops, model runtimes, or prompt frameworks;
- agent-proposed schema changes or dynamic schema judges;
- optional domain modules, analytics, vector search, billing, or marketplace
  features;
- legacy Cogit migration, dual-write cutover, or provisional `QueueItem`
  compatibility projections;
- case intake, normalized signals, model/tool trace evidence, complete claim
  context, or Cogit runtime integration (owned by build specification §1.2
  and the accepted Cogit integration proposal after Sprint 014 prerequisites
  pass);
- the Sprint 001 ticket corpus, Factory scheduler, or issue-repair workflow.

## 7. Delivery sequence

### Slice 0 — Baseline truth and disposable resource hygiene

Dependencies: none.

Deliver:

- capture the current build, CI, integration, migration, role, and contract
  baseline;
- correct documentation that confuses migration head with populated migration
  count;
- define Docker names and management labels from section 4.2;
- make client generation disposable and add scoped cleanup;
- add failing release tests for probe-only bins, unconfigured composition,
  header-forged auth, direct artifact writes, and dump-without-restore.

Exit: every known production gap is represented by a failing test or an
executable release assertion.

### Slice 1 — Real processes and packaged standalone boot

Dependencies: Slice 0.

Deliver sections 5.1 and the minimum of 5.6 needed to build and start the image,
migrator, API, and coordinator.

Exit: the packaged topology starts from an empty volume and the real API accepts
one authenticated test request through a temporary test-only verifier.

### Slice 2 — Trusted edge, contracts, and durable artifacts

Dependencies: Slice 1.

Deliver sections 5.2, 5.3, and 5.4. Authentication, SDK generation, and the S3
adapter may proceed in parallel after the production composition interfaces are
fixed.

Exit: an OIDC-authenticated client submits and reads work using a generated
client, and artifact bytes travel only through the public S3-backed flow.

### Slice 3 — Coordinator completeness and crash convergence

Dependencies: Slices 1 and 2.

Deliver section 5.5 and complete coordinator-related deployment wiring.

Exit: two packaged coordinators survive injected failures without duplicate
semantic work or external effects.

### Slice 4 — Operations and restore proof

Dependencies: Slices 2 and 3.

Deliver sections 5.7 and 5.8.

Exit: telemetry is externally observable and a backup is restored into an
isolated frozen topology, reconciled, unfreezed, and verified.

### Slice 5 — Release candidate

Dependencies: Slices 0 through 4.

Deliver:

- remove superseded test-only production paths;
- reconcile the active build-spec milestone checkboxes with evidence;
- run every Sprint 014 gate;
- publish the six-surface release manifest;
- record the release commit and immutable gate evidence.

Exit: the definition of done in section 10 passes without waivers.

## 8. Parallel execution and change control

Parallel work is allowed only when packages and generated artifacts do not
conflict.

Safe early parallel tracks after Slice 0:

- authentication verifier and fixtures;
- S3 adapter and MinIO test support;
- service image and CLI parser;
- telemetry exporter;
- OpenAPI schema strengthening.

Serialization points:

- production composition interfaces must merge before process wiring;
- contract source changes must merge before regenerating clients;
- Compose topology must merge before packaged end-to-end and restore tests;
- coordinator scheduler semantics must merge before recovery reconciliation
  proof;
- all code must merge before release-manifest publication.

Each pull request must:

- implement one usable vertical behavior;
- include or update tests without weakening existing assertions;
- preserve RLS, role, idempotency, event, outbox, and fencing invariants;
- identify configuration and migration compatibility impact;
- regenerate contracts only from the canonical source;
- include the smallest relevant validation plus typecheck and lint;
- leave no unmanaged container, volume, process, or generated file.

Applied migrations are immutable. Database corrections use new forward
migrations.

## 9. Executable acceptance gates

Sprint 014 is accepted only when all gates pass.

### Gate A — Clean packaged installation

From empty PostgreSQL and object-store volumes:

1. build the pinned service image;
2. create local credentials;
3. run the one-shot migrator;
4. start API and coordinator;
5. wait for dependency-aware readiness;
6. verify the six compatibility surfaces;
7. prove runtime roles cannot perform DDL or protected-table DML.

### Gate B — Trusted identity

Use a deterministic local OIDC issuer and separate service credentials to prove:

- valid human, platform administrator, ordinary service, worker, and callback
  paths;
- wrong issuer, audience, key, algorithm, signature, tenant, or service secret
  fails closed;
- revocation takes effect on the next request;
- Tenant B receives no Tenant A existence signal.

### Gate C — Query and worker vertical through packaged processes

Through a generated client and real API/coordinator containers:

1. provision identity, tenant, publication, installation, pool, and worker;
2. submit an idempotent query;
3. publish the outbox to pg-boss;
4. claim through worker authentication;
5. record execution, evidence, and result;
6. read the grant-protected result;
7. restart each process at injected boundaries and reconstruct the outcome.

### Gate D — Cases, waits, and scheduler

Prove:

- a virtual six-month wait consumes no active process, attempt, or queue lease;
- one due timer resumes current truth;
- stale attempts and coordinators cannot mutate replacement work;
- task success does not implicitly close a case;
- two coordinators converge without duplicate dispatch.

### Gate E — Artifacts and context

Through the public API and MinIO:

- upload content larger than the inline limit;
- finalize under the current lease and hash;
- compile authorized, classified, budgeted context;
- restart API, coordinator, and MinIO;
- retrieve byte-identical content;
- reject cross-tenant, corrupt, expired, and stale operations;
- run fenced orphan cleanup.

### Gate F — External actions

Prove:

- committed intent exists before provider dispatch;
- an unregistered provider fails closed;
- timeout becomes `unknown`;
- non-idempotent retry waits for `not_applied`;
- duplicate callbacks and stale attempts cannot create two outcomes;
- compensation is a separate authorized action;
- recovery freeze prevents dispatch.

### Gate G — Observability and redaction

Export all required metric families and structured logs while executing Gates B
through F. Assert bounded labels and absence of seeded credentials, tokens,
personal data, artifact bodies, and hidden-reasoning sentinels.

### Gate H — Isolated restore and safe unfreeze

1. create committed runs, waits, artifacts, outbox rows, and an uncertain action;
2. back up PostgreSQL and object-store state;
3. restore into a separate empty topology;
4. start API and coordinator frozen;
5. compare catalogs, row commitments, streams, grants, versions, and artifact
   hashes;
6. reconcile queue, outbox, timers, attempts, and actions;
7. unfreeze through an audited platform-admin request;
8. prove no duplicate effect and successful new work.

### Gate I — Release reproducibility

On a clean checkout:

```text
pnpm install --frozen-lockfile
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test:unit
pnpm test:contract
pnpm test:architecture
pnpm test:postgres
pnpm test:object-store
pnpm test:stack
pnpm verify
pnpm verify:pristine
```

The gate must leave the tracked and untracked worktree unchanged and remove all
disposable Docker resources.

## 10. Definition of done

- [ ] Production composition roots are configured and contain no placeholder
      return values.
- [ ] Packaged API and coordinator processes perform product work, not probes
      only.
- [ ] `agentdb migrate` and `agentdb verify` run from the service image with
      deployment-only authority.
- [ ] Standalone Compose starts PostgreSQL, MinIO, migrator, API, and
      coordinator from empty volumes.
- [ ] `agentdb` is the PostgreSQL database and the stable local database
      container is `agentdb-db-1`.
- [ ] Client generation and integration tests leave no orphan containers or
      volumes.
- [ ] OIDC, worker, and callback authentication pass positive and negative
      matrices.
- [ ] No production path trusts caller-supplied identity or tenant headers.
- [ ] OpenAPI and generated TypeScript/Python clients are concrete, typed, and
      drift-free.
- [ ] Artifact upload, verification, restart durability, restore, and cleanup
      pass through the public S3-compatible flow.
- [ ] Every coordinator responsibility runs under bounded lease and fencing
      semantics.
- [ ] Missing providers and mandatory adapters fail closed.
- [ ] Metrics are externally exported and structured logs pass sentinel
      redaction tests.
- [ ] A real isolated restore starts frozen, verifies artifacts, reconciles
      uncertain state, and safely unfreezes.
- [ ] Applicable build-spec acceptance scenarios pass against packaged
      processes.
- [ ] `pnpm verify` and `pnpm verify:pristine` pass without changing the
      worktree.
- [ ] The six-surface release manifest matches migrations, runtime, OpenAPI,
      queue, and SDK artifacts.
- [ ] No deferred subsystem is partially installed or advertised.

## 11. Risks and mitigations

### Authentication migration

Risk: replacing header identity may invalidate integration helpers and obscure
whether failures occur at authentication, membership, or SQL authorization.

Mitigation: keep a test-only deterministic issuer, assert each boundary
separately, and make production composition reject the test verifier.

### Container naming and concurrency

Risk: `container_name: agentdb-db-1` prevents two stable developer stacks from
running simultaneously.

Mitigation: reserve that name for the default stable developer profile. CI and
integration tests use unique project-scoped names without a hardcoded container
name.

### Object-store/database split

Risk: PostgreSQL commit and object-store writes cannot share one transaction.

Mitigation: preserve allocation leases, immutable hashes, finalize-after-upload,
fenced cleanup, and restore-time hash verification. Never claim atomic byte and
row creation across systems.

### Coordinator duplication

Risk: multiple scheduler loops or process replacement can duplicate transport
or provider calls.

Mitigation: retain canonical outbox/action intent, deterministic identities,
maintenance leases, fencing generations, provider idempotency, and
reconciliation before retry.

### Contract strengthening

Risk: replacing permissive schemas exposes discrepancies in existing route
responses and generated clients.

Mitigation: make contract fixtures executable against the packaged server and
resolve behavior at the canonical contract source rather than hand-editing
generated output.

### Recovery confidence

Risk: a dump-only test may be mistaken for restore evidence.

Mitigation: require a distinct target volume, restore command, frozen startup,
source/target commitment comparison, artifact verification, reconciliation,
audited unfreeze, and post-unfreeze work in one gate.

## 12. Completion evidence

The sprint closes with one evidence record appended to this document containing:

- release commit SHA;
- service image digest;
- PostgreSQL and object-store image digests;
- six-surface release manifest values;
- Gate A-I command invocations and outcomes;
- restored source and target commitment summary;
- final Docker resource inventory proving disposable cleanup;
- links to CI and release artifacts.

Do not mark Sprint 014 complete from merged code alone.
