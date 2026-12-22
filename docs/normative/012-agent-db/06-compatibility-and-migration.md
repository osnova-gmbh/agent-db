# AgentDb Compatibility and Migration

> [!IMPORTANT]
> **Historical implementation/provenance input — superseded.**
> The [AgentDb Canonical Specification](../agent.db%20--%20full%20spec.md) is
> the sole normative semantic authority.

**Status:** Historical compatibility and cutover input

---

## 1. Compatibility definition

AgentDb is compatible with Cogit when:

1. existing tenant/user/agent/case/execution IDs resolve through explicit
   external mappings;
2. existing SDK models keep their stable camelCase wire form where semantics
   remain valid;
3. the SDK kernel `/v1` endpoint map is implemented directly or through a
   hosted facade;
4. additive fields and routes do not require a forked SDK;
5. local and hosted clients pass the same contract tests;
6. migration can occur per resource family and tenant;
7. exactly one canonical writer exists for a resource at every stage.

Compatibility does not mean preserving incorrect execution-equals-case,
unfenced retry, synchronous model-call, or duplicate persistence semantics.

---

## 2. Current and target comparison

| Concern | Current Cogit | Target AgentDb |
|---|---|---|
| Physical application layout | SaaS `public.*`; runtime `cogit_rt_*` | `core`, tenant modules, `pgboss` |
| Tenant isolation | shared tables + mixed RLS | direct tenant keys + forced RLS + commands |
| Agent | mutable SaaS row | definition, immutable version, installation, principal |
| Case | source/retry record | long-running case with state/events/tasks |
| Queue | SaaS cron/fan-out + runtime SQL | pg-boss transport + semantic work/attempt |
| Async HTTP | process-local background task | durable run/work/outbox |
| Execution | SaaS and runtime records | one core execution linked to work attempt |
| Side effects | tool call/application logic | action intent/attempt/reconciliation ledger |
| Domain data | SaaS models or agent files | approved tenant modules |
| IDs | CUID/text in several systems | UUID canonical + external refs |

---

## 3. Deployment coexistence

### 3.1 Same PostgreSQL cluster

During cutover only:

```text
public.*             existing Cogit SaaS migration source/projections
core.*               canonical AgentDb target
pgboss.*             AgentDb queue transport
tenant_t_<opaque>.*  installed module data
```

Rules:

- no new long-term platform model is added to `public`;
- one resource family is writable in only one authority;
- compatibility views/adapters call AgentDb commands or project core data;
- temporary objects have owner, telemetry, removal phase, and exit gate;
- final state removes obsolete SaaS platform writes and runtime SQL.

### 3.2 Separate AgentDb cluster

If AgentDb is isolated operationally:

- correctness does not depend on cross-database joins;
- Cogit sends lifecycle events with monotonic revision;
- resource mappings live in AgentDb;
- canonical transactions and outbox remain inside AgentDb;
- hosted product reads AgentDb through API;
- CDC/shadow comparison may aid migration but is not a writer.

---

## 4. Authority by deployment

| Concern | Standalone | Hosted target |
|---|---|---|
| Tenant creation | AgentDb bootstrap API | Cogit lifecycle command to AgentDb |
| Authentication | local API/service key | Cogit JWT/service exchange |
| Identity record | AgentDb core | AgentDb core |
| Agent catalog/install | AgentDb API | Cogit UX over AgentDb |
| Cases/work/runs | AgentDb | AgentDb |
| Artifact bodies | local storage adapter | hosted blob adapter |
| Billing UI/provider | not required | Cogit product |
| Entitlement record used by commands | AgentDb core | AgentDb core |
| Tenant business data | module schema | module schema |

Hosted Cogit is an identity/product facade, not a second state authority.

---

## 5. Lifecycle synchronization

Hosted identity synchronization follows:

1. source event has stable external identity and monotonic revision;
2. AgentDb applies only a newer revision;
3. create/update/tombstone and outbox effects commit atomically;
4. out-of-order event cannot resurrect a tombstoned tenant/principal/agent;
5. `deleting` stops new claims before destructive erasure;
6. synchronization is idempotent by source/resource/revision;
7. reconciliation compares source and AgentDb without blind overwrite.

When AgentDb becomes canonical for a resource, the facade stops emitting
reverse lifecycle writes for that resource.

---

## 6. Identity mapping

### 6.1 Rules

- Canonical AgentDb IDs are UUIDs.
- Existing IDs remain unchanged in source systems.
- Mappings are tenant-qualified and system-qualified.
- A single unqualified text ID is never assumed globally unique.
- Tombstoned mappings are retained for audit.
- Ambiguous mappings fail migration.

### 6.2 Mapping

| Current record | AgentDb target |
|---|---|
| SaaS `Tenant.id` | `tenants.external_ref` |
| SaaS `User.id` | `principals.external_ref`, kind `user` |
| SaaS `Agent.id` | `agent_installations.external_ref` + agent principal |
| SaaS `Deployment.id` | `agent_deployments.external_ref` |
| SaaS `Case.id` | `resource_refs(cogit_saas, case, id)` |
| SaaS `AgentExecution.id` | run/execution `resource_refs` |
| runtime run/session/case IDs | `resource_refs(cogit_runtime, ...)` |
| Factory base/session/run/task IDs | `resource_refs(factory, ...)` |

---

## 7. SDK and HTTP compatibility

### 7.1 Stable kernel routes

AgentDb implements the current SDK kernel route families:

```text
/v1/agents
/v1/cases
/v1/executions
/v1/execution-steps
/v1/knowledge/query
/v1/queue/*
/v1/watermarks
/v1/evals
/v1/learnings
/v1/experiments
```

Optional capabilities keep stable paths and return:

```json
{
  "code": "capability_not_installed",
  "status": 501,
  "capability": "learnings"
}
```

rather than silently returning empty results.

### 7.2 Serialization

- JSON fields are camelCase.
- Python fields may remain snake_case aliases.
- timestamps are RFC 3339 UTC.
- new fields are additive and nullable/defaulted where valid.
- breaking wire changes require a new contract version.
- generated OpenAPI and SDK contract fixtures must agree.

### 7.3 Additive SDK fields

Required additions:

- opaque attempt token on claim;
- attempt ID/number and semantic work/task IDs;
- `park` route and result;
- case version/current event sequence;
- participants/roles/grants;
- waits/signals/attention links;
- action `unknown`, `reconciliationRequired`, `compensated`;
- structured version/attempt/idempotency conflicts.

### 7.4 Async query replacement

The synchronous model-generation route is removed from SDK, runtime, template,
and agents.

```http
POST /v1/queries
202 Accepted
```

returns a durable run handle. Follow-up:

```text
GET  /v1/runs/{runId}
GET  /v1/runs/{runId}/events
GET  /v1/runs/{runId}/result
POST /v1/runs/{runId}/cancel
```

`QueryRequest` and `QueryResult` may remain data types; transport is asynchronous.
Short non-model metadata operations remain ordinary synchronous HTTP.

### 7.5 Legacy `/ai-org/*` facade

Temporary facade:

- authenticates existing callers;
- translates IDs/contracts;
- calls AgentDb exactly once;
- never performs a second database write;
- emits deprecation telemetry;
- is removed after caller and traffic exit gates.

---

## 8. Legacy case method semantics

Compatibility methods map deliberately:

- `find_or_create`: idempotent by tenant/source natural key.
- `check_batch`: query projection only; cannot claim work.
- `claim`: for a token-aware client, creates semantic work attempt and returns
  token. A legacy tokenless client receives a principal-bound,
  non-heartbeating reservation on an implicit compatibility task and is allowed
  only in explicitly configured single-worker mode.
- `release`: token-aware clients park/cancel/fail by explicit disposition. A
  legacy release ends only its principal-bound compatibility reservation and
  cannot release another principal's work.
- `complete`: calls completion policy and may return 409 if incomplete.
- `set_status`: only supported transitions; arbitrary status assignment is
  rejected.

Current case retry fields become derived, read-only projections after cutover.

---

## 9. Cogit SaaS data migration

### 9.1 Product/identity mapping

| Prisma model | AgentDb destination |
|---|---|
| `Tenant` | `tenants` |
| `User` | `principals` + `user_accounts` |
| `Agent` | definition/version/installation/principal |
| `AgentSubAgent` | installation configuration or module graph |
| `AgentSchedule` | `schedules` |
| `AgentEmailTemplate` | installation/deployment template artifact or communications module |
| `AgentScreenTemplate` | deployment presentation config/module; action definitions become governed capabilities |
| `Tool` | `tools` + initial version |
| `AgentTool` | `agent_tool_grants` |
| `AgentToolSecret` | encrypted `secret_refs` |
| `Deployment` | `agent_deployments` |
| `WebsiteWidgetBranding` | deployment config/module |
| `Case` | `cases` + import event |
| `EmailProcessing` | `case_intakes` + communications module processing state + case link |
| `EmailProcessingExecutionLog` | execution events/audit artifact linked to intake/case |
| `AgentExecution` | `runs` and/or `executions` |
| `AgentExecutionStep` | `execution_steps` |
| `AgentInteraction` | execution/events/artifacts |
| `ActivityLog` | `audit_events` |
| `DataSource`, `DataSourceFile` | governed data-source tenant module |
| `AgentDataSource` | module grant/link between installation and data-source identity |
| mail connection models | integrations tenant module + secret refs |
| cron configuration | coordinator configuration, not tenant business row |

`Tenant.configuration` is split deliberately: platform-safe feature flags and
retention defaults move to `tenants.settings`; a cloud message bus or connector
configuration moves to the relevant integration module/secret references.
`Tenant.emailProcessingEnabled` becomes a communications-module entitlement or
feature setting.

`Agent.token` is a legacy long-lived credential. It is hashed/mapped to a scoped
API credential during transition, callers are rotated to short-lived/scoped
credentials, and the plaintext token column is retired.

### 9.2 Case import

For each legacy case:

1. preserve natural key and external mapping;
2. map current status conservatively;
3. map processed agent to participant where known;
4. map reliable retry attempts to imported work/attempt evidence;
5. create current state version;
6. emit one `case.imported` event containing source revision and completeness;
7. do not invent historical events that the source never recorded.

Contradictory source data is preserved in import metadata and flagged for
review.

For `EMAIL`, `NFON`, and `TELEGRAM` sources, import or synthesize an explicit
`case_intake` from reliable source records. Preserve raw payload/attachment
artifacts, source external event ID, deterministic facts, and the historical
case attachment as an imported resolution decision. Do not infer a missing
routing history.

### 9.3 Email processing import and cutover

Current email processing is both an inbound source pipeline and mutable retry
state. Migration separates those concerns:

1. mail connection/config/secrets → communications tenant module + secret refs;
2. raw email body/attachments → immutable artifacts;
3. one `EmailProcessing` source row → inbox message + case intake;
4. historical case relation → imported case-resolution decision;
5. processing execution logs → execution events/audit artifacts;
6. retry state → semantic work/attempt projections where reliable;
7. stop legacy email claimant for the cohort;
8. new email enters AgentDb accept-first resolution pipeline;
9. legacy rows become read-only projections until retirement.

### 9.4 NFON, Telegram, and other inbound cutover

For each live inbound adapter:

1. define stable `(source, external_event_id)` and raw-payload artifact format;
2. map deterministic source/caller/chat identifiers into normalized facts;
3. import existing case attachments as imported resolution decisions;
4. stop the legacy source claimant for one tenant cohort;
5. send new input through AgentDb inbox/intake before case resolution;
6. verify dedupe, below-threshold unresolved attention, and misroute recovery;
7. keep the legacy source projection read-only until observation gate passes.

Source-specific transport may remain outside AgentDb, but acceptance,
resolution, case linkage, work, and evidence are canonical in AgentDb.

### 9.5 Execution import

- preserve source IDs, parent/child links, trigger, status, timestamps, usage,
  and outcome;
- pin known agent version; otherwise record explicit unknown imported version;
- map fan-out batch to run and fan-out items to child runs/executions;
- create imported semantic work/attempt when no reliable original attempt
  exists;
- preserve impossible/contradictory states as import warnings;
- do not imply an execution completed a case.

### 9.6 Secrets

Plaintext tool/mail secret rows and legacy agent tokens require a dedicated
migration:

1. read through privileged one-shot migrator;
2. write external KMS/encrypted `secret_ref`;
3. verify provider connectivity;
4. remove plaintext from application access;
5. rotate where exposure risk warrants;
6. destroy legacy value only after rollback boundary is accepted.

---

## 10. Retry, schedule, and AI Org cutover

### 10.1 Case retry

1. Harden legacy retry selection and establish tenant cohort.
2. Stop new legacy claims for cohort.
3. Convert due cases to AgentDb work with stable idempotency keys.
4. Dispatch through AgentDb/pg-boss.
5. Project retry count/next retry to legacy reads.
6. Verify no dual claimant.
7. retire legacy retry cron.

### 10.2 Fan-out schedules

Mapping:

- schedule row → AgentDb schedule/routing policy;
- fan-out batch execution → run;
- fan-out items → child runs/tasks/work;
- active lease → fenced schedule/maintenance claim;
- source cursor → versioned schedule cursor/watermark.

The old `activeExecutionId` lease is not retained as authority.

### 10.3 AI Org

AI Org becomes a temporary dispatch adapter:

- receives/derives AgentDb run/work identity;
- reports events and settlement against current attempt;
- does not create an independent execution authority;
- uses the same semantic action/idempotency key;
- is removed when resident AgentDb workers cover all agents.

---

## 11. Runtime SQL retirement

The target runtime has no production SQL store.

Migration:

1. stop adding features to `cogit_rt_*`;
2. implement AgentDb adapters behind runtime persistence/coordinator protocols;
3. move HTTP async runs onto AgentDb work;
4. backfill required historical runs/events/artifacts;
5. run read-only comparison;
6. disable runtime SQL writes in hosted/canonical profiles;
7. remove runtime migrate command from production agent startup;
8. remove SQLite/Postgres runtime store from production manifests;
9. retain only tests/fixtures until final code removal.

Proposal 007's runtime-owned durable foundation and Proposal 009's two-plane
persistence are superseded.

Runtime process crash before reporting uncommitted local state is ordinary
attempt failure; correctness comes from AgentDb lease/fencing/checkpoint
protocol, not a private shadow database.

---

## 12. Tenant schema provisioning and module migration

### 12.1 Provisioning

1. create tenant row in `provisioning`;
2. generate opaque schema name;
3. create schema under module-migrator authority;
4. apply tenant baseline and verify grants;
5. install requested approved modules one at a time;
6. record checksums/object inventory;
7. mark tenant `active`.

API claims and module commands reject a provisioning tenant.

### 12.2 What belongs where

Core:

- identity/product;
- cases/tasks/work/runs/executions;
- context/evidence;
- waits/signals/attention/actions;
- module registry and integration contracts.

Tenant modules:

- BPMN process definitions/deployments/customer documentation metadata;
- data-source ingestion domain;
- CRM/mail connector business state;
- Factory repositories/sprints/branches/builds;
- other tenant-specific business aggregates.

### 12.3 Module migration

Each module version uses expand/backfill/contract:

- expand creates new prefixed objects/functions;
- backfill is resumable and records cursor;
- application can support old/new module contract during compatibility window;
- contract removes old prefixed objects only after usage gate;
- failed migration leaves installation `failed`, never falsely active.

---

## 13. Factory integration and migration

Generic Factory concepts migrate to core:

- session/run identity;
- event ledgers;
- semantic work/attempt;
- actions/reconciliation;
- artifacts/checkpoints;
- queue coordination.

Factory-specific concepts migrate to a tenant module:

- repositories and branches;
- sprints/groups/tasks specific to software delivery;
- builds and code snapshots;
- merge records;
- specification requirements;
- product cycles;
- reference repositories.

Legacy SQLite composite IDs and PostgreSQL `base_id` are preserved through
resource references and module import provenance.

If Factory remains a separate deployment, it integrates only through AgentDb
API and keeps its own specialized database. Correctness never relies on
cross-database joins.

Explicit Factory v2 mapping:

| Factory v2 identity | AgentDb destination |
|---|---|
| `control.agents`, versions/configs | core definition/version/installation |
| `runtime.runs` | core runs |
| `runtime.sprints` | Factory module unless used as generic case task grouping |
| `runtime.tasks` | core task when case objective; otherwise Factory module |
| `runtime.graph_activations` | Factory module activation linked to core work |
| `runtime.work_items` / dispatches / attempts | core work/dispatch/attempt |
| `runtime.agent_instances` / executions | core agent instances/executions |
| `runtime.tool_calls` | execution events/steps; external writes additionally actions |
| `runtime.agent_messages` | artifact/event unless needed as module conversation record |
| `runtime.events`, decisions, checkpoints | core events/decisions/checkpoints |
| `runtime.signals` | core signals |
| context manifests/snapshots/artifacts | core context/evidence |
| repos, branches, builds, sprints as software domain | Factory tenant module |

The mapping is semantic, not a blind table copy. IDs retain
`resource_refs(factory, ...)` and import provenance.

---

## 14. Migration phases

### M0 — Contract hardening

Deliver:

- inventory all SaaS RLS/grants;
- non-superuser runtime roles;
- SDK serialization fixtures;
- stable kernel route list;
- no-new-runtime-SQL policy.

Exit:

- tenant isolation tests pass;
- role snapshot has no broad unintended grants;
- current production behavior is observable.

### M1 — AgentDb foundation

Deliver:

- repository/submodule;
- core migrations/roles/RLS;
- pg-boss pin and dual pools;
- API/coordinator;
- standalone Compose;
- identity, async run, work, attempt, event minimal spine.

Exit:

- fresh local bundle completes one durable query;
- restart preserves timeline/result;
- security and crash-boundary tests pass.

### M2 — Backfill and shadow reads

Deliver:

- tenant/principal/agent/case/execution importers;
- resource mappings;
- shadow query comparison;
- lifecycle synchronization;
- secret migration pilot.

Exit:

- counts, keys, status distributions, hashes, and sample timelines reconcile
  for an agreed observation window;
- no canonical write has moved yet.

### M3 — Tenant/resource cutover

Deliver:

- route selected tenant/resource writes to AgentDb;
- legacy facade/projections;
- retry/schedule cutover;
- AgentDb runtime adapter.

Exit:

- canary latency/correctness SLOs hold;
- one-writer checks show no duplicate authority;
- rollback remains lossless for cutover scope.

### M4 — Domain modules

Deliver:

- opaque tenant schemas;
- module validator/executor/signing;
- BPMN and/or Factory first module;
- governed module API.

Exit:

- module cannot alter core;
- collision test passes;
- tenant provisioning resumes safely after failure.

### M5 — Legacy retirement

Deliver:

- remove legacy retry/fan-out writers;
- remove AI Org authority;
- remove runtime SQL production path;
- remove sync `/query`;
- remove obsolete `public` application tables/projections after retention.

Exit:

- all production contract suites run against AgentDb;
- no production `cogit_rt_*`;
- hosted product reads canonical cases/runs from AgentDb;
- deprecation traffic is zero for agreed period.

---

## 15. Dual-write policy

Prohibited:

- same case mutable in SaaS and AgentDb;
- same run/execution authoritative in runtime and AgentDb;
- post-commit "best effort" queue send;
- two active retry schedulers;
- mirrored writes with no reconciliation/owner;
- compatibility facade that writes a legacy table after AgentDb succeeds.

Allowed:

- one canonical transaction plus outbox;
- read-only shadow comparison;
- lifecycle/import event with monotonic revision;
- compatibility projection derived from canonical state;
- idempotent importer before authority cutover.

---

## 16. Validation

Per tenant/resource family:

- source and target counts;
- unique natural keys;
- external mapping uniqueness;
- status distribution and terminal totals;
- orphan foreign keys;
- event ordering and payload hashes;
- action ambiguity counts;
- pending/active work counts;
- outbox/transport reconciliation;
- RLS negative tests;
- sampled complete timelines;
- artifact hash/size/storage checks;
- no-dual-writer telemetry.

Validation output is an immutable migration artifact linked to the migration run.

---

## 17. Rollback boundary

Before semantic cutover, rollback may:

- route reads/writes back to legacy;
- discard/rebuild unowned shadow imports;
- pause lifecycle sync.

After AgentDb-only semantics are used—multi-task cases, participant decisions,
parked waits, action reconciliation, or reopen—legacy projections cannot
represent all truth. The no-lossy-return boundary has been crossed.

After that boundary:

- forward-fix AgentDb;
- restore full AgentDb backup/PITR if required;
- do not project back to legacy and claim semantic equivalence.

Every cohort cutover records whether it has crossed this boundary.
