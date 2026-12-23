# AgentDb Packaging and Roadmap

> [!IMPORTANT]
> **Historical implementation/provenance input — superseded.**
> The [AgentDb Canonical Specification](../agent.db%20--%20full%20spec.md) is
> the sole normative semantic authority.

**Status:** Historical delivery-plan input

---

## 1. Deliverable

AgentDb ships as a versioned deployment bundle, not a SQL dump:

- PostgreSQL 17 image with an extension manifest;
- immutable core SQL migrations and checksums;
- pinned pg-boss package/schema migration;
- one-shot migrator;
- API image/process;
- coordinator image/process;
- tenant-module migration executor;
- OpenAPI;
- generated Python and TypeScript clients;
- local Compose and hosted deployment manifests;
- seed catalogs;
- backup, restore, verify, and migration commands;
- contract, integration, security, recovery, and migration tests.

The database cannot be considered installed merely because tables exist. The
release manifest, grants, functions, coordinator protocol, and API contract are
one unit.

---

## 2. Repository

AgentDb is a separate repository pinned in `cogit-core`:

```text
agent-db/
  README.md
  CHANGELOG.md
  compose.yaml
  compose.profiles.yaml
  package.json
  migrations/
    core/
    compatibility/
    tenant_baseline/
    pgboss/
  seeds/
    capabilities/
    tools/
    policies/
    modules/
  src/
    api/
    coordinator/
    migrator/
    modules/
    auth/
    db/
    queue/
    artifacts/
    telemetry/
  contracts/
    openapi/
    json-schema/
    fixtures/
  clients/
    python/
    typescript/
  docker/
    postgres/
    service/
  scripts/
    migrate
    seed
    verify
    backup
    restore
    reconcile
  tests/
    contract/
    integration/
    security/
    recovery/
    migration/
    compatibility/
```

Integration in `cogit-core`:

```text
cogit-core/
  agent-db/              pinned submodule/release
  cogit-agent-sdk/       AgentDb client and contracts
  cogit-runtime/         worker adapter, no production SQL
  cogit-agent-template/  AgentDb bootstrap, no coordination DB
  cogit-saas-migrate/    product facade and migration source
```

---

## 3. Images and processes

### 3.1 `agentdb-postgres`

- based on digest-pinned PostgreSQL 17;
- contains approved extension packages;
- may include pgvector in the RAG/data-source image profile, but core migrations
  do not require or enable it;
- declares extension versions in release manifest;
- contains no application password or tenant data;
- supports optional pgaudit/observability profile;
- does not use startup init scripts for normal upgrades.

### 3.2 `agentdb-service`

One image, separate entrypoints:

```text
agentdb api
agentdb coordinator
agentdb module-migrate
agentdb verify
```

Requirements:

- Node 22 baseline if reference implementation follows pg-boss-native choice;
- non-root user;
- read-only root filesystem;
- explicit writable temp directory only;
- no owner/migrator credentials in API/coordinator;
- independent core and queue URLs;
- graceful shutdown and bounded request/job timeouts.

### 3.3 `agentdb-migrate`

One-shot lifecycle:

1. connect with migrator credentials;
2. obtain global advisory migration lock;
3. verify PostgreSQL/extension compatibility;
4. verify checksums of already applied migrations;
5. apply core expand migrations;
6. migrate pinned pg-boss schema with queue migrator;
7. apply safe backfills;
8. seed immutable catalogs idempotently;
9. verify grants/RLS/functions/component versions;
10. record release manifest and exit before API readiness.

Production migrations are forward-only. A failed migration blocks readiness.

### 3.4 Module migrator

Module migration is a separate identity/process:

- receives installation ID, not arbitrary schema;
- downloads/verifies approved bundle and signature;
- parses SQL and applies boundary rules;
- locks `(tenant, module)`;
- records every migration checksum and DDL inventory;
- can write only assigned tenant schema and registry functions;
- cannot assume `agentdb_owner`.

---

## 4. Local Compose profile

Illustrative services:

```yaml
services:
  postgres:
    image: agentdb-postgres:${AGENTDB_VERSION}

  migrate:
    image: agentdb-service:${AGENTDB_VERSION}
    command: ["agentdb", "migrate"]
    depends_on:
      postgres:
        condition: service_healthy

  api:
    image: agentdb-service:${AGENTDB_VERSION}
    command: ["agentdb", "api"]
    environment:
      AGENTDB_CORE_URL: ${AGENTDB_API_CORE_URL}
      AGENTDB_QUEUE_URL: ${AGENTDB_API_QUEUE_URL}
    depends_on:
      migrate:
        condition: service_completed_successfully

  coordinator:
    image: agentdb-service:${AGENTDB_VERSION}
    command: ["agentdb", "coordinator"]
    environment:
      AGENTDB_CORE_URL: ${AGENTDB_COORDINATOR_CORE_URL}
      AGENTDB_QUEUE_URL: ${AGENTDB_COORDINATOR_QUEUE_URL}
    depends_on:
      migrate:
        condition: service_completed_successfully
```

The actual bundle includes artifact storage and secrets. Different environment
variables/secrets back each role even if all connect to one PostgreSQL instance.

`/docker-entrypoint-initdb.d` may bootstrap developer throwaway volumes only. It
is not the upgrade mechanism for persistent data.

---

## 5. Seeds

Seed catalogs:

- capability keys and risk classes;
- tool manifests without credentials;
- default case source/type records;
- role-permission policy versions;
- queue/routing policy versions;
- built-in module definitions;
- initial entitlements/plans if hosted profile requires them.

Seed rules:

- idempotent by stable key/version;
- immutable after publication;
- checksum recorded;
- never overwrite tenant customization silently.

Never seed:

- live credentials;
- private signing keys;
- production tenant/user IDs;
- queue jobs;
- mutable case/run/work state;
- provider tokens.

---

## 6. Configuration

Configuration classes:

### Database

```text
AGENTDB_CORE_URL
AGENTDB_QUEUE_URL
AGENTDB_MIGRATION_URL
AGENTDB_MODULE_MIGRATION_URL
AGENTDB_POOL_MIN
AGENTDB_POOL_MAX
AGENTDB_STATEMENT_TIMEOUT
```

### API/auth

```text
AGENTDB_HTTP_HOST
AGENTDB_HTTP_PORT
AGENTDB_AUTH_MODE
AGENTDB_JWKS_URL
AGENTDB_API_KEY_PEPPER_REF
AGENTDB_IDEMPOTENCY_TTL
```

### Queue/coordinator

```text
AGENTDB_PGBOSS_SCHEMA
AGENTDB_OUTBOX_BATCH_SIZE
AGENTDB_COORDINATOR_ID
AGENTDB_MAINTENANCE_LEASE
AGENTDB_RECONCILIATION_INTERVAL
```

### Artifacts/secrets

```text
AGENTDB_ARTIFACT_DRIVER
AGENTDB_ARTIFACT_ROOT_OR_BUCKET
AGENTDB_KMS_PROVIDER
AGENTDB_KMS_KEY_REF
```

### Observability

```text
OTEL_EXPORTER_OTLP_ENDPOINT
AGENTDB_LOG_LEVEL
AGENTDB_METRICS_PREFIX
AGENTDB_PHOENIX_ENDPOINT
```

Precedence:

```text
CLI > environment > configuration file > documented defaults
```

Secrets are references/injected values, never checked-in defaults.

---

## 7. Health and readiness

### API

Liveness:

- event loop responsive.

Readiness:

- core schema version compatible;
- API contract version compatible;
- core and queue pools connected with expected roles;
- required functions/grants present;
- artifact adapter reachable when required;
- no migration in progress.

### Coordinator

Liveness:

- process responsive.

Readiness:

- core and queue pools valid;
- pg-boss schema/package version compatible;
- coordinator heartbeat can be written;
- maintenance functions available.

### Database

- PostgreSQL accepts connections;
- required extensions and versions present;
- latest migration checksums valid;
- no invalid indexes;
- no unexpected owner/runtime grants.

Health endpoints return component versions, not credentials or tenant data.

---

## 8. Release manifest

Track independently:

```json
{
  "agentDbVersion": "0.x.y",
  "coreSchemaVersion": 17,
  "apiContractVersion": "v1",
  "minimumPythonSdk": "...",
  "maximumTestedPythonSdk": "...",
  "minimumTypeScriptSdk": "...",
  "pgBossPackageVersion": "...",
  "pgBossSchemaVersion": "...",
  "postgresMajor": 17,
  "extensions": {
    "pgcrypto": "...",
    "citext": "...",
    "pg_trgm": "..."
  },
  "tenantBaselineVersion": 3
}
```

A container tag alone is insufficient to prove compatibility.

---

## 9. Backup, restore, and disaster recovery

### Backup

- PostgreSQL continuous WAL/PITR in hosted production;
- encrypted logical backup for portable/local profile;
- object-storage versioning and lifecycle policy;
- module manifests/migration bundles retained with release;
- secrets backed up by provider policy, not dumped as plaintext.

### Restore

1. restore PostgreSQL and object storage to consistent recovery point;
2. run schema/version verification;
3. keep API write-disabled;
4. reconcile outbox/pg-boss jobs by preassigned job ID;
5. mark expired `dispatching` actions unknown;
6. reconcile active attempts;
7. rebuild selected projections;
8. enable writes after invariant report passes.

Never blindly redrive all queue jobs after restore. Queue state may represent
effects already executed.

### Profiles

The release defines RPO/RTO profiles:

- local/demo: documented best-effort backup;
- hosted standard: PITR and object versioning;
- regulated: tested restore, immutable audit retention, KMS/pgaudit profile.

---

## 10. Observability

Metrics:

- HTTP latency/errors by route and stable error code;
- transaction/lock/statement-timeout counts;
- outbox depth and oldest age;
- queue dispatch reconciliation states;
- claim/heartbeat/settlement conflicts;
- stale attempts;
- parked work and wait age;
- unknown action count/age;
- dead-letter count;
- module migration duration/failure;
- spend quantity/cost by bounded meter and budget-denial counts;
- per-tenant throttled cardinality-safe usage;
- coordinator heartbeat and batch lag.

Logs:

- structured request/correlation/resource IDs;
- no raw secrets, full prompt bodies, tool inputs, artifact bodies, or attempt
  tokens;
- tenant IDs may be pseudonymized in shared telemetry;
- error payloads are bounded/redacted.

OpenTelemetry/Phoenix:

- model/tool traces aid debugging;
- canonical events/actions/artifacts remain in AgentDb;
- telemetry sampling/retention does not change business evidence.

---

## 11. Test suites

### 11.1 Contract

- every SDK kernel method against generated API;
- async query submit/poll/cancel/result;
- queue claim/heartbeat/park/settle;
- camelCase/RFC3339 fixtures;
- optional capability 501 behavior;
- OpenAPI breaking-change detection;
- minimum/maximum supported SDK matrix.

### 11.2 Security

- every RLS table cross-tenant negative;
- case-role differences within one tenant;
- forged tenant/principal/attempt context;
- stale token on every worker command, not settlement only;
- append-only mutation rejection;
- security-definer search-path attack;
- queue/core credential separation;
- expired outbox/maintenance claim token;
- module core/cross-module DDL escape attempts;
- artifact classification;
- plaintext secret/log scanning.

### 11.3 Queue and recovery

- maintain a named durability-boundary registry; each boundary has a crash
  injection test:
  1. request accepted before canonical commit;
  2. canonical commit before HTTP response;
  3. outbox claim before queue send;
  4. queue send before outbox acknowledgement;
  5. transport fetch before semantic claim;
  6. semantic claim before execution start;
  7. provider action dispatch before action settlement;
  8. semantic work settlement before transport settlement;
  9. wait/decision satisfaction before continuation dispatch;
- concurrent claim produces one current semantic attempt;
- crash before/after each dispatch boundary;
- preassigned job-ID reconciliation;
- heartbeat lost race;
- stale subprocess write rejection;
- park then single continuation;
- dead-letter/redrive;
- semantic terminal with failed transport ack;
- action timeout/reconciliation;
- coordinator claimant death.

### 11.4 Long-running virtual time

Simulate:

- months of time waits without active lease;
- repeated human input/approval waits;
- agent upgrade between executions;
- competing task proposals/version conflicts;
- cancellation while worker still runs;
- reopen after terminal completion;
- completion blocked by ambiguous action.

Maintain versioned golden-case replay artifacts for at least:

- six-month procurement with approval, provider timeout, delivery, completion,
  and reopen;
- external-message case with deterministic resolution, below-threshold human
  routing, and misroute recovery;
- software initiative spanning multiple Factory executions, reviews, and
  delivery gates.

Replay validates final state, provenance, accepted decisions/actions, artifact
hashes, spend, and completion result—not model wording.

### 11.5 Migration

- anonymized SaaS snapshot import;
- CUID/external mapping;
- out-of-order lifecycle events/tombstones;
- case/execution contradictory source data;
- retry/fan-out cohort cutover;
- no-dual-writer assertion;
- rollback before semantic boundary;
- forward-only behavior after semantic boundary;
- Factory SQLite/PostgreSQL import provenance.

---

## 12. Delivery slices and gates

### A — Repository and contract

Deliver:

- AgentDb repository and `cogit-core` submodule;
- release manifest and OpenAPI skeleton;
- PostgreSQL image;
- migrator, roles, core bootstrap, pg-boss spike;
- local Compose.

Gate:

- repeatable fresh install;
- migration lock/checksum tests;
- role/grant snapshot;
- API/coordinator start with separate credentials.

### B — Identity and durable asynchronous query

Deliver:

- tenants/principals/agent definitions, versions, installations;
- runs and idempotency;
- `POST /v1/queries` and polling/cancel/result;
- minimal artifact adapter;
- SDK client updates.

Gate:

- one standalone agent completes query after API restart;
- no production synchronous `/query`;
- second tenant is isolated.

### C — Work coordination

Deliver:

- tasks, work items, dispatches, attempts;
- pg-boss routing;
- transactional outbox;
- claim/heartbeat/park/settle;
- runtime AgentDb adapter;
- execution/event spine.

Gate:

- concurrent claim, crash matrix, and stale-token suites pass;
- production runtime profile creates no SQL tables;
- no duplicate accepted outcome under retries.

### D — Long-running cases and safe actions

Deliver:

- case types/state/events/participants;
- waits/signals/attention/decisions/handoffs;
- actions/reconciliation;
- completion policy;
- checkpoints/resume.

Gate:

- virtual six-month scenario passes;
- no lease during wait;
- provider timeout blocks completion until reconciliation;
- explicit reopen preserves history.

### E — Tenant modules

Deliver:

- module catalog/version/signing;
- opaque schema provisioning;
- SQL validator/executor;
- collision-proof prefix enforcement;
- module ABI invocation;
- first BPMN/Factory module.

Gate:

- two modules with logical `process_models` coexist;
- malicious module cannot touch core/pgboss/other tenant/module;
- interrupted migration resumes or remains safely failed;
- agent process has no DB credentials.

### F — Hosted migration

Deliver:

- Cogit auth/facade/lifecycle sync;
- backfill/shadow tooling;
- retry/fan-out/AI Org cutover;
- secret migration;
- hosted artifact adapter;
- BPMN demo agent on AgentDb.

Gate:

- canary tenant meets SLO/correctness;
- one-writer telemetry clean;
- hosted and local contract suite identical;
- SaaS reads canonical cases/runs from AgentDb.

### G — Retirement

Deliver:

- remove `cogit_rt_*` production path;
- remove sync query from SDK/runtime/template/agents;
- remove legacy case/execution/schedule writers;
- remove deprecated facade/projections after traffic gate;
- operational restore drill.

Gate:

- zero production runtime DB migrations;
- zero deprecated route traffic for agreed period;
- successful restore and reconciliation exercise;
- no permanent Cogit-specific parallel schema.

---

## 13. First vertical slice

The first slice intentionally excludes full context/evaluation richness:

1. start Compose;
2. run core/pg-boss migrations and seed;
3. register tenant, principal, agent definition/version/installation;
4. submit asynchronous query;
5. create run, case, task, work, dispatch, and outbox atomically;
6. coordinator sends preassigned pg-boss job;
7. runtime claims with attempt token;
8. runtime heartbeats and records execution/events/artifact;
9. runtime settles work;
10. explicit case completion command;
11. restart every service and verify full timeline/result;
12. repeat with second tenant and prove isolation.

This slice proves the architecture before expanding all table families.

---

## 14. Mandatory prototype spikes

### S1 — pg-boss 12.x

Prove with least privilege:

- schema migration/version behavior;
- caller-supplied job ID;
- manual fetch;
- touch/heartbeat;
- completion/failure/cancel;
- delay/retry/singleton/dead-letter;
- lookup for crash reconciliation;
- behavior when process outlives expiration.

Pin exact version only after the spike.

### S2 — Queue topology scale

Measure:

- queue count per tenant/agent/capability;
- pg-boss maintenance cost;
- `job` table/index growth;
- alternative shared queue routing without leaking backend names;
- noisy-neighbor effects.

### S3 — OpenAPI/SDK generation

Prove:

- one source for HTTP schemas;
- generated Python/TypeScript clients;
- existing SDK fixtures;
- additive change workflow;
- breaking-change CI.

### S4 — Module SQL boundary

Choose and prove parser/validation approach against:

- quoted/mixed-case identifiers;
- dynamic SQL;
- function bodies;
- extension/role/grant attempts;
- cross-schema references;
- rename/drop outside prefix;
- transaction failure/retry.

### S5 — Online backfill

Prove resumable:

- batches/cursors/checksums;
- source revision changes during shadow;
- per-tenant throttling;
- verification artifacts;
- cohort rollback.

### S6 — Artifact providers

Prove identical contract for:

- local filesystem;
- a cloud blob store;
- optional S3-compatible store;
- hash/size verification;
- signed upload/download;
- retention and failed-upload cleanup.

### S7 — Secrets

Prove:

- local development envelope provider;
- hosted KMS/Key Vault provider;
- secret rotation;
- migration from current plaintext rows;
- logs/API never expose secret values.

---

## 15. Risks

| Risk | Severity | Mitigation |
|---|---|---|
| Leaked all-tenant API credential | High | narrow roles/functions; short-lived auth; audit |
| Stale worker mutates case | High | token on every worker write |
| pg-boss expiry overlaps live subprocess | High | semantic fencing and action reconciliation |
| Dual writer during migration | High | cohort gates and runtime assertions |
| Module escapes tenant boundary | High | parser, role isolation, DDL audit, adversarial tests |
| Unknown external action is blindly retried | High | action state machine and completion block |
| Plaintext legacy secrets remain | High | dedicated KMS migration and scan |
| Product/runtime teams retain old stores | Medium | remove production config/CI guard after adapter |
| Per-tenant schemas strain operations | Medium | measured queue/schema scale; resumable provisioning |
| API/SDK contract drift | Medium | generated clients and contract matrix |
| Run/execution naming ambiguity | Medium | accept vocabulary ADR before Slice B contract freeze |
| AgentDb implementation language delays delivery | Medium | prototype API/coordinator against normative contract |

---

## 16. Alternatives rejected

- **Build AgentDb inside Cogit SaaS:** couples platform schema/release to one
  product and breaks standalone parity.
- **Keep runtime SQL as durable mirror:** preserves two authorities and a
  recovery problem.
- **Keep synchronous model query:** request lifecycle cannot own durable model
  work.
- **Use current runtime SQL queue:** lacks safe multi-worker claim/fencing and
  duplicates pg-boss.
- **Make pg-boss job the work record:** loses semantic history and vendor
  independence.
- **Give agents database credentials:** violates protected core/module boundary.
- **Use one friendly module name as prefix:** naming collisions across
  publishers remain possible.
- **Create a Cogit-specific schema:** reintroduces parallel platform truth.
- **Copy Factory PostgreSQL schema into core:** imports software-factory
  vocabulary and SQLite-shaped keys.
- **Use SQLite as local AgentDb:** fails local/hosted storage parity and queue/RLS
  contracts.
- **Seven physical platform schemas immediately:** adds operational complexity
  without changing authority boundaries.

---

## 17. Acceptance criteria

1. A fresh bundle migrates, seeds, and becomes ready without manual SQL.
2. Multiple agents share one AgentDb without creating private platform schemas.
3. Local and hosted pass the same `/v1` contract suite.
4. No production runtime profile creates `cogit_rt_*`.
5. Query submission is durable/asynchronous; no synchronous model route remains.
6. Two module packages defining the same logical name do not collide.
7. A module migration cannot alter core, pg-boss, another tenant, or another
   module's objects.
8. A stale worker cannot mutate work, case, task, evidence, execution, or action.
9. Outbox/worker/API crash boundaries do not create duplicate accepted outcome.
10. Parked long-running work holds no active lease.
11. Cogit SaaS reads/writes canonical AgentDb identity/cases/runs after cutover.
12. Factory domain records link to core but remain in a governed tenant module.
13. Provider timeout creates `unknown` and prevents blind retry.
14. Restore reconciles transport/actions before writes resume.
15. Tenant deletion/tombstone cannot be reversed by an older lifecycle event.

---

## 18. Decisions required before implementation freeze

These do not reopen the architectural boundaries:

1. final public naming of run, agent instance, and execution;
2. reference implementation language/framework;
3. exact pg-boss 12.x version;
4. module bundle format, signing authority, and SQL parser;
5. final allowlist for module-to-core foreign keys;
6. artifact provider interface and signed URL policy;
7. hosted credential exchange and token TTL;
8. initial retention classes/legal-hold behavior;
9. precise RPO/RTO by hosted tier;
10. order of Cogit SaaS resource-family cutovers;
11. first production tenant module (BPMN or Factory);
12. deprecation window for kernel compatibility methods and AI Org facade.
